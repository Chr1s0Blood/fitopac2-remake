import type { Matrix } from "./types.ts";

export interface TwinspanOptions {
  cutLevels: number[];
  minimumGroupSize: number;
  maximumDepth: number;
  maximumIndicators: number;
}

export interface Indicator {
  species: string;
  cut: number;
  direction: "positive" | "negative";
  preference: number;
}

export interface SampleDivision {
  group: number;
  sampleCount: number;
  eigenvalue: number;
  negative: number;
  positive: number;
  indicators: Indicator[];
}

export interface TwinspanResult {
  divisions: SampleDivision[];
  groups: { group: number; samples: string[] }[];
  species: { name: string; group: number | null; abundance: number[] }[];
  sampleOrder: string[];
}

export const twinspanDefaults: TwinspanOptions = {
  cutLevels: [0, 2, 5, 10, 20], minimumGroupSize: 5, maximumDepth: 6, maximumIndicators: 7,
};

type Presence = { species: number; cut: number; weight: number; samples: Set<number> };
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function extrema(values: number[]) {
  return values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
}

function correspondenceAxis(rows: number[][], weights: number[]) {
  const rowSums = rows.map(sum);
  const weightedRows = rowSums.map((value, index) => value * weights[index]);
  const columns = rows[0].map((_, index) => sum(rows.map((row, sample) => row[index] * weights[sample])));
  const total = sum(weightedRows);
  const normalize = (values: number[]) => {
    const mean = sum(values.map((value, index) => value * weightedRows[index])) / total;
    const centered = values.map((value) => value - mean);
    const norm = Math.sqrt(sum(centered.map((value, index) => weightedRows[index] * value ** 2)));
    return norm > 0 ? centered.map((value) => value / norm) : centered;
  };
  let scores = normalize(rows.map((_, index) => index === 0 ? 1.1 : index + 1));
  let eigenvalue = 0;
  for (let iteration = 0; iteration < 800; iteration++) {
    const cs = columns.map((weight, column) => sum(rows.map((row, index) => row[column] * scores[index] * weights[index])) / weight);
    const sites = rows.map((row, index) => sum(row.map((value, column) => value * cs[column])) / rowSums[index]);
    eigenvalue = sum(sites.map((value, index) => weightedRows[index] * value * scores[index]));
    if (eigenvalue <= 1e-5) return { scores, eigenvalue: 0 };
    const next = normalize(sites);
    const delta = sum(next.map((value, index) => weightedRows[index] * (value - scores[index]) ** 2));
    scores = next;
    if (delta < 1e-13) break;
  }
  const [min, max] = extrema(scores);
  return { scores: -min > max ? scores.map((score) => -score) : scores, eigenvalue };
}

function sides(scores: number[], rows: boolean[][], width: number, weights: number[]) {
  const [min, max] = extrema(scores);
  const midpoint = (min + max) / 2;
  const halfWidth = Math.max(1e-10, (max - min) * width / 2);
  const position = scores.map((value, index) => Math.max(-1, Math.min(1, (value - midpoint) / halfWidth)) * weights[index]);
  const negativeWeight = sum(position.map((value) => Math.max(0, -value)));
  const positiveWeight = sum(position.map((value) => Math.max(0, value)));
  return rows[0].map((_, column) => {
    const negatives = sum(rows.map((row, index) => row[column] ? Math.max(0, -position[index]) : 0)) / (negativeWeight || 1);
    const positives = sum(rows.map((row, index) => row[column] ? Math.max(0, position[index]) : 0)) / (positiveWeight || 1);
    return { negatives, positives };
  });
}

function polarize(scores: number[], rows: boolean[][], weights: number[], features: Presence[]): number[] {
  const preferences = sides(scores, rows, .20, weights).map(({ positives, negatives }, column) => {
    const frequency = positives + negatives;
    const difference = frequency ? (positives - negatives) / frequency : 0;
    const limited = Math.max(-.5, Math.min(.5, difference));
    const preference = Math.abs(limited) < .001 ? .002 : limited * 2;
    return { preference, weight: features[column].weight * Math.min(1, frequency / .2) * Math.abs(preference) ** 4 };
  });
  const additions = rows.map((row) => sum(row.map((present, column) => present ? preferences[column].preference * preferences[column].weight : 0)));
  const [min, max] = extrema(additions);
  const scale = Math.max(Math.abs(min), max) || 1;
  return rows.map((row, index) => {
    const weights = row.map((present, column) => present ? features[column].weight : 0);
    return sum(weights.map((weight, column) => weight * preferences[column].preference)) / sum(weights) + additions[index] / scale;
  });
}

