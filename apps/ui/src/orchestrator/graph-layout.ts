export interface GraphBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface OrchestratorGraphLayout {
  hub: GraphBox;
  nodes: GraphBox[];
  edges: GraphEdge[];
  height: number;
}

const COLUMNS = 3;
const HUB_WIDTH = 168;
const HUB_HEIGHT = 56;
const NODE_HEIGHT = 60;
const GAP_X = 10;
const LINK_HEIGHT = 56;
const GAP_Y = 22;

/** Hub on top, workers below in rows of three, one edge from the hub to each worker. */
export function layoutOrchestratorGraph(input: {
  width: number;
  workerCount: number;
}): OrchestratorGraphLayout {
  const { width, workerCount } = input;
  const hub: GraphBox = {
    x: (width - HUB_WIDTH) / 2,
    y: 0,
    width: HUB_WIDTH,
    height: HUB_HEIGHT,
  };
  const columns = Math.min(COLUMNS, Math.max(1, workerCount));
  const nodeWidth = Math.floor((width - GAP_X * (COLUMNS - 1)) / COLUMNS);
  const rowWidth = columns * nodeWidth + (columns - 1) * GAP_X;
  const left = (width - rowWidth) / 2;

  const nodes: GraphBox[] = [];
  const edges: GraphEdge[] = [];
  for (let index = 0; index < workerCount; index += 1) {
    const row = Math.floor(index / COLUMNS);
    const inRow = Math.min(COLUMNS, workerCount - row * COLUMNS);
    const rowLeft = (width - (inRow * nodeWidth + (inRow - 1) * GAP_X)) / 2;
    const column = index % COLUMNS;
    const box: GraphBox = {
      x: (row === 0 ? left : rowLeft) + column * (nodeWidth + GAP_X),
      y: hub.height + LINK_HEIGHT + row * (NODE_HEIGHT + GAP_Y),
      width: nodeWidth,
      height: NODE_HEIGHT,
    };
    nodes.push(box);
    edges.push({
      x1: width / 2,
      y1: hub.y + hub.height,
      x2: box.x + box.width / 2,
      y2: box.y,
    });
  }
  const last = nodes[nodes.length - 1];
  return { hub, nodes, edges, height: last ? last.y + last.height : hub.height };
}
