import { describe, expect, it } from "vitest";
import { GRAPH_SIZE, layoutRelationshipGraph, similarityStroke } from "@/lib/market/graph-layout";

function span(points: Array<{ x: number; y: number }>) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function minDistance(points: Array<{ x: number; y: number }>) {
  let best = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      best = Math.min(best, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
    }
  }
  return best;
}

function cluster(count: number, links: Array<[number, number]>) {
  const ids = Array.from({ length: count }, (_, index) => `asset-${index}`);
  const edges = links.map(([left, right]) => ({ left: ids[left], right: ids[right] }));
  return { ids, edges };
}

describe("relationship graph layout", () => {
  it("fills the frame with the real three-asset shape", () => {
    const { ids, edges } = cluster(3, [
      [0, 1],
      [0, 2],
      [1, 2],
    ]);
    const points = layoutRelationshipGraph(ids, edges);
    const box = span(points);
    expect(points.map((point) => point.id)).toEqual(ids);
    expect(Math.max(box.width, box.height)).toBeGreaterThan(GRAPH_SIZE * 0.75);
    expect(box.minX).toBeGreaterThan(40);
    expect(box.maxX).toBeLessThan(GRAPH_SIZE - 40);
    expect(minDistance(points)).toBeGreaterThan(120);
    expect(points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });

  it("separates a 10-asset ring without adding members", () => {
    const links = Array.from({ length: 10 }, (_, index) => [index, (index + 1) % 10] as [number, number]);
    const { ids, edges } = cluster(10, links);
    const points = layoutRelationshipGraph(ids, edges);
    expect(points).toHaveLength(10);
    expect(new Set(points.map((point) => point.id)).size).toBe(10);
    expect(Math.max(span(points).width, span(points).height)).toBeGreaterThan(GRAPH_SIZE * 0.75);
    expect(minDistance(points)).toBeGreaterThan(28);
  });

  it("places 50 assets inside the frame and keeps every stored id", () => {
    const links: Array<[number, number]> = [];
    for (let index = 0; index < 50; index += 1) {
      links.push([index, (index + 1) % 50]);
      links.push([index, (index + 2) % 50]);
    }
    const { ids, edges } = cluster(50, links);
    const points = layoutRelationshipGraph(ids, edges);
    const box = span(points);
    expect(points).toHaveLength(50);
    expect(points.map((point) => point.id)).toEqual(ids);
    expect(box.minX).toBeGreaterThan(40);
    expect(box.maxX).toBeLessThan(GRAPH_SIZE - 40);
    expect(box.minY).toBeGreaterThan(40);
    expect(box.maxY).toBeLessThan(GRAPH_SIZE - 40);
    expect(Math.max(box.width, box.height)).toBeGreaterThan(GRAPH_SIZE * 0.75);
    expect(minDistance(points)).toBeGreaterThan(12);
  });

  it("keeps an asset that has no qualifying pair and does not invent a node for a dangling edge", () => {
    const points = layoutRelationshipGraph(
      ["a", "b", "c"],
      [
        { left: "a", right: "b", cosine: 0.91 },
        { left: "c", right: "missing", cosine: 0.99 },
      ],
    );
    expect(points.map((point) => point.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("is deterministic", () => {
    const { ids, edges } = cluster(10, [
      [0, 1],
      [1, 2],
      [2, 3],
      [4, 5],
    ]);
    expect(layoutRelationshipGraph(ids, edges)).toEqual(layoutRelationshipGraph(ids, edges));
  });

  it("draws a heavier stroke for a higher stored cosine", () => {
    expect(similarityStroke(0.99, 0.62)).toBeGreaterThan(similarityStroke(0.7, 0.62));
    expect(similarityStroke(0.7, 0.62)).toBeGreaterThan(similarityStroke(0.62, 0.62));
  });
});
