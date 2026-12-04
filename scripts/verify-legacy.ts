import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { calculateDecorana, decoranaDefaults, type DecoranaResult } from "../src/engine/decorana.ts";
import { decodeLegacy, encodeLegacy, parseLegacy, writeSurvey } from "../src/engine/formats.ts";
import { surveyMatrix } from "../src/engine/parameters.ts";
import { importXlsSurvey, readXls } from "../src/engine/survey-import.ts";
import { calculateTwinspan, twinspanDefaults } from "../src/engine/twinspan.ts";
import type { Individual, Matrix } from "../src/engine/types.ts";

const root = process.argv[2];
if (!root) throw new Error('Informe a pasta que contém DECORANA.EXE, TWINSPAN.EXE e a subpasta "Manual e exemplos".');

const original = resolve(root);
const work = await mkdtemp(join(tmpdir(), "fitopac-legacy-run-"));
const example = join(original, "Manual e exemplos");
const [survey, matrix] = await Promise.all([
  readFile(join(example, "Exemplo 1 .FPD")).then(parseLegacy),
  readFile(join(example, "Exemplo 1 .FPM")).then(parseLegacy),
]);
assert.equal(survey.kind, "survey");
assert.equal(matrix.kind, "matrix");
assert.deepEqual(surveyMatrix(survey).values, matrix.values);
const workbook = readXls(await readFile(join(example, "Exemplo de Planilha simples.XLS")));
const imported = importXlsSurvey(workbook, {
  metadata: survey.metadata, plotWidthM: survey.header.plotWidthM, plotLengthM: survey.header.plotLengthM,
});
assert.deepEqual(surveyMatrix(imported).values, matrix.values);
assert.deepEqual(imported.plots, survey.plots);
assert.deepEqual(imported.families, survey.families);
assert.deepEqual(imported.species, survey.species);
assert.equal(imported.individuals.length, survey.individuals.length);
let maxDiameterDelta = 0;
for (const [index, record] of imported.individuals.entries()) {
  const expected: Individual = survey.individuals[index];
  maxDiameterDelta = Math.max(maxDiameterDelta, Math.abs(record.equivalentDiameterM - expected.equivalentDiameterM));
  assert.deepEqual({ ...record, equivalentDiameterM: expected.equivalentDiameterM }, expected);
}
assert.ok(maxDiameterDelta < 1e-14);
const exportedSurvey = writeSurvey(imported);
assert.deepEqual(parseLegacy(exportedSurvey), imported);
assert.deepEqual(parseLegacy(writeSurvey(survey)), survey);
await writeFile(join(work, "FROMXLS.FPD"), exportedSurvey);

function cornell(data: Matrix): Uint8Array {
  const rows = ["FITOPAC SAMPLE", "(I5,2X,6(I6,F6.1))".padEnd(69) + "6"];
  data.values.forEach((row, index) => {
    const entries = row.flatMap((value, column) => value ? [`${String(column + 1).padStart(6)}${value.toFixed(1).padStart(6)}`] : []);
    for (let start = 0; start < entries.length; start += 6) {
      rows.push(`${String(index + 1).padStart(5)}  ${entries.slice(start, start + 6).join("")}`);
    }
  });
  rows.push("    0");
  for (const names of [data.species, data.samples]) {
    for (let start = 0; start < names.length; start += 10) {
      rows.push(names.slice(start, start + 10).map((name) => name.replace(/\s/g, "").slice(0, 8).padEnd(8)).join(""));
    }
  }
  return encodeLegacy(`${rows.join("\r\n")}\r\n`);
}

