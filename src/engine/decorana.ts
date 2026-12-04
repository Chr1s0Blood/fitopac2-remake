import type { Matrix } from "./types.ts";

export interface DecoranaOptions {
  analysis?: "dca" | "ca";
  segments: number;
  rescaling: number;
  downweightRare: boolean;
}

export interface DecoranaAxis {
  eigenvalue: number;
  sampleScores: number[];
  speciesScores: (number | null)[];
  gradientLength: number;
}

export interface DecoranaResult {
  analysis: "dca" | "ca";
  axes: DecoranaAxis[];
  samples: string[];
  species: string[];
}

export const decoranaDefaults: DecoranaOptions = { analysis: "dca", segments: 26, rescaling: 4, downweightRare: false };

export function decoranaAxisLabel(result: DecoranaResult, index: number): string {
  return `${result.analysis === "ca" ? "AC" : "DCA"} ${index + 1}`;
}

const sum = (vector: number[]) => vector.reduce((total, value) => total + value, 0);
const dot = (left: number[], right: number[], weights: number[]) => sum(left.map((value, index) => value * right[index] * weights[index]));
const zeros = (length: number) => Array<number>(length).fill(0);

function range(vector: number[]) {
  let min = Infinity;
  let max = -Infinity;
  for (const value of vector) { min = Math.min(min, value); max = Math.max(max, value); }
  return { min, max, span: max - min };
}

function bands(values: number[], count: number, pad: number): number[] {
  const { min, span } = range(values);
  return values.map((value) => Math.min(count - 1, Math.floor((value - min) / (span || 1) * count)) + pad);
}

function detrend(scores: number[], rowTotals: number[], groups: number[], count: number): number[] {
  const totals = zeros(count);
  const weighted = zeros(count);
  groups.forEach((group, index) => {
    totals[group] += rowTotals[index];
    weighted[group] += rowTotals[index] * scores[index];
  });
  const mean = groups.map((group) => {
    let local = 0;
    for (let center = group - 1; center <= group + 1; center++) {
      const weight = totals[center - 1] + totals[center] + totals[center + 1];
      local += (weighted[center - 1] + weighted[center] + weighted[center + 1]) / (weight + 1e-12);
    }
    return local / 3;
  });
  return scores.map((value, index) => value - mean[index]);
}

function smooth(input: number[]): number[] {
  let values = input;
  let populatedPasses = 0;
  for (let pass = 0; pass < 50 && populatedPasses < 3; pass++) {
    populatedPasses = values.every((value) => value > 0) ? populatedPasses + 1 : 0;
    values = values.map((value, index) => (2 * value + (values[index - 1] ?? value) + (values[index + 1] ?? value)) / 4);
  }
  return values;
}

function localVariances(scores: number[], speciesScores: number[], rows: number[][], rowTotals: number[], count: number): number[] {
  const weights = Array<number>(count).fill(-1e-20);
  const variances = Array<number>(count).fill(-1e-20);
  const groups = bands(scores, count, 0);
  rows.forEach((row, index) => {
    const total = rowTotals[index];
    const concentration = sum(row.map((value) => (value / total) ** 2));
    weights[groups[index]] += 1 - Math.min(0.9999, concentration);
    variances[groups[index]] += (2e-20 + sum(row.map((value, column) => value * (scores[index] - speciesScores[column]) ** 2))) / total;
  });
  const smoothedWeights = smooth(weights);
  return smooth(variances).map((value, index) => value / smoothedWeights[index]);
}

