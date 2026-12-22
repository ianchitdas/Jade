import { useEffect, useRef, useState, useMemo } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import { X, Maximize2 } from "lucide-react";
import { name } from "./paths";
import { useStore, set, openNote, fail, type FileInfo } from "./store";

function subset(
  files: FileInfo[],
  current: string,
  depth: number,
  orphans: boolean,
  tag: string,
  query: string,
) {
  const neighbors = new Map(files.map((f) => [f.path, new Set(f.links)]));
  for (const f of files)
    for (const dest of f.links ?? []) neighbors.get(dest)?.add(f.path);
  const scope = new Set([current]);
  for (let i = 0; i < depth; i++)
    for (const p of [...scope])
      for (const d of neighbors.get(p) ?? []) scope.add(d);
  return files
    .filter(
      (f) =>
        (!depth || scope.has(f.path)) &&
        (!orphans || !neighbors.get(f.path)?.size) &&
        (!tag || f.tags?.includes(tag)) &&
        f.path.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => Number(b.path === current) - Number(a.path === current));
}
export default function KnowledgeGraph({ local = false }: { local?: boolean }) {
  const files = useStore((s) => s.files),
    current = useStore((s) => s.p.current),
    light = useStore((s) => s.p.light);
  const host = useRef<HTMLDivElement>(null);
  const [hover, preview] = useState<FileInfo>();
  const [depth, limit] = useState(local ? 2 : 0),
    [query, search] = useState(""),
    [tag, filter] = useState(""),
    [orphans, isolate] = useState(false);
  const visible = useMemo(
    () => subset(files, current, depth, orphans, tag, query),
    [files, current, depth, orphans, tag, query],
  );
  const [error, report] = useState(false);
  useEffect(() => {
    const container = host.current;
    if (!container || !visible.length) return;
    const worker = new Worker(new URL("./layout.worker.ts", import.meta.url), {
      type: "module",
    });
    const byPath = new Map(visible.map((f) => [f.path, f]));
    const edges = visible.flatMap((f) =>
      (f.links ?? []).filter((to) => byPath.has(to)).map((to) => [f.path, to]),
    );
    worker.postMessage({
      nodes: [...byPath.keys()],
      edges,
      center: local ? current : "",
    });
    let renderer: Sigma | undefined;
    worker.onerror = () => report(true);
    worker.onmessage = ({
      data,
    }: {
      data: { key: string; x: number; y: number }[];
    }) => {
      const graph = new Graph({ type: "undirected" });
      const mint = light ? "#15764b" : "#91f5c1";
      for (const { key, x, y } of data)
        graph.addNode(key, { x, y, label: name(key), color: mint, size: 4 });
      for (const [a, b] of edges) graph.mergeEdge(a, b);
      graph.forEachNode((id) => {
        const main = id === current,
          near = graph.hasNode(current) && graph.hasEdge(current, id);
        graph.mergeNodeAttributes(id, {
          color: !local || main || near ? mint : "#999",
          size: main
            ? 9
            : local
              ? near
                ? 5
                : 3.5
              : Math.min(9, 4 + graph.degree(id) * 0.42),
          forceLabel: main,
        });
      });
      let focus = "",
        drag = "",
        moved = false;
      try {
        const r = new Sigma(graph, container, {
          allowInvalidContainer: true,
          stagePadding: local ? 20 : 55,
          labelFont: "Inter Variable, sans-serif",
          labelSize: local ? 12 : 14,
          labelColor: { color: light ? "#252525" : "#f5f5f0" },
          defaultEdgeColor: light ? "#adbfb4" : "#53645b",
          labelRenderedSizeThreshold: local ? 5 : 4,
          labelDensity: local ? 0.35 : 1,
          labelGridCellSize: local ? 55 : 92,
          defaultDrawNodeLabel: (ctx, node) => {
            if (!node.label) return;
            const width = ctx.canvas.clientWidth;
            ctx.font = (local ? 12 : 14) + 'px "Inter Variable", sans-serif';
            const label = ctx.measureText(node.label).width;
            ctx.textAlign =
              node.x + label + node.size + 8 > width ? "right" : "left";
            const dir = ctx.textAlign === "right" ? -1 : 1;
            const x = node.x + dir * (node.size + 5);
            ctx.fillStyle = light ? "#252525" : "#f5f5f0";
            ctx.strokeStyle = light ? "#fcfbf8" : "#171717";
            ctx.lineWidth = 3;
            ctx.strokeText(node.label, x, node.y + 4);
            ctx.fillText(node.label, x, node.y + 4);
            ctx.textAlign = "left";
          },
          nodeReducer: (id, d) =>
            focus && id !== focus && !graph.hasEdge(id, focus)
              ? { ...d, color: "#666", label: "" }
              : d,
          edgeReducer: (id, d) =>
            focus && graph.hasExtremity(id, focus)
              ? { ...d, color: mint, size: 2 }
              : d,
        });
        renderer = r;
        if (local && graph.hasNode(current) && graph.order > 1) {
          const { x, y } = graph.getNodeAttributes(current);
          const radius = Math.max(
            ...data.map((n) => Math.max(Math.abs(n.x - x), Math.abs(n.y - y))),
          );
          if (radius > 0)
            r.setCustomBBox({
              x: [x - radius, x + radius],
              y: [y - radius, y + radius],
            });
        }
        r.on("enterNode", ({ node }) => {
          focus = node;
          preview(byPath.get(node));
          r.refresh();
        });
        r.on("leaveNode", () => {
          focus = "";
          preview(undefined);
          r.refresh();
        });
        r.on("clickNode", ({ node }) => {
          if (!moved) openNote(node).catch(fail);
        });
        r.on("downNode", ({ node }) => {
          drag = node;
          moved = false;
          r.setCustomBBox(r.getBBox());
        });
        r.getMouseCaptor().on("mousemovebody", (e) => {
          if (!drag) return;
          moved = true;
          const pos = r.viewportToGraph(e);
          graph.mergeNodeAttributes(drag, pos);
          e.preventSigmaDefault();
          e.original.preventDefault();
          e.original.stopPropagation();
        });
        r.getMouseCaptor().on("mouseup", () => {
          drag = "";
        });
      } catch (e) {
        console.error(e);
        report(true);
      }
    };
    return () => {
      worker.terminate();
      renderer?.kill();
    };
  }, [visible, current, light, local]);
  const list = error ? visible : [];
  return (
    <section className={local ? "localGraph" : "globalGraph"}>
      {!local && (
        <div className="graphTools">
          <h2>Graph</h2>
          <input
            aria-label="Filter graph"
            placeholder="Filter notes"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Tag"
            value={tag}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All tags</option>
            {[...new Set(files.flatMap((f) => f.tags ?? []))]
              .sort()
              .map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
          </select>
          <select
            aria-label="Depth"
            value={depth}
            onChange={(e) => limit(+e.target.value)}
          >
            <option value={0}>Entire vault</option>
            {current &&
              [1, 2, 3, 4].map((i) => (
                <option key={i} value={i}>
                  {i} hop{i > 1 ? "s" : ""} from {name(current)}
                </option>
              ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={orphans}
              onChange={() => isolate(!orphans)}
            />{" "}
            Orphans
          </label>
          <button
            type="button"
            title="Close graph"
            onClick={() => set({ graph: false })}
          >
            <X />
          </button>
        </div>
      )}
      <div className="canvas" ref={host} />
      {!visible.length && (
        <span className="graphHint">
          {local ? "No note selected" : "No matching notes"}
        </span>
      )}
      {local && (
        <button
          type="button"
          className="expand"
          title="Open graph"
          onClick={() => set({ graph: true })}
        >
          <Maximize2 size={14} />
        </button>
      )}
      {hover && (
        <div className="preview">
          <strong>{name(hover.path)}</strong>
          <p>{hover.preview}</p>
        </div>
      )}
      {error && (
        <div className="fallback">
          Graph rendering unavailable.
          {list.map((f) => (
            <button type="button" key={f.path} onClick={() => openNote(f.path)}>
              {f.path}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