async function runLegacy(executable: string, output: string, options: string[] = []): Promise<string> {
  const answers = ["", "", "MATRIX.DTA", output, ...options, ...Array<string>(45).fill("")].join("\r\n");
  await new Promise<void>((fulfill, reject) => {
    const child = spawn(join(original, executable), [], { cwd: work, windowsHide: true });
    const errors: Buffer[] = [];
    const timeout = setTimeout(() => { child.kill(); reject(new Error(`${executable} excedeu o tempo de execução.`)); }, 20_000);
    child.stdout.resume();
    child.stderr.on("data", (data: Buffer) => errors.push(data));
    child.stdin.on("error", reject);
    child.once("error", (error) => { clearTimeout(timeout); reject(error); });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) fulfill();
      else reject(new Error(`${executable} saiu com código ${code}: ${decodeLegacy(Buffer.concat(errors))}`));
    });
    child.stdin.end(answers);
  });
  return decodeLegacy(await readFile(join(work, output)));
}

const input = cornell(matrix);
await writeFile(join(work, "MATRIX.DTA"), input);
const [decText, caText, rareText, twinText] = await Promise.all([
  runLegacy("DECORANA.EXE", "DECTRY.OUT"),
  runLegacy("DECORANA.EXE", "CATRY.OUT", ["0", "1"]),
  runLegacy("DECORANA.EXE", "CARARE.OUT", ["0", "1", "0", "1"]),
  runLegacy("TWINSPAN.EXE", "TWITRY.OUT"),
]);

function compareOrdination(result: DecoranaResult, output: string, sampleTolerance: number, speciesTolerance: number) {
  const { axes, samples, species } = result;
  const eigenvalues = [...output.matchAll(/EIGENVALUE\s+([\d.]+)/g)].map((match) => Number(match[1]));
  assert.deepEqual(axes.map(({ eigenvalue }) => Number(eigenvalue.toFixed(5))), eigenvalues);

  const [beforeSamples, sampleTable] = output.split(" SAMPLE SCORES - WHICH ARE WEIGHTED MEAN SPECIES SCORES");
  const [, speciesTable] = beforeSamples.split(" SPECIES SCORES");
  const rawSamples = [...sampleTable.matchAll(/^\s*\d+\s+[A-Za-z]\d+\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+\|/gm)]
    .map((match) => match.slice(1).map(Number));
  const rawSpecies = [...speciesTable.matchAll(/^\s*\d+\s+\S+\s+\S+\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+\|/gm)]
    .map((match) => match.slice(1).map(Number));
  const scoreRows = samples.map((_, index) => axes.map((axis) => Math.trunc(axis.sampleScores[index] * 100) || 0));
  assert.equal(rawSamples.length, samples.length);
  assert.equal(rawSpecies.length, species.length);
  const sampleDeltas = scoreRows.flatMap((row, index) => row.map((value, column) => Math.abs(value - rawSamples[index][column])));
  const speciesDeltas = species.flatMap((_, index) => axes.map((axis, column) => {
    const score = axis.speciesScores[index];
    assert.ok(score !== null && Number.isFinite(score));
    return Math.abs(Math.trunc(score * 100) - rawSpecies[index][column]);
  }));
  const maxSampleCoordinateDelta = Math.max(...sampleDeltas);
  const maxSpeciesCoordinateDelta = Math.max(...speciesDeltas);
  assert.ok(maxSampleCoordinateDelta <= sampleTolerance);
  assert.ok(maxSpeciesCoordinateDelta <= speciesTolerance);
  return {
    eigenvalues, sampleScores: scoreRows, sampleCoordinatesDifferent: sampleDeltas.filter(Boolean).length,
    maxSampleCoordinateDelta, speciesCoordinates: speciesDeltas.length,
    speciesCoordinatesDifferent: speciesDeltas.filter(Boolean).length, maxSpeciesCoordinateDelta,
  };
}

const decorana = compareOrdination(calculateDecorana(matrix), decText, 0, 1);
const correspondence = compareOrdination(calculateDecorana(matrix, { ...decoranaDefaults, analysis: "ca" }), caText, 0, 0);
const correspondenceDownweighted = compareOrdination(calculateDecorana(matrix, {
  ...decoranaDefaults, analysis: "ca", downweightRare: true,
}), rareText, 1, 1);