function scaleAxis(initial: number[], rowScores: (scores: number[]) => number[], rows: number[][], rowTotals: number[], rescaling: number, eigenvalue: number) {
  let speciesScores = initial;
  let sampleScores = rowScores(speciesScores);
  if (eigenvalue >= .999 || rescaling === 0) {
    const variance = sum(rows.map((row, index) => sum(row.map((value, column) => value * (sampleScores[index] - speciesScores[column]) ** 2))));
    const extrema = range(speciesScores);
    const scale = eigenvalue >= .999 ? Math.max(Math.abs(extrema.min), Math.abs(extrema.max)) : Math.sqrt(variance / sum(rowTotals));
    if (scale > 0) speciesScores = speciesScores.map((score) => score / scale);
    return { sampleScores: rowScores(speciesScores), speciesScores };
  }
  for (let cycle = 0; cycle < rescaling; cycle++) {
    for (let step = 0; step < 2; step++) {
      const { min } = range(sampleScores);
      sampleScores = sampleScores.map((score) => score - min);
      speciesScores = speciesScores.map((score) => score - min);
      const sd = Math.sqrt(sum(localVariances(sampleScores, speciesScores, rows, rowTotals, 20)) / 20);
      if (!Number.isFinite(sd) || sd < 1e-12) return { sampleScores, speciesScores };
      sampleScores = sampleScores.map((score) => score / sd);
      speciesScores = speciesScores.map((score) => score / sd);
      const { max: length } = range(sampleScores);
      if (step === 1 || length < 1e-12) continue;
      const count = Math.max(10, Math.min(45, Math.floor(length * 5) + 1));
      const widths = localVariances(sampleScores, speciesScores, rows, rowTotals, count)
        .map((variance) => 1 / Math.sqrt(0.2 / length + variance));
      const widthSum = sum(widths);
      let position = 0;
      const spans = widths.map((width) => {
        const segment = { start: position, width: width / widthSum * length };
        position += segment.width;
        return segment;
      });
      speciesScores = speciesScores.map((score) => {
        const location = score / length * count;
        const index = Math.max(0, Math.min(count - 1, Math.floor(location)));
        return spans[index].start + spans[index].width * (location - index);
      });
      sampleScores = rowScores(speciesScores);
    }
  }
  return { sampleScores, speciesScores };
}

