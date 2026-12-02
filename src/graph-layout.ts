import type { Core, Position } from "cytoscape";

type Box = { x1: number; x2: number; y1: number; y2: number };
const gap = 12;

// Every interval is a range of translations that would hit a placed node.
// The endpoints of the merged interval around zero are the nearest clear slots.
function nearestClear(intervals: [number, number][]) {
  intervals.sort((a, b) => a[0] - b[0]);
  let start = Infinity,
    end = -Infinity;
  for (const [lo, hi] of intervals) {
    if (lo > end) {
      if (start < 0 && end > 0) break;
      start = lo;
      end = hi;
    } else end = Math.max(end, hi);
  }
  if (start >= 0 || end <= 0) return 0;
  return -start < end ? start : end;
}

export function spaceGraph(graph: Core, spread: boolean, anchor?: string) {
  const nodes = graph.nodes().map((n) => {
    const pos = n.position();
    return {
      id: n.id(),
      degree: n.degree(false),
      x: pos.x,
      y: pos.y,
      box: n.boundingBox({ includeLabels: true }),
    };
  });
  if (!nodes.length) return;
  // Start with the force layout's neighbourhoods, then use the canvas aspect
  // ratio to avoid fitting a narrow cluster into a wide reading pane.
  const left = Math.min(...nodes.map((n) => n.x)),
    top = Math.min(...nodes.map((n) => n.y));
  const width = Math.max(...nodes.map((n) => n.x)) - left;
  const height = Math.max(...nodes.map((n) => n.y)) - top;
  const area =
    nodes.reduce((a, n) => a + (n.box.w + gap) * (n.box.h + gap), 0) * 1.65;
  const aspect = Math.max(
    0.7,
    Math.min(3, graph.width() / Math.max(1, graph.height())),
  );
  const sx = spread && width > 1 ? Math.sqrt(area * aspect) / width : 1;
  const sy = spread && height > 1 ? Math.sqrt(area / aspect) / height : 1;
  nodes.sort(
    (a, b) =>
      Number(b.id === anchor) - Number(a.id === anchor) ||
      b.degree - a.degree ||
      a.id.localeCompare(b.id),
  );
  const placed: Box[] = [],
    positions = new Map<string, Position>();
  for (const n of nodes) {
    const dx = (n.x - left) * (sx - 1),
      dy = (n.y - top) * (sy - 1);
    const box = {
      x1: n.box.x1 + dx,
      x2: n.box.x2 + dx,
      y1: n.box.y1 + dy,
      y2: n.box.y2 + dy,
    };
    const horizontal: [number, number][] = [],
      vertical: [number, number][] = [];
    for (const p of placed) {
      if (box.y1 < p.y2 + gap && box.y2 > p.y1 - gap)
        horizontal.push([p.x1 - gap - box.x2, p.x2 + gap - box.x1]);
      if (box.x1 < p.x2 + gap && box.x2 > p.x1 - gap)
        vertical.push([p.y1 - gap - box.y2, p.y2 + gap - box.y1]);
    }
    let x = nearestClear(horizontal),
      y = nearestClear(vertical);
    if (Math.abs(x) < Math.abs(y) * aspect) y = 0;
    else x = 0;
    positions.set(n.id, { x: n.x + dx + x, y: n.y + dy + y });
    placed.push({
      x1: box.x1 + x,
      x2: box.x2 + x,
      y1: box.y1 + y,
      y2: box.y2 + y,
    });
  }
  graph.nodes().positions((n) => positions.get(n.id())!);
}

export function unfoldGraph(graph: Core) {
  const nodes = graph.nodes();
  if (nodes.length < 1) return;
  const origin = nodes[0].position();
  if (
    nodes.length > 1 &&
    nodes.map((node) => node.position()).every(
      (position) => position.x === origin.x && position.y === origin.y,
    )
  ) {
    graph
      .layout({ name: "grid", nodeDimensionsIncludeLabels: true, fit: false })
      .run();
  }
  spaceGraph(graph, true);
  graph.fit(undefined, 28);
}
