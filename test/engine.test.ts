import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { encodeLegacy, parseLegacy, writeMatrix, writeSurvey } from "../src/engine/formats.ts";
import { calculateParameters, reportCsv, surveyMatrix } from "../src/engine/parameters.ts";
import { calculateDecorana, decoranaDefaults } from "../src/engine/decorana.ts";
import { decoranaCsv } from "../src/engine/csv.ts";
import { calculateTwinspan, twinspanDefaults } from "../src/engine/twinspan.ts";
import { importDadSurvey, importXlsSurvey, readXls } from "../src/engine/survey-import.ts";
import { editIndividual } from "../src/engine/survey-records.ts";
import type { Individual } from "../src/engine/types.ts";

const surveyText = [
  "FPD 2.1", "Área teste", "GJS", "1 1 2010 12 00 00", "SP", "São Paulo", "Instituição", "", "", "P",
  "2 2 3 2 10 10", "FALSE FALSE FALSE", "TRUE TRUE", "TRUE PC", "", "",
  "T Rubiaceae", "T Lauraceae", "T 1 Espécie A", "T 2 Espécie B", "T 2 A1", "T 1 A2",
  "I1 0.1 4 1 2 12 15", "I2 0.2 5 2 1 63", "I3 0.1 6 1 1 31",
].join("\r\n");

