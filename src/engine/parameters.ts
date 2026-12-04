import type { Matrix, Survey } from "./types.ts";
import { csvRows } from "./csv.ts";

export interface SpeciesParameters {
  name: string;
  family: string;
  individuals: number;
  frequencyCount: number;
  basalAreaM2: number;
  absoluteDensity: number;
  relativeDensity: number;
  absoluteDominance: number;
  relativeDominance: number;
  absoluteFrequency: number;
  relativeFrequency: number;
  coverageValue: number;
  importanceValue: number;
}

export interface ParametersReport {
  areaHectares: number;
  individualCount: number;
  sampleCount: number;
  speciesCount: number;
  basalAreaM2: number;
  densityPerHectare: number;
  dominancePerHectare: number;
  shannon: number;
  pielou: number | null;
  species: SpeciesParameters[];
}

function basalArea(diameterM: number): number {
  return Math.PI * diameterM ** 2 / 4;
}

export function surveyMatrix(survey: Survey): Matrix {
  let start = 0;
  const values = survey.plots.map(({ size }) => {
    const counts = Array<number>(survey.species.length).fill(0);
    for (let index = start; index < start + size; index++) {
      counts[survey.individuals[index].speciesIndex]++;
    }
    start += size;
    return counts;
  });
  return {
    kind: "matrix", metadata: survey.metadata, speciesLabel: "espécies", sampleLabel: "amostras",
    species: survey.species.map(({ name }) => name), samples: survey.plots.map(({ name }) => name), values,
  };
}

export function calculateParameters(survey: Survey): ParametersReport {
  const matrix = surveyMatrix(survey);
  const areaHectares = survey.plots.length * survey.areaPerPlotM2 / 10_000;
  const individualCount = survey.individuals.length;
  if (!individualCount || !areaHectares) throw new Error("O levantamento precisa conter indivíduos e parcelas com área positiva.");
  const counts = survey.species.map(() => 0);
  const totalBasalAreas = survey.species.map(() => 0);
  const frequencies = survey.species.map(() => 0);
  for (const record of survey.individuals) {
    counts[record.speciesIndex]++;
    if (record.equivalentDiameterM > 0) {
      totalBasalAreas[record.speciesIndex] += basalArea(record.equivalentDiameterM);
    }
  }
  for (const row of matrix.values) {
    row.forEach((count, column) => { if (count > 0) frequencies[column]++; });
  }
  const totalBasalArea = totalBasalAreas.reduce((sum, value) => sum + value, 0);
  const totalFrequency = frequencies.reduce((sum, value) => sum + value, 0);
  let shannon = 0;
  const species = survey.species.flatMap(({ name, familyIndex }, index): SpeciesParameters[] => {
    const individuals = counts[index];
    if (!individuals) return [];
    const proportion = individuals / individualCount;
    shannon -= proportion * Math.log(proportion);
    const basalAreaM2 = totalBasalAreas[index];
    const frequencyCount = frequencies[index];
    const relativeDensity = proportion * 100;
    const relativeDominance = totalBasalArea ? basalAreaM2 / totalBasalArea * 100 : 0;
    const relativeFrequency = frequencyCount / totalFrequency * 100;
    return [{
      name, family: familyIndex === null ? "" : survey.families[familyIndex], individuals, frequencyCount,
      basalAreaM2, absoluteDensity: individuals / areaHectares, relativeDensity,
      absoluteDominance: basalAreaM2 / areaHectares, relativeDominance,
      absoluteFrequency: frequencyCount / survey.plots.length * 100, relativeFrequency,
      coverageValue: relativeDensity + relativeDominance,
      importanceValue: relativeDensity + relativeDominance + relativeFrequency,
    }];
  });
  species.sort((first, second) => second.importanceValue - first.importanceValue);
  return {
    areaHectares, individualCount, sampleCount: survey.plots.length, speciesCount: species.length,
    basalAreaM2: totalBasalArea, densityPerHectare: individualCount / areaHectares,
    dominancePerHectare: totalBasalArea / areaHectares, shannon,
    pielou: species.length > 1 ? shannon / Math.log(species.length) : null, species,
  };
}

export const parameterColumns = [
  ["individuals", "Indivíduos"], ["frequencyCount", "Parcelas"], ["basalAreaM2", "Área basal (m²)"],
  ["absoluteDensity", "DA (ind./ha)"], ["relativeDensity", "DR (%)"],
  ["absoluteDominance", "DoA (m²/ha)"], ["relativeDominance", "DoR (%)"],
  ["absoluteFrequency", "FA (%)"], ["relativeFrequency", "FR (%)"],
  ["coverageValue", "VC"], ["importanceValue", "VI"],
] as const;

export function cellNumber(value: number, decimalPlaces = 2): string {
  return value.toLocaleString("pt-BR", { minimumFractionDigits: decimalPlaces, maximumFractionDigits: decimalPlaces });
}

export function reportCsv(report: ParametersReport): string {
  return csvRows([
    ["Área amostrada (ha)", report.areaHectares], ["Indivíduos", report.individualCount],
    ["Parcelas", report.sampleCount], ["Espécies observadas", report.speciesCount],
    ["Área basal total (m²)", report.basalAreaM2], ["Densidade total (ind./ha)", report.densityPerHectare],
    ["Dominância total (m²/ha)", report.dominancePerHectare], ["Shannon (ln)", report.shannon],
    ["Equabilidade de Pielou", report.pielou],
    [], ["Espécie", "Família", ...parameterColumns.map(([, label]) => label)],
    ...report.species.map((species) => [
      species.name, species.family, ...parameterColumns.map(([key]) => species[key]),
    ]),
  ]);
}
