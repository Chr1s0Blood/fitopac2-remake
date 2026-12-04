import type { Individual, Survey } from "./types.ts";

export const maxStemsPerIndividual = 10_000;
const decimalPattern = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/;

export function legacyNumber(field: string | undefined): number {
  return field && decimalPattern.test(field) ? Number(field.replace(",", ".")) : NaN;
}

export function parseStems(field: string): number[] {
  const stems: number[] = [];
  const parts = field.trim().split(/(?<![eE])\+/);
  for (const part of parts) {
    const match = /^(\d+)\s*\*\s*(.+)$/.exec(part.trim());
    const count = match ? Number(match[1]) : 1;
    const value = legacyNumber(match ? match[2].trim() : part.trim());
    if (!Number.isSafeInteger(count) || count < 1 || count + stems.length > maxStemsPerIndividual) {
      throw new Error("Quantidade de caules inválida.");
    }
    if (!Number.isFinite(value) || value <= 0) throw new Error("Informe perímetros positivos para os caules.");
    for (let index = 0; index < count; index++) stems.push(value);
  }
  return stems.sort((left, right) => left - right);
}

export function makeIndividual(name: string, speciesIndex: number, height: string, perimeter: string, previous?: Individual): Individual {
  name = name.trim();
  if (!name || /\s/.test(name)) throw new Error("Informe um identificador de indivíduo sem espaços.");
  const heightChanged = !previous || height !== String(previous.heightM);
  const heightM = heightChanged ? legacyNumber(height.trim()) : previous.heightM;
  if (heightChanged && (!Number.isFinite(heightM) || heightM < 0)) throw new Error("Informe uma altura válida, em metros.");
  if (previous && perimeter === previous.stems.join("+")) return { ...previous, name, speciesIndex, heightM };
  const stems = parseStems(perimeter);
  const equivalentDiameterM = Math.hypot(...stems.map((stem) => stem / (100 * Math.PI)));
  if (!Number.isFinite(equivalentDiameterM ** 2)) throw new Error("Perímetro fora do intervalo.");
  return { name, speciesIndex, heightM, equivalentDiameterM, stems };
}

export interface IndividualEdit {
  plotIndex: number;
  row: number | null;
  individual: { name: string; speciesIndex: number; height: string; perimeter: string } | null;
}

export function editIndividual(survey: Survey, { plotIndex, row, individual }: IndividualEdit): Survey {
  const plot = survey.plots[plotIndex];
  if (!Number.isInteger(plotIndex) || !plot || (row !== null && (!Number.isInteger(row) || row < 0 || row >= plot.size))) {
    throw new Error("Selecione um indivíduo de uma parcela válida.");
  }
  if (row === null && !individual) throw new Error("Selecione um indivíduo para remover.");
  const start = survey.plots.slice(0, plotIndex).reduce((sum, { size }) => sum + size, 0);
  const records = survey.individuals.slice(start, start + plot.size);
  const offset = row ?? records.length;
  if (individual) {
    if (!Number.isInteger(individual.speciesIndex) || !survey.species[individual.speciesIndex]) {
      throw new Error("Selecione uma espécie cadastrada.");
    }
    const previous = records[offset];
    const updated = makeIndividual(individual.name, individual.speciesIndex, individual.height, individual.perimeter, previous);
    if (updated.name !== previous?.name && records.some((item) => item.name === updated.name)) {
      throw new Error(`Já existe um indivíduo ${updated.name} nessa parcela.`);
    }
    records.splice(offset, row === null ? 0 : 1, updated);
  } else {
    records.splice(offset, 1);
  }
  return {
    ...survey,
    plots: survey.plots.map((item, index) => index === plotIndex ? { ...item, size: records.length } : item),
    individuals: [...survey.individuals.slice(0, start), ...records, ...survey.individuals.slice(start + plot.size)],
  };
}
