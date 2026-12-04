import assert from "node:assert/strict";
import test from "node:test";
import { calculateClusters, coefficientAt, type Linkage } from "../src/engine/clustering.ts";
import { clusterCsv, coefficientCsv } from "../src/engine/csv.ts";
import type { Matrix } from "../src/engine/types.ts";

function matrix(values: number[][]): Matrix {
  return {
    kind: "matrix", metadata: { title: "", author: "", date: "" },
    speciesLabel: "Espécies", sampleLabel: "Amostras",
    species: values[0].map((_, index) => `E${index + 1}`),
    samples: values.map((_, index) => `A${index + 1}`), values,
  };
}

test("calculates quantitative distances and binary similarities between samples", () => {
  const input = matrix([[3, 2, 0, 0], [1, 0, 4, 0], [0, 0, 0, 0]]);
  for (const [coefficient, expected] of [
    ["euclidean", Math.sqrt(24)], ["manhattan", 8], ["bray", 0.8], ["jaccard", 1 / 3], ["sorensen", 1 / 2],
  ] as const) {
    const { triangle } = calculateClusters(input, { coefficient, grouping: null });
    assert.ok(Math.abs(coefficientAt(triangle, 1, 0)! - expected) < 1e-12);
    assert.equal(coefficientAt(triangle, 0, 1), coefficientAt(triangle, 1, 0));
  }
  const result = calculateClusters(input, { coefficient: "jaccard", grouping: { method: "average" } });
  assert.equal(result.triangle[2][2], null);
  assert.ok(Math.abs(result.merges[0].height - 2 / 3) < 1e-12);
  assert.match(coefficientCsv(result), /"A3";0;0;\r\n$/);
  assert.match(clusterCsv(result), /4;1;"A1";2;"A2";/);
});

test("matches SciPy fusion heights and memberships and supports flexible beta", () => {
  const input = matrix([[4, 0.5], [1, 2], [3, 9], [11, 7], [5, 8], [22, 0]]);
  const heights: Record<Exclude<Linkage, "flexible">, number[]> = {
    single: [6.082762530298219, 7.211102550927978, 13.038404810405298],
    complete: [8.246211251235321, 11.180339887498949, 21.095023109728988],
    average: [7.164486890766771, 8.558172212416912, 18.390492259037593],
    weighted: [7.164486890766771, 9.010232468658977, 18.011604040086418],
    centroid: [7.158910531638177, 7.762534666231414, 17.9980554505202],
    median: [7.158910531638177, 8.200609733428363, 17.585505395068974],
    ward: [8.266397845091497, 12.025666994668805, 23.235389674660794],
  };
  for (const [method, expected] of Object.entries(heights) as [keyof typeof heights, number[]][]) {
    const { merges } = calculateClusters(input, { coefficient: "euclidean", grouping: { method } });
    assert.deepEqual(merges.map(({ left, right, size }) => [Math.min(left, right), Math.max(left, right), size]), [
      [2, 4, 2], [0, 1, 2], [3, 6, 3], [7, 8, 5], [5, 9, 6],
    ], method);
    [Math.sqrt(5), Math.hypot(3, 1.5), ...expected].forEach((height, index) => {
      assert.ok(Math.abs(merges[index].height - height) < 1e-12, method);
    });
  }
  const { merges } = calculateClusters(matrix([[0], [2], [5]]), {
    coefficient: "euclidean", grouping: { method: "flexible", beta: -0.25 },
  });
  assert.equal(merges[1].height, 4.5);
});

test("handles ties, centroid inversions, undefined pairs and invalid options", () => {
  const tie = calculateClusters(matrix([[0], [1], [2]]), { coefficient: "euclidean", grouping: { method: "single" } });
  assert.deepEqual(tie.merges[0], { left: 0, right: 1, height: 1, size: 2 });
  const inversion = calculateClusters(matrix([[0, 0], [2, 0], [1, 1.8]]), {
    coefficient: "euclidean", grouping: { method: "centroid" },
  });
  assert.ok(inversion.merges[1].height < inversion.merges[0].height);
  const empty = matrix([[0], [0]]);
  assert.throws(() => calculateClusters(empty, { coefficient: "bray", grouping: { method: "single" } }), /indefinido/);
  assert.throws(() => calculateClusters(empty, { coefficient: "bray", grouping: { method: "ward" } }), /euclidiana/);
  assert.throws(() => calculateClusters(empty, { coefficient: "euclidean", grouping: { method: "flexible", beta: 1 } }), /beta/);
  assert.throws(() => calculateClusters(matrix([[1], [-1]]), { coefficient: "sorensen", grouping: null }), /não negativas/);
});
