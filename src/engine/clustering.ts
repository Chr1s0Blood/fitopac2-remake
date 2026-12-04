import type { Matrix } from "./types.ts";

export const coefficients = {
  bray: { label: "Bray–Curtis (dissimilaridade)", similarity: false },
  euclidean: { label: "Distância euclidiana", similarity: false },
  manhattan: { label: "Distância de Manhattan", similarity: false },
  jaccard: { label: "Jaccard (presença e ausência)", similarity: true },
  sorensen: { label: "Sørensen (presença e ausência)", similarity: true },
} as const;

export const linkageMethods = {
  single: { label: "Ligação simples", euclideanOnly: false },
  complete: { label: "Ligação completa", euclideanOnly: false },
  average: { label: "Média de grupo (UPGMA)", euclideanOnly: false },
  weighted: { label: "Média ponderada (WPGMA)", euclideanOnly: false },
  centroid: { label: "Centróide (UPGMC)", euclideanOnly: true },
  median: { label: "Mediano (WPGMC)", euclideanOnly: true },
  ward: { label: "Ward (variância mínima)", euclideanOnly: true },
  flexible: { label: "Flexível (beta)", euclideanOnly: false },
} as const;

export type Coefficient = keyof typeof coefficients;
export type Linkage = keyof typeof linkageMethods;
type Grouping = { method: Exclude<Linkage, "flexible"> } | { method: "flexible"; beta: number };

export interface ClusterOptions {
  coefficient: Coefficient;
  grouping: Grouping | null;
}

export interface ClusterMerge {
  left: number;
  right: number;
  height: number;
  size: number;
}

export interface ClusterResult {
  options: ClusterOptions;
  samples: string[];
  triangle: (number | null)[][];
  merges: ClusterMerge[];
}

export function coefficientAt(triangle: ClusterResult["triangle"], row: number, column: number): number | null {
  return row >= column ? triangle[row][column] : triangle[column][row];
}

function pairCoefficient(first: number[], second: number[], coefficient: Coefficient): number | null {
  if (coefficient === "jaccard" || coefficient === "sorensen") {
    let occurrences = 0;
    let shared = 0;
    for (let i = 0; i < first.length; i++) {
      const count = Number(first[i] > 0) + Number(second[i] > 0);
      occurrences += count;
      shared += Number(count === 2);
    }
    if (!occurrences) return null;
    return coefficient === "jaccard" ? shared / (occurrences - shared) : 2 * shared / occurrences;
  }

  let difference = 0;
  let total = 0;
  if (coefficient === "bray") {
    for (let i = 0; i < first.length; i++) {
      difference += Math.abs(first[i] - second[i]);
      total += first[i] + second[i];
    }
    if (!total) return null;
    if (Number.isFinite(total)) return difference / total;
    let maximum = 0;
    for (let i = 0; i < first.length; i++) maximum = Math.max(maximum, first[i], second[i]);
    difference = 0;
    total = 0;
    for (let i = 0; i < first.length; i++) {
      difference += Math.abs(first[i] - second[i]) / maximum;
      total += first[i] / maximum + second[i] / maximum;
    }
    return difference / total;
  }
  if (coefficient === "manhattan") {
    for (let i = 0; i < first.length; i++) difference += Math.abs(first[i] - second[i]);
    return difference;
  }
  for (let i = 0; i < first.length; i++) difference = Math.hypot(difference, first[i] - second[i]);
  return difference;
}

function mergedDistance(grouping: Grouping, left: number, right: number, joined: number, a: number, b: number, c: number): number {
  switch (grouping.method) {
    case "single": return Math.min(left, right);
    case "complete": return Math.max(left, right);
    case "average": return left * (a / (a + b)) + right * (b / (a + b));
    case "weighted": return left / 2 + right / 2;
    case "flexible": return (left / 2 + right / 2) * (1 - grouping.beta) + joined * grouping.beta;
    case "centroid":
    case "median":
    case "ward": {
      // Compute the Lance–Williams update on squared distances in a local scale.
      const scale = Math.max(left, right, joined);
      if (!scale) return 0;
      const x = (left / scale) ** 2;
      const y = (right / scale) ** 2;
      const z = (joined / scale) ** 2;
      const weight = a / (a + b);
      const square = grouping.method === "ward" ? ((a + c) * x + (b + c) * y - c * z) / (a + b + c)
        : grouping.method === "centroid" ? weight * x + (1 - weight) * y - weight * (1 - weight) * z
          : (x + y) / 2 - z / 4;
      return scale * Math.sqrt(Math.max(0, square));
    }
  }
}