// Reciprocal averaging followed by detrending over previous axes and segment rescaling.
export function calculateDecorana(matrix: Matrix, options: DecoranaOptions = decoranaDefaults): DecoranaResult {
  const { analysis = "dca", segments, rescaling, downweightRare } = options;
  if (analysis !== "dca" && analysis !== "ca") throw new Error("Selecione um tipo de análise válido.");
  if (analysis === "dca") {
    if (!Number.isInteger(segments) || segments < 10 || segments > 46) throw new Error("Use de 10 a 46 segmentos.");
    if (!Number.isInteger(rescaling) || rescaling < 0 || rescaling > 10) throw new Error("Use de 0 a 10 ciclos de reescalonamento.");
  }
  if (matrix.values.length < 2 || matrix.values.some((row) => row.some((value) => !Number.isFinite(value) || value < 0))) {
    throw new Error("DECORANA requer pelo menos duas amostras e abundâncias não negativas.");
  }
  const maxima = matrix.species.map((_, column) => matrix.values.reduce((maximum, row) => Math.max(maximum, row[column]), 0));
  const present = maxima.flatMap((maximum, index) => maximum > 0 ? [index] : []);
  if (present.length < 2) throw new Error("A matriz precisa conter pelo menos duas espécies observadas.");
  const weights = present.map(() => 1);
  if (downweightRare) {
    // Effective frequency equals ordinary frequency when all positive abundances are equal.
    const frequencies = present.map((column) => {
      let total = 0;
      let squares = 0;
      for (const row of matrix.values) {
        const relative = row[column] / maxima[column];
        total += relative;
        squares += relative ** 2;
      }
      return total ** 2 / squares;
    });
    const threshold = range(frequencies).max / 5;
    frequencies.forEach((frequency, index) => { weights[index] = Math.min(1, frequency / threshold); });
  }
  const rows = matrix.values.map((row) => present.map((column, index) => row[column] * weights[index]));
  const rowTotals = rows.map(sum);
  if (rowTotals.some((value) => value <= 0)) throw new Error("Remova as amostras sem ocorrências antes de executar DECORANA.");
  const colTotals = present.map((_, column) => sum(rows.map((row) => row[column])));
  const total = sum(rowTotals);
  const rowScores = (scores: number[]) => rows.map((row, index) => sum(row.map((value, column) => value * scores[column])) / rowTotals[index]);
  const colScores = (scores: number[]) => colTotals.map((weight, column) => sum(rows.map((row, index) => row[column] * scores[index])) / weight);
  const normalize = (scores: number[]) => {
    const mean = sum(scores.map((score, index) => score * colTotals[index])) / total;
    const centered = scores.map((score) => score - mean);
    const norm = Math.sqrt(dot(centered, centered, colTotals));
    return norm ? centered.map((score) => score / norm) : centered;
  };
  const previous: number[][] = [];
  const orthogonalize = (scores: number[]) => {
    for (const axis of previous) {
      const projection = dot(scores, axis, colTotals);
      scores = scores.map((score, column) => score - projection * axis[column]);
    }
    return scores;
  };
  const correspondenceSeed = (seed: number[]) => {
    const initial = normalize(orthogonalize(seed));
    if (dot(initial, orthogonalize(colScores(rowScores(initial))), colTotals) > 1e-12) return initial;
    // A symmetric matrix can make the ordinary seed orthogonal to all remaining axes.
    for (const [index, row] of rows.entries()) {
      const mean = rowTotals[index] / total;
      const centered = row.map((value, column) => value / colTotals[column] - mean);
      const remaining = orthogonalize(centered);
      if (dot(remaining, remaining, colTotals) > 1e-24) return normalize(remaining);
    }
    return zeros(seed.length);
  };
  const axes: DecoranaAxis[] = [];
  for (let axis = 0; axis < Math.min(4, rows.length - 1, present.length - 1); axis++) {
    const seed = present.map((_, column) => column === 0 ? 1.1 : column + 1);
    let speciesScores = analysis === "ca" ? correspondenceSeed(seed) : normalize(seed);
    const detrendingOrder = axis === 3 ? [0, 1, 2, 1, 0] : axis === 2 ? [0, 1, 0] : axis === 1 ? [0] : [];
    let eigenvalue = 0;
    let converged = false;
    for (let iteration = 0; iteration < 1200; iteration++) {
      let siteScores = rowScores(speciesScores);
      if (analysis === "dca") {
        for (const index of detrendingOrder) siteScores = detrend(siteScores, rowTotals, previous[index], segments + 4);
      }
      let next = colScores(siteScores);
      if (analysis === "ca") next = orthogonalize(next);
      eigenvalue = dot(speciesScores, next, colTotals);
      const normalized = normalize(next);
      const delta = normalized.map((value, index) => value - speciesScores[index]);
      speciesScores = normalized;
      if (dot(delta, delta, colTotals) < 1e-14) { converged = true; break; }
    }
    if (!Number.isFinite(eigenvalue) || eigenvalue < 1e-7) break;
    if (!converged) throw new Error(`O eixo ${axis + 1} não convergiu. Verifique a matriz.`);
    const { min, max } = range(speciesScores);
    if (-min > max) speciesScores = speciesScores.map((score) => -score);
    const scaled = scaleAxis(speciesScores, rowScores, rows, rowTotals, analysis === "ca" ? 0 : rescaling, eigenvalue);
    if (range(scaled.sampleScores).span < 1e-9) break;
    previous.push(analysis === "ca" ? speciesScores : bands(scaled.sampleScores, segments, 2));
    const expanded: (number | null)[] = matrix.species.map(() => null);
    present.forEach((column, index) => { expanded[column] = scaled.speciesScores[index]; });
    axes.push({
      eigenvalue, sampleScores: scaled.sampleScores, speciesScores: expanded,
      gradientLength: range(scaled.sampleScores).span,
    });
  }
  if (!axes.length) throw new Error("A matriz não oferece variação suficiente para a ordenação.");
  return { analysis, axes, samples: matrix.samples, species: matrix.species };
}
