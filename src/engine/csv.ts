import type { DecoranaResult } from "./decorana.ts";
import type { TwinspanResult } from "./twinspan.ts";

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
    ["Tipo", "Nome", ...result.axes.map((_, index) => `DCA ${index + 1}`)],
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
