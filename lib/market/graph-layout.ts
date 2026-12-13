export const GRAPH_SIZE = 800;
export const GRAPH_PAD = 88;

export type GraphPoint = { id: string; x: number; y: number };

/**
 * Places stored member ids in a square frame.
 * Edges are only springs between ids that were passed in. The function does not add ids or links.
 * The same input always returns the same coordinates.
 */
export function layoutRelationshipGraph(
  ids: string[],
  edges: Array<{ left: string; right: string }>,
  size = GRAPH_SIZE,
): GraphPoint[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (unique.length === 0) return [];
  if (unique.length === 1) return [{ id: unique[0], x: size / 2, y: size / 2 }];

  const index = new Map(unique.map((id, position) => [id, position]));
  const links = edges.filter((edge) => index.has(edge.left) && index.has(edge.right) && edge.left !== edge.right);
  const n = unique.length;
  const ring = 160 + Math.min(120, n * 4);
  const pos = unique.map((_, i) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring };
  });

  const iterations = n <= 12 ? 160 : n <= 30 ? 110 : 80;
  const rest = 70 + 280 / Math.sqrt(n);
  for (let step = 0; step < iterations; step += 1) {
    const cooling = 1 - step / iterations;
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const force = (5200 * (0.35 + cooling)) / (dist * dist);
        dx /= dist;
        dy /= dist;
        disp[i].x += dx * force;
        disp[i].y += dy * force;
        disp[j].x -= dx * force;
        disp[j].y -= dy * force;
      }
    }
    for (const link of links) {
      const i = index.get(link.left)!;
      const j = index.get(link.right)!;
      let dx = pos[j].x - pos[i].x;
      let dy = pos[j].y - pos[i].y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const force = (dist - rest) * 0.06 * (0.35 + cooling);
      dx /= dist;
      dy /= dist;
      disp[i].x += dx * force;
      disp[i].y += dy * force;
      disp[j].x -= dx * force;
      disp[j].y -= dy * force;
    }
    for (let i = 0; i < n; i += 1) {
      disp[i].x += -pos[i].x * 0.01 * cooling;
      disp[i].y += -pos[i].y * 0.01 * cooling;
      const cap = 22 * cooling + 0.35;
      const mag = Math.hypot(disp[i].x, disp[i].y) || 1;
      const scale = Math.min(1, cap / mag);
      pos[i].x += disp[i].x * scale;
      pos[i].y += disp[i].y * scale;
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of pos) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const inner = size - GRAPH_PAD * 2;
  const scale = Math.min(inner / spanX, inner / spanY);
  const offsetX = (size - spanX * scale) / 2;
  const offsetY = (size - spanY * scale) / 2;
  return unique.map((id, i) => ({
    id,
    x: offsetX + (pos[i].x - minX) * scale,
    y: offsetY + (pos[i].y - minY) * scale,
  }));
}

/** Maps a stored cosine onto a stroke width. Higher stored similarity draws a heavier edge. */
export function similarityStroke(cosine: number, minCosine: number): number {
  const span = Math.max(0.05, 1 - minCosine);
  const t = Math.min(1, Math.max(0, (cosine - minCosine) / span));
  return 1.25 + t * 3.6;
}

export function similarityIntensity(cosine: number, minCosine: number): number {
  const span = Math.max(0.05, 1 - minCosine);
  const t = Math.min(1, Math.max(0, (cosine - minCosine) / span));
  return 0.42 + t * 0.58;
}