function cluster(triangle: ClusterResult["triangle"], similarity: boolean, grouping: Grouping): ClusterMerge[] {
  const distances = triangle.map((row, index) => Float64Array.from(row.slice(0, index), (value) => {
    if (value === null) throw new Error("Há pares de amostras vazias com coeficiente indefinido. Use outro coeficiente ou calcule apenas a matriz.");
    return similarity ? 1 - value : value;
  }));
  const distance = (i: number, j: number) => distances[Math.max(i, j)][Math.min(i, j)];
  const active = triangle.map((_, id) => ({ id, size: 1 }));
  const nearestAfter = (i: number) => {
    let nearest = -1;
    let best = Infinity;
    for (let j = i + 1; j < active.length; j++) {
      if (active[j].size && distance(i, j) < best) {
        nearest = j;
        best = distance(i, j);
      }
    }
    return nearest;
  };
  // Cache the minimum of each row of the upper triangle. Only distances
  // involving the two joined slots change during a merge.
  const nearest = active.map((_, i) => nearestAfter(i));
  const merges: ClusterMerge[] = [];
  while (merges.length < triangle.length - 1) {
    let best = Infinity;
    let first = -1;
    let second = -1;
    for (let i = 0; i < active.length; i++) {
      const j = nearest[i];
      if (active[i].size && j >= 0 && distance(i, j) < best) {
        best = distance(i, j);
        first = i;
        second = j;
      }
    }
    const left = active[first];
    const right = active[second];
    const size = left.size + right.size;
    for (let i = 0; i < active.length; i++) {
      if (!active[i].size || i === first || i === second) continue;
      const value = mergedDistance(grouping, distance(first, i), distance(second, i), best, left.size, right.size, active[i].size);
      if (!Number.isFinite(value)) throw new Error("A distância entre grupos excede a precisão numérica.");
      distances[Math.max(first, i)][Math.min(first, i)] = value;
    }
    merges.push({ left: left.id, right: right.id, height: best, size });
    active[first] = { id: triangle.length + merges.length - 1, size };
    right.size = 0;
    for (let i = 0; i < active.length; i++) {
      if (!active[i].size) continue;
      const previous = nearest[i];
      if (i === first || previous === first || previous === second) {
        nearest[i] = nearestAfter(i);
      } else if (i < first) {
        const candidate = distance(i, first);
        const current = previous < 0 ? Infinity : distance(i, previous);
        if (candidate < current || (candidate === current && first < previous)) nearest[i] = first;
      }
    }
  }
  return merges;
}

export function calculateClusters(matrix: Matrix, options: ClusterOptions): ClusterResult {
  const { coefficient, grouping } = options;
  if (!Object.hasOwn(coefficients, coefficient) || (grouping && !Object.hasOwn(linkageMethods, grouping.method))) {
    throw new Error("Selecione um coeficiente e um método de agrupamento válidos.");
  }
  if (grouping && linkageMethods[grouping.method].euclideanOnly && coefficient !== "euclidean") {
    throw new Error("O método escolhido requer distância euclidiana.");
  }
  if (grouping?.method === "flexible" && (!Number.isFinite(grouping.beta) || grouping.beta < -1 || grouping.beta >= 1)) {
    throw new Error("O beta deve ser maior ou igual a −1 e menor que 1.");
  }
  const { values, samples, species } = matrix;
  if (samples.length < (grouping ? 2 : 1) || !species.length || values.length !== samples.length ||
      values.some((row) => row.length !== species.length || row.some((value) => !Number.isFinite(value)))) {
    throw new Error(grouping ? "O agrupamento requer uma matriz válida com pelo menos duas amostras." : "O cálculo requer uma matriz válida.");
  }
  if (coefficient !== "euclidean" && coefficient !== "manhattan" && values.some((row) => row.some((value) => value < 0))) {
    throw new Error("O coeficiente escolhido requer abundâncias não negativas.");
  }
  const triangle = values.map((row, i) => values.slice(0, i + 1).map((other) => {
    const value = pairCoefficient(row, other, coefficient);
    if (value !== null && !Number.isFinite(value)) throw new Error("A distância entre amostras excede a precisão numérica.");
    return value;
  }));
  return { options, samples, triangle, merges: grouping ? cluster(triangle, coefficients[coefficient].similarity, grouping) : [] };
}

export function clusterNodeName(samples: string[], node: number): string {
  return node < samples.length ? samples[node] : `Grupo ${node - samples.length + 1}`;
}
