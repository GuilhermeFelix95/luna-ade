import { describe, expect, it } from "vitest";
import { layoutOrchestratorGraph } from "./graph-layout";

describe("layoutOrchestratorGraph", () => {
  it("centers the hub and puts up to three workers on one row", () => {
    const layout = layoutOrchestratorGraph({ width: 360, workerCount: 3 });
    expect(layout.hub.x + layout.hub.width / 2).toBe(180);
    expect(layout.nodes).toHaveLength(3);
    expect(new Set(layout.nodes.map((node) => node.y)).size).toBe(1);
    expect(layout.nodes[0]!.x).toBeLessThan(layout.nodes[2]!.x);
    expect(layout.nodes[2]!.x + layout.nodes[2]!.width).toBeLessThanOrEqual(360);
  });

  it("wraps to a second row after three workers", () => {
    const layout = layoutOrchestratorGraph({ width: 360, workerCount: 4 });
    expect(layout.nodes[3]!.y).toBeGreaterThan(layout.nodes[0]!.y);
    expect(layout.height).toBeGreaterThan(layout.nodes[3]!.y + layout.nodes[3]!.height - 1);
  });

  it("draws one edge per worker from the hub's bottom to the worker's top center", () => {
    const layout = layoutOrchestratorGraph({ width: 300, workerCount: 2 });
    expect(layout.edges).toHaveLength(2);
    layout.edges.forEach((edge, index) => {
      const node = layout.nodes[index]!;
      expect(edge.x2).toBe(node.x + node.width / 2);
      expect(edge.y2).toBe(node.y);
      expect(edge.y1).toBe(layout.hub.y + layout.hub.height);
    });
  });

  it("handles no workers", () => {
    const layout = layoutOrchestratorGraph({ width: 300, workerCount: 0 });
    expect(layout.nodes).toEqual([]);
    expect(layout.edges).toEqual([]);
    expect(layout.height).toBe(layout.hub.height);
  });
});
