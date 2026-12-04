import { decoranaAxisLabel, type DecoranaResult } from "./decorana.ts";
import type { TwinspanResult } from "./twinspan.ts";
import { coefficientAt, coefficients, clusterNodeName, linkageMethods, type ClusterResult } from "./clustering.ts";

type Cell = string | number | null;

export function csvRows(rows: Cell[][]): string {
  const cell = (value: Cell) => {
    if (value === null) return "";
    if (typeof value === "number") return String(value).replace(".", ",");
    const text = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}

export function decoranaCsv(result: DecoranaResult): string {
  return csvRows([
    ["Tipo", "Nome", ...result.axes.map((_, index) => decoranaAxisLabel(result, index))],
    ...result.samples.map((name, index) => ["Amostra", name, ...result.axes.map((axis) => axis.sampleScores[index])]),
    ...result.species.map((name, index) => ["Espécie", name, ...result.axes.map((axis) => axis.speciesScores[index])]),
  ]);
}

export function twinspanCsv(result: TwinspanResult): string {
  return csvRows([
    ["Espécie", "Grupo", ...result.sampleOrder],
    ...result.species.map(({ name, group, abundance }) => [name, group, ...abundance]),
  ]);
}

export function coefficientCsv({ options, samples, triangle }: ClusterResult): string {
  return csvRows([
    [coefficients[options.coefficient].label, ...samples],
    ...samples.map((name, row) => [name, ...samples.map((_, column) => coefficientAt(triangle, row, column))]),
  ]);
}

export function clusterCsv({ options, samples, merges }: ClusterResult): string {
  const grouping = options.grouping;
  if (!grouping) throw new Error("O resultado contém apenas coeficientes.");
  const method = linkageMethods[grouping.method].label;
  return csvRows([
    ["Nó", "Nó esquerdo", "Nome esquerdo", "Nó direito", "Nome direito", "Distância de fusão", "Amostras", "Coeficiente", "Método", "Beta"],
    ...merges.map(({ left, right, height, size }, index) => [
      samples.length + index + 1, left + 1, clusterNodeName(samples, left), right + 1, clusterNodeName(samples, right),
      height, size, coefficients[options.coefficient].label, method, grouping.method === "flexible" ? grouping.beta : null,
    ]),
  ]);
}