function chooseSplit(scores: number[], presences: boolean[][], features: Presence[], indicatorLimit: number) {
  const [min, max] = extrema(scores);
  const midpoint = (min + max) / 2;
  const span = max - min;
  const low = midpoint - span * .1;
  const high = midpoint + span * .1;
  const zones = scores.map((score) => {
    if (score < low) return Math.min(4, Math.floor((score - min) / ((low - min) / 4 + 1e-10)) + 1);
    if (score > high) return Math.min(16, Math.floor((score - high) / ((max - high) / 4 + 1e-10)) + 13);
    return Math.min(12, Math.floor((score - low) / ((high - low) / 8 + 1e-10)) + 5);
  });
  const sorted = sides(scores, presences, .10, scores.map(() => 1)).map(({ positives, negatives }, column) => ({ column, preference: positives - negatives }))
    .filter(({ preference }) => Math.abs(preference) >= .1 - 1e-7)
    .sort((first, second) => Math.floor(Math.abs(second.preference) * 500) - Math.floor(Math.abs(first.preference) * 500));
  const seen = new Set<number>();
  const candidates = sorted.filter(({ column }) => {
    const { species } = features[column];
    if (seen.has(species)) return false;
    seen.add(species);
    return true;
  }).slice(0, indicatorLimit);

  let result = { positive: scores.map((score) => score > midpoint), used: 0, errors: Infinity };
  const indicatorScores = scores.map(() => 0);
  for (let index = 0; index < candidates.length; index++) {
    const { column, preference } = candidates[index];
    presences.forEach((row, sample) => { if (row[column]) indicatorScores[sample] += Math.sign(preference); });
    const [lowest, highest] = extrema(indicatorScores);
    let best = { zoneLimit: 8, indicatorLimit: 0, errors: Infinity, imbalance: Infinity };
    for (let zone = 8; zone <= 12; zone++) {
      const negative = zones.filter((value) => value <= zone - 4).length;
      const positive = zones.filter((value) => value > zone).length;
      if (!negative || !positive) continue;
      const imbalance = Math.abs(positive - negative) / (positive + negative);
      for (let limit = lowest - 1; limit <= highest; limit++) {
        const errors = zones.filter((value, sample) => (value <= zone - 4 && indicatorScores[sample] > limit) || (value > zone && indicatorScores[sample] <= limit)).length;
        const nearerCenter = Math.abs(limit) < Math.abs(best.indicatorLimit) || Math.abs(10 - zone) < Math.abs(10 - best.zoneLimit);
        if (errors < best.errors || (errors === best.errors && (imbalance < best.imbalance || (imbalance === best.imbalance && nearerCenter)))) {
          best = { zoneLimit: zone, indicatorLimit: limit, errors, imbalance };
        }
      }
    }
    if (best.errors < result.errors || (best.errors === result.errors && Math.abs(preference) >= 1 - 1e-12)) {
      result = {
        positive: zones.map((zone, sample) => zone > best.zoneLimit || (zone > best.zoneLimit - 4 && indicatorScores[sample] > best.indicatorLimit)),
        used: index + 1, errors: best.errors,
      };
    }
  }
  return { positive: result.positive, indicators: candidates.slice(0, result.used) };
}

function relatedness(scores: number[], indexes: number[], other: number[] | undefined, features: Presence[], speciesCount: number, weights: number[]): number {
  if (!other?.length) return 0;
  const [min, max] = extrema(scores);
  const midpoint = (min + max) / 2;
  const negative = indexes.filter((_, index) => scores[index] <= midpoint);
  const positive = indexes.filter((_, index) => scores[index] >= midpoint);
  const totals = (samples: number[]) => {
    const result = Array<number>(speciesCount).fill(1e-7);
    for (const feature of features) {
      result[feature.species] += sum(samples.map((sample) => feature.samples.has(sample) ? feature.weight * weights[sample] : 0));
    }
    const weight = sum(samples.map((sample) => weights[sample]));
    return result.map((value) => value / weight);
  };
  const groupNegative = totals(negative);
  const groupPositive = totals(positive);
  const comparison = totals(other);
  let score = 0;
  let uncertainty = 0;
  let balance = 0;
  let indifferent = 0;
  for (let column = 0; column < speciesCount; column++) {
    const difference = groupPositive[column] - groupNegative[column];
    const combined = groupPositive[column] + groupNegative[column];
    const strength = Math.min(1, Math.abs(difference) / combined / .3) ** 4;
    score += Math.sign(difference) * strength * comparison[column];
    uncertainty += (1 - strength) * comparison[column];
    balance += Math.sign(difference) * strength * combined;
    indifferent += (1 - strength) * combined;
  }
  return (score - Math.sign(balance) * Math.min(1, Math.abs(balance) / indifferent || 0) * uncertainty) * sum(other.map((index) => weights[index]));
}

