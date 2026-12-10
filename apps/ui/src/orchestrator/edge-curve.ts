import type { GraphEdge } from "./graph-layout";

/** Cubic curve that leaves and arrives vertically, like the approved mockup. */
function controls(edge: GraphEdge) {
  const lift = (edge.y2 - edge.y1) / 2;
  return { c1y: edge.y1 + lift, c2y: edge.y2 - lift };
}

export function curvePathD(edge: GraphEdge): string {
  const { c1y, c2y } = controls(edge);
  return `M${edge.x1} ${edge.y1} C${edge.x1} ${c1y} ${edge.x2} ${c2y} ${edge.x2} ${edge.y2}`;
}

export function curvePoint(edge: GraphEdge, t: number): { x: number; y: number } {
  const { c1y, c2y } = controls(edge);
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * edge.x1 + b * edge.x1 + c * edge.x2 + d * edge.x2,
    y: a * edge.y1 + b * c1y + c * c2y + d * edge.y2,
  };
}