const twins = calculateTwinspan(matrix);
const orderedSamples = twinText.split("ORDER OF SAMPLES")[1].trimStart().split(/\r?\n\s*\r?\n/)[0];
const originalOrder = orderedSamples?.match(/\bA\d+\b/g) ?? [];
assert.deepEqual(twins.sampleOrder, originalOrder);
const groups = [...twinText.matchAll(/^\s*ITEMS IN (?:NEGATIVE|POSITIVE) GROUP\s+(\d+).+\r?\n\s+(A\d+(?:[ \t]+A\d+)*)/gm)];
const originalGroups = new Map(groups.map((match) => [Number(match[1]), match[2].split(/\s+/)]));
for (const { group, samples } of twins.groups) assert.deepEqual(samples, originalGroups.get(group));
const twinEigenvalues = [...twinText.matchAll(/EIGENVALUE\s+([\d.]+)/g)].slice(0, twins.divisions.length).map((match) => Number(match[1]));
assert.deepEqual(twins.divisions.map(({ eigenvalue }) => Number(eigenvalue.toFixed(3))), twinEigenvalues);
const legacyIndicators = [...twinText.matchAll(/INDICATORS, TOGETHER WITH THEIR POTENTIALS \*100\r?\n([\s\S]+?)MAXIMUM INDICATOR SCORE/g)]
  .map((match) => [...match[1].matchAll(/(\S{4}) (\S{4})(\d)\(\s*(-?\d+)\)/g)]
    .map((entry) => [`${entry[1]}${entry[2]}`, Number(entry[3]), Number(entry[4])]));
const remakeIndicators = twins.divisions.map(({ indicators }) => indicators.map(({ species, cut, preference }) => [
  species.replace(/\s/g, "").slice(0, 8), twinspanDefaults.cutLevels.indexOf(cut) + 1, Math.round(preference * 100),
]));
assert.deepEqual(remakeIndicators, legacyIndicators);

const speciesBlock = twinText.split("ORDER OF SPECIES INCLUDING RARER ONES")[1].split("ORDER OF SAMPLES")[0];
const originalSpeciesOrder = [...speciesBlock.matchAll(/(?:^|\|)\s*(\d+)\s+[A-Za-z]/gm)].map((match) => Number(match[1]));
const remakeSpeciesOrder = twins.species.map(({ name }) => matrix.species.indexOf(name) + 1);
assert.deepEqual(remakeSpeciesOrder, originalSpeciesOrder);
const originalSpeciesClasses = new Map(twinText.split("ORDER OF SAMPLES")[1].split(/\r?\n/).flatMap((line) => {
  const match = /^\s*(\d+)\s+\S.{8}\s+[\d-]{6}\s+([01]+)\s*$/.exec(line);
  return match ? [[Number(match[1]), Number.parseInt(`1${match[2]}`, 2)] as const] : [];
}));
assert.equal(originalSpeciesClasses.size, matrix.species.length);
assert.deepEqual(twins.species.map(({ group }) => group), remakeSpeciesOrder.map((index) => originalSpeciesClasses.get(index)));
console.log(JSON.stringify({
  work, inputSha256: createHash("sha256").update(input).digest("hex"),
  abundance: { samples: matrix.samples.length, species: matrix.species.length, matches: true },
  xls: { sheet: workbook.SheetNames[0], individuals: imported.individuals.length, families: imported.families.length, maxDiameterDelta, fpdRoundTrip: true },
  decorana,
  correspondence,
  correspondenceDownweighted,
  twinspan: { sampleOrder: originalOrder, groups: twins.groups, eigenvalues: twinEigenvalues, indicatorsMatched: legacyIndicators.flat().length, speciesClassesMatched: originalSpeciesClasses.size, speciesOrder: originalSpeciesOrder },
  phytosociologicalReportCompared: false,
}, null, 2));
