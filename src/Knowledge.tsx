import { lazy, Suspense, useEffect, useState } from "react";
import { FileText, Command } from "lucide-react";
import { name, datePath } from "./paths";
import { api, useStore, openNote, mutate, get, fail } from "./store";
const Graph = lazy(() => import("./Graph"));
export const Network = ({ local = false }: { local?: boolean }) => (
  <Suspense fallback={null}>
    <Graph local={local} />
  </Suspense>
);
export async function daily() {
  const path = datePath();
  if (get().files.some((f) => f.path === path)) return openNote(path);
  if (!get().dirs.includes("Journal")) await mutate("folder", "Journal");
  await mutate("create", path, "", "# " + name(path) + "\n\n");
}
export function Relations({
  path,
  tag,
}: {
  path: string;
  tag: (value: string) => void;
}) {
  const files = useStore((s) => s.files);
  const file = files.find((f) => f.path === path);
  const incoming = files.filter((f) => f.links?.includes(path));
  const outgoing = file?.links ?? [];
  const related = files
    .filter(
      (f) => f.path !== path && f.tags?.some((t) => file?.tags?.includes(t)),
    )
    .slice(0, 8);
  return (
    <>
      {file && <Network local />}
      <details open>
        <summary>
          Backlinks <span>{incoming.length}</span>
        </summary>
        {incoming.map((f) => (
          <button
            type="button"
            className="relation"
            key={f.path}
            title={f.path}
            onClick={() => openNote(f.path)}
          >
            <FileText />
            <div>
              {name(f.path)}
              <p>{f.snippets?.[path]?.replaceAll(/\[\[|\]\]/g, "")}</p>
            </div>
          </button>
        ))}
        {!incoming.length && <small>No notes link here yet.</small>}
      </details>
      <details>
        <summary>
          Outgoing links <span>{outgoing.length}</span>
        </summary>
        {outgoing.map((x) => (
          <button type="button" key={x} title={x} onClick={() => openNote(x)}>
            <FileText />
            {name(x)}
          </button>
        ))}
      </details>
      {!!related.length && (
        <details>
          <summary>
            Shared tags <span>{related.length}</span>
          </summary>
          {related.map((f) => (
            <button type="button" key={f.path} onClick={() => openNote(f.path)}>
              <FileText />
              {name(f.path)}
            </button>
          ))}
        </details>
      )}
      {!!file?.tags?.length && (
        <div className="tags">
          {file.tags.map((t) => (
            <button type="button" key={t} onClick={() => tag("#" + t)}>
              #{t}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
function score(path: string, q: string) {
  const text = path.toLowerCase();
  if (name(text).startsWith(q)) return 0;
  if (text.includes(q)) return 1;
  let i = 0;
  for (const c of text) if (c === q[i]) i++;
  return i === q.length ? 2 : 3;
}
function match(text: string, term: string) {
  const start = text.toLowerCase().indexOf(term);
  if (start < 0 || !term) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, start + term.length)}</mark>
      {text.slice(start + term.length)}
    </>
  );
}
type Hit = { path: string; preview?: string };
export function Palette({
  mode,
  close,
  commands,
  initial,
}: {
  mode: string;
  close: () => void;
  commands: Record<string, () => unknown>;
  initial: string;
}) {
  const [query, change] = useState(initial),
    [index, select] = useState(0),
    [hits, results] = useState<Hit[]>([]);
  const files = useStore((s) => s.files),
    recent = useStore((s) => s.p.recent);
  const q = query.toLowerCase().trim();

  useEffect(() => {
    results([]);
    if (!q || q.startsWith("#") || mode === "Quick switcher") return;
    let current = true;
    const timer = setTimeout(
      () =>
        api<Hit[]>("search", { query: q })
          .then((h) => {
            if (current) results(h);
          })
          .catch(fail),
      70,
    );
    return () => {
      clearTimeout(timer);
      current = false;
    };
  }, [q, mode]);
  const ranked = files
    .map((f) => ({
      ...f,
      score: q.startsWith("#")
        ? f.tags?.some((t) => t.startsWith(q.slice(1)))
          ? 0
          : 3
        : score(f.path, q),
    }))
    .filter((f) => f.score < 3)
    .sort((a, b) => a.score - b.score);
  const paths = new Map<string, string>();
  const add = (f: Hit) => {
    if (!paths.has(f.path)) paths.set(f.path, f.preview ?? "");
  };
  if (!q)
    for (const path of recent) {
      const f = files.find((f) => f.path === path);
      if (f) add(f);
    }
  if (mode === "Global search") hits.forEach(add);
  ranked.slice(0, 60).forEach(add);
  hits.forEach(add);
  const actions =
    mode === "Search"
      ? Object.keys(commands).filter((x) => x.toLowerCase().includes(q))
      : [];
  const items = [
    ...actions.map((title) => ({
      title,
      preview: "Command",
      cmd: true,
      run: commands[title],
    })),
    ...Array.from(paths, ([title, preview]) => ({
      title,
      preview,
      cmd: false,
      run: () => openNote(title),
    })),
  ];

  if (!q) {
    const commandsFirst = items.splice(0, actions.length);
    items.splice(Math.min(recent.length, 6), 0, ...commandsFirst);
  }
  const chosen = Math.min(index, items.length - 1);
  function run(i: number) {
    const item = items[i];
    if (item) {
      close();
      item.run();
    }
  }

  return (
    <div className="palette">
      <input
        autoFocus
        aria-label={mode}
        value={query}
        onChange={(e) => {
          change(e.target.value);
          select(0);
        }}
        placeholder={
          mode === "Quick switcher"
            ? "Find by filename…"
            : "Notes, #tags, text or commands…"
        }
        onKeyDown={(e) => {
          if (e.key === "Enter") run(chosen);
          if (items.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            select(
              (chosen + items.length + (e.key === "ArrowDown" ? 1 : -1)) %
                items.length,
            );
          }
        }}
      />
      {!items.length && <p>No matches</p>}
      {items.map(({ title, preview, cmd }, i) => (
        <button
          type="button"
          key={title}
          ref={
            chosen === i
              ? (node) => {
                  node?.scrollIntoView({ block: "nearest" });
                }
              : null
          }
          className={chosen === i ? "active" : ""}
          onClick={() => run(i)}
        >
          {cmd ? <Command /> : <FileText />}
          <div>
            {match(title, q)}
            <p>{match(preview, q)}</p>
          </div>
        </button>
      ))}
    </div>
  );
}