function approximately(actual: number, expected: number, epsilon = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} deve ser próximo de ${expected}`);
}

test("reads CP1252 plot survey, retains stems, and calculates area and relative measures", () => {
  const survey = parseLegacy(encodeLegacy(surveyText));
  assert.equal(survey.kind, "survey");
  assert.equal(survey.location, "São Paulo, SP");
  assert.deepEqual(survey.individuals[0].stems, [12, 15]);
  const report = calculateParameters(survey);
  assert.equal(report.individualCount, 3);
  assert.equal(report.areaHectares, 0.02);
  assert.equal(report.densityPerHectare, 150);
  approximately(report.basalAreaM2, Math.PI * 0.015);
  approximately(report.shannon, -(2 / 3 * Math.log(2 / 3) + 1 / 3 * Math.log(1 / 3)));
  for (const key of ["relativeDensity", "relativeDominance", "relativeFrequency"] as const) {
    approximately(report.species.reduce((sum, item) => sum + item[key], 0), 100);
  }
  assert.match(reportCsv(report), /"Espécie A";"Rubiaceae";2;2;/);
});

test("writes a quantitative FPM with legacy byte encoding and preserves matrix orientation", () => {
  const survey = parseLegacy(encodeLegacy(surveyText));
  assert.equal(survey.kind, "survey");
  const matrix = surveyMatrix(survey);
  assert.deepEqual(matrix.values, [[1, 1], [1, 0]]);
  const bytes = writeMatrix(matrix);
  assert.ok(bytes.includes(0xe9));
  assert.deepEqual(parseLegacy(bytes), matrix);
});

test("rejects unsupported survey and FPM data rather than silently misreading records", () => {
  assert.throws(() => parseLegacy(encodeLegacy(surveyText.replace("I1 0.1 4 1 2", "I1 0.1 4 1 3"))), /caules/);
  assert.throws(() => parseLegacy(encodeLegacy(surveyText.replace("T 2 A1", "T 3 A1"))), /difere/);
  assert.throws(() => parseLegacy(encodeLegacy(surveyText.replace("FPD 2.1", "FPD 1.0"))), /FPD 2.1/);
});

test("requires usable inputs for numerical ordination and classification", () => {
  const survey = parseLegacy(encodeLegacy(surveyText));
  assert.equal(survey.kind, "survey");
  const matrix = surveyMatrix(survey);
  const result = calculateDecorana(matrix);
  assert.equal(result.axes.length, 1);
  assert.ok(result.axes[0].sampleScores.every(Number.isFinite));
  assert.throws(() => calculateDecorana({ ...matrix, values: [[0, 0], [1, 1]] }), /sem ocorrências/);
  assert.throws(() => calculateTwinspan(matrix, { ...twinspanDefaults, cutLevels: [0, 3, 2] }), /níveis de corte/);
  assert.throws(() => calculateTwinspan({ ...matrix, values: [[-1, 3], [2, 1]] }), /não negativas/);
});

test("finds a correspondence axis when the ordinary starting scores have no variation", () => {
  const result = calculateDecorana({
    kind: "matrix", metadata: { title: "", author: "", date: "" }, speciesLabel: "", sampleLabel: "",
    species: ["E1", "E2", "E3"], samples: ["A1", "A2"], values: [[10, 0, 9], [0, 19, 0]],
  }, { ...decoranaDefaults, analysis: "ca" });
  assert.equal(result.axes.length, 1);
  approximately(result.axes[0].eigenvalue, 1);
  assert.match(decoranaCsv(result), /"AC 1"/);
});

test("imports DAD/NMS with nonsequential taxon codes and preserves separate stems when editing and exporting FPD", () => {
  const names = encodeLegacy("8 Lauraceae\r\n3 Rubiaceae\r\n999\r\n52 3 Espécie A\r\n12 8 Espécie B");
  const data = encodeLegacy("A1\r\nI1 12 + 2*15,5 4 52\r\nI2 27 5 12\r\nA2\r\nI3 34 6 52");
  const options = { metadata: { title: "Área teste", author: "GJS", date: "1 1 2010 12 0 0" }, plotWidthM: 10, plotLengthM: 20 };
  const survey = importDadSurvey(data, names, options);
  assert.deepEqual(surveyMatrix(survey).values, [[1, 1], [1, 0]]);
  assert.deepEqual(survey.individuals[0].stems, [12, 15.5, 15.5]);
  assert.equal(survey.species[0].familyIndex, 1);
  approximately(survey.individuals[0].equivalentDiameterM, Math.hypot(12, 15.5, 15.5) / (100 * Math.PI));
  assert.throws(() => importDadSurvey(encodeLegacy("A1\nI1 12 3 17"), names, options), /DAD, linha 2.*17/);
  assert.throws(() => importDadSurvey(data, names, { ...options, plotWidthM: -10 }), /largura/);
  assert.equal(importDadSurvey(encodeLegacy("A1\n12 3 52"), names, { ...options, hasIdentifiers: false }).individuals[0].name, "1");

  const edited = editIndividual(survey, { plotIndex: 0, row: 0, individual: { name: "I1", speciesIndex: 1, height: "4,5", perimeter: "18+2*21" } });
  const added = editIndividual(edited, { plotIndex: 0, row: null, individual: { name: "I4", speciesIndex: 0, height: "2", perimeter: "12" } });
  const removed = editIndividual(added, { plotIndex: 1, row: 0, individual: null });
  assert.deepEqual(surveyMatrix(removed).values, [[1, 2], [0, 0]]);
  assert.deepEqual(removed.individuals[0].stems, [18, 21, 21]);
  assert.deepEqual(parseLegacy(writeSurvey(removed)), removed);
  assert.equal(survey.individuals[0].heightM, 4);
  assert.equal(removed.individuals[0].heightM, 4.5);
  assert.throws(() => editIndividual(removed, { plotIndex: 0, row: 0, individual: {
    name: "I2", speciesIndex: 1, height: "2", perimeter: "12",
  } }), /Já existe/);
});

const samples = process.env.FITOPAC_REFERENCE_DIR;
test("the supplied FPD yields the same 6 × 34 abundance values as the supplied FPM", { skip: !samples }, async () => {
  const survey = parseLegacy(await readFile(join(samples!, "Exemplo 1 .FPD")));
  const matrix = parseLegacy(await readFile(join(samples!, "Exemplo 1 .FPM")));
  assert.equal(survey.kind, "survey");
  assert.equal(matrix.kind, "matrix");
  assert.equal(survey.individuals.length, 104);
  assert.equal(survey.species.length, 34);
  assert.equal(survey.plots.length, 6);
  assert.deepEqual(surveyMatrix(survey).values, matrix.values);
  assert.deepEqual(surveyMatrix(survey).samples, matrix.samples);
  assert.deepEqual(surveyMatrix(survey).species, matrix.species);
  assert.deepEqual(parseLegacy(writeSurvey(survey)), survey);
  assert.deepEqual(parseLegacy(writeMatrix(matrix)), matrix);
  assert.deepEqual(calculateTwinspan(matrix).sampleOrder, ["A1", "A4", "A2", "A3", "A5", "A6"]);
  const coordinates = calculateDecorana(matrix).axes.map(({ eigenvalue }) => Number(eigenvalue.toFixed(5)));
  assert.deepEqual(coordinates, [0.51809, 0.24412, 0.04241, 0.00169]);
  const correspondence = calculateDecorana(matrix, { ...decoranaDefaults, analysis: "ca" });
  assert.deepEqual(correspondence.axes.map(({ eigenvalue }) => Number(eigenvalue.toFixed(5))), [0.51809, 0.45094, 0.38226, 0.29379]);
});

test("imports the supplied XLS with the original plots, taxonomy, heights, stems and abundance", { skip: !samples }, async () => {
  const survey = parseLegacy(await readFile(join(samples!, "Exemplo 1 .FPD")));
  assert.equal(survey.kind, "survey");
  const book = readXls(await readFile(join(samples!, "Exemplo de Planilha simples.XLS")));
  const imported = importXlsSurvey(book, {
    metadata: survey.metadata, plotWidthM: survey.header.plotWidthM, plotLengthM: survey.header.plotLengthM,
  });
  assert.deepEqual(surveyMatrix(imported), surveyMatrix(survey));
  assert.deepEqual(imported.families, survey.families);
  assert.deepEqual(imported.species, survey.species);
  assert.deepEqual(imported.plots, survey.plots);
  for (const [index, individual] of imported.individuals.entries()) {
    const expected: Individual = survey.individuals[index];
    approximately(individual.equivalentDiameterM, expected.equivalentDiameterM, 1e-14);
    assert.deepEqual({ ...individual, equivalentDiameterM: expected.equivalentDiameterM }, expected);
  }
  assert.deepEqual(parseLegacy(writeSurvey(imported)), imported);
});