export function calculateTwinspan(matrix: Matrix, options: TwinspanOptions = twinspanDefaults): TwinspanResult {
  const { cutLevels, minimumGroupSize, maximumDepth, maximumIndicators } = options;
  if (!cutLevels.length || cutLevels.length > 9 || cutLevels[0] !== 0 || cutLevels.some((cut, index) => !Number.isFinite(cut) || (index > 0 && cut <= cutLevels[index - 1]))) {
    throw new Error("Informe de 1 a 9 níveis de corte em ordem crescente, começando em 0.");
  }
  if (!Number.isInteger(minimumGroupSize) || minimumGroupSize < 2 || !Number.isInteger(maximumDepth) || maximumDepth < 1 || maximumDepth > 15 || !Number.isInteger(maximumIndicators) || maximumIndicators < 0 || maximumIndicators > 15) {
    throw new Error("Confira o tamanho mínimo, a profundidade e o limite de indicadores.");
  }
  if (matrix.values.some((row) => row.some((value) => value < 0) || !row.some((value) => value > 0))) {
    throw new Error("TWINSPAN requer abundâncias não negativas e amostras com pelo menos uma ocorrência.");
  }
  const features = cutLevels.flatMap((cut) => matrix.species.map((_, species): Presence => ({
    cut, species, weight: 1, samples: new Set(matrix.values.flatMap((row, index) => {
      const abundance = Math.round(row[species] * 1000);
      return abundance > 0 && abundance >= Math.round(cut * 1000) ? [index] : [];
    })),
  })).filter(({ samples }) => samples.size));
  const sampleGroups = classify(features, matrix.samples.length, matrix.species, matrix.samples.map(() => 1), options);
  const sampleOrder = sampleGroups.groups.flatMap(({ indexes }) => indexes);
  const classes = classifySpecies(matrix, features, sampleGroups.groups, options, sampleOrder);
  return {
    divisions: sampleGroups.divisions,
    groups: sampleGroups.groups.map(({ group, indexes }) => ({ group, samples: indexes.map((index) => matrix.samples[index]) })),
    sampleOrder: sampleOrder.map((index) => matrix.samples[index]),
    species: classes,
  };
}

function classify(features: Presence[], rowCount: number, columnNames: string[], rowWeights: number[], options: TwinspanOptions) {
  const { minimumGroupSize, maximumDepth, maximumIndicators } = options;
  const divisions: SampleDivision[] = [];
  const groups: { group: number; indexes: number[] }[] = [];
  const occupied = new Set(features.flatMap(({ samples }) => [...samples]));
  const queue = [{ group: 1, depth: 0, indexes: Array.from(occupied).sort((left, right) => left - right) }];
  const members = new Map([[1, queue[0].indexes]]);

  for (let current = 0; current < queue.length; current++) {
    const { group, depth, indexes } = queue[current];
    const finishGroup = () => groups.push({ group, indexes });
    if (indexes.length < minimumGroupSize || depth >= maximumDepth) { finishGroup(); continue; }
    const available = features.filter(({ samples }) => indexes.some((index) => samples.has(index)));
    if (available.length < 2) { finishGroup(); continue; }
    const presences = indexes.map((index) => available.map(({ samples }) => samples.has(index)));
    const weights = indexes.map((index) => rowWeights[index]);
    const totalWeight = sum(weights);
    const rarity = available.map(({ samples, weight }) => weight * (.01 + .99 * Math.min(1, sum(indexes.map((index) => samples.has(index) ? rowWeights[index] : 0)) / totalWeight / .20)));
    const axis = correspondenceAxis(presences.map((row) => row.map((present, column) => present ? rarity[column] : 0)), weights);
    if (axis.eigenvalue <= 1e-5) { finishGroup(); continue; }
    let scores = polarize(polarize(axis.scores, presences, weights, available), presences, weights, available);
    if (group > 1) {
      const sibling = group ^ 1;
      const uncle = Math.floor(group / 2) ^ 1;
      const relativeScore = relatedness(scores, indexes, members.get(sibling), features, columnNames.length, rowWeights)
        + (group % 4 === 1 || group % 4 === 2 ? -.5 : .5) * relatedness(scores, indexes, members.get(uncle), features, columnNames.length, rowWeights);
      if ((sibling % 2 === 0 && relativeScore > 0) || (sibling % 2 === 1 && relativeScore < 0)) {
        scores = scores.map((score) => -score);
      }
    }
    const split = chooseSplit(scores, presences, available, maximumIndicators);
    const negative = indexes.filter((_, index) => !split.positive[index]);
    const positive = indexes.filter((_, index) => split.positive[index]);
    if (!negative.length || !positive.length) { finishGroup(); continue; }
    divisions.push({
      group, sampleCount: indexes.length, eigenvalue: axis.eigenvalue, negative: group * 2, positive: group * 2 + 1,
      indicators: split.indicators.map(({ column, preference }) => ({
        species: columnNames[available[column].species], cut: available[column].cut,
        direction: preference > 0 ? "positive" : "negative", preference,
      })),
    });
    members.set(group * 2, negative);
    members.set(group * 2 + 1, positive);
    queue.push({ group: group * 2, depth: depth + 1, indexes: negative }, { group: group * 2 + 1, depth: depth + 1, indexes: positive });
  }
  groups.sort((first, second) => first.group.toString(2).localeCompare(second.group.toString(2)));
  if (occupied.size < rowCount) groups.unshift({
    group: 0, indexes: Array.from({ length: rowCount }, (_, index) => index).filter((index) => !occupied.has(index)),
  });
  return { divisions, groups };
}

