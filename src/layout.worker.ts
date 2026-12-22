import Graph from "graphology";
import fa2 from "graphology-layout-forceatlas2";
self.onmessage = ({
  data,
}: {
  data: { center: string; nodes: string[]; edges: [string, string][] };
}) => {
  const graph = new Graph({ type: "undirected" });
  data.nodes.forEach((id, i) => {
    const angle = i * 2.39996,
      r = Math.sqrt(i);
    graph.addNode(id, { x: r * Math.cos(angle), y: r * Math.sin(angle) });
  });
  for (const [a, b] of data.edges) graph.mergeEdge(a, b);
  if (graph.order > 1)
    fa2.assign(graph, {
      iterations: graph.order > 400 ? 65 : 135,
      settings: {
        ...fa2.inferSettings(graph),
        barnesHutOptimize: graph.order > 200,
        gravity: 0.65,
        scalingRatio: 4,
      },
    });
  if (data.center && graph.hasNode(data.center) && graph.order > 1) {
    const neighbors = graph.neighbors(data.center);
    if (neighbors.length) {
      for (const dim of ["x", "y"]) {
        const mean =
          neighbors.reduce(
            (sum, n) => sum + graph.getNodeAttribute(n, dim),
            0,
          ) / neighbors.length;
        graph.setNodeAttribute(
          data.center,
          dim,
          (graph.getNodeAttribute(data.center, dim) + mean) / 2,
        );
      }
    }
  }
  self.postMessage(graph.mapNodes((key, { x, y }) => ({ key, x, y })));
};