function classifySpecies(matrix: Matrix, features: Presence[], sampleGroups: { group: number; indexes: number[] }[], options: TwinspanOptions, sampleOrder: number[]) {
  const groupsBySample = matrix.samples.map((): number[] => []);
  const countsByGroup = new Map<number, number[]>();
  for (const { group, indexes } of sampleGroups) {
    for (let branch = group; branch > 0; branch = Math.floor(branch / 2)) {
      if (!countsByGroup.has(branch)) countsByGroup.set(branch, matrix.species.map(() => 0));
      for (const index of indexes) groupsBySample[index].push(branch);
    }
  }
  const labels: string[] = [];
  const occurrences = matrix.species.map(() => 0);
  const rowWeights = matrix.species.map(() => .00001);
  for (const feature of features) {
    occurrences[feature.species] += feature.samples.size;
    if (feature.cut === 0) rowWeights[feature.species] += feature.samples.size;
    for (const index of feature.samples) {
      for (const group of groupsBySample[index]) countsByGroup.get(group)![feature.species]++;
    }
  }
  const total = sum(occurrences);
  const speciesFeatures: Presence[] = [];
  for (const [group, counts] of [...countsByGroup].sort(([first], [second]) => first - second)) {
    const groupTotal = sum(counts);
    const fidelity = counts.map((count, index) => count * (total - groupTotal) / (groupTotal * (occurrences[index] - count) + 1e-7));
    const weight = groupTotal * 1.414 ** (9 - Math.floor(Math.log2(group)));
    for (const cutoff of [.8, 2, 6]) {
      speciesFeatures.push({
        species: labels.length, cut: cutoff, weight: cutoff === .8 ? weight : weight * 2,
        samples: new Set(fidelity.flatMap((value, index) => value >= cutoff ? [index] : [])),
      });
      labels.push(`${group}/${cutoff}`);
    }
  }
  const result = classify(speciesFeatures, matrix.species.length, labels, rowWeights, { ...options, maximumIndicators: 0 });
  const ordered = result.groups.flatMap(({ group, indexes }) => indexes.map((index) => ({ index, group: group || null })));
  const present = ordered.filter(({ group }) => group !== null);
  const sampleRanks = new Map(sampleOrder.map((index, rank) => [index, rank]));
  const speciesRanks = new Map(present.map(({ index }, rank) => [index, rank]));
  let sampleSum = 0, speciesSum = 0, crossSum = 0, mass = 0;
  for (const { species, samples } of features) {
    const speciesRank = speciesRanks.get(species);
    if (speciesRank === undefined) continue;
    for (const sample of samples) {
      const sampleRank = sampleRanks.get(sample)!;
      sampleSum += sampleRank;
      speciesSum += speciesRank;
      crossSum += sampleRank * speciesRank;
      mass++;
    }
  }
  if (mass && crossSum - sampleSum * speciesSum / mass <= 0) present.reverse();
  return [...present, ...ordered.filter(({ group }) => group === null)].map(({ index, group }) => ({
    name: matrix.species[index], group, abundance: sampleOrder.map((sample) => matrix.values[sample][index]),
  }));
}
