import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inside, parent } from "./paths";
export type FileInfo = {
  path: string;
  base: string;
  links?: string[];
  tags?: string[];
  preview?: string;
  snippets?: Record<string, string>;
};
type Doc = {
  text: string;
  base: string;
  dirty?: boolean;
  conflict?: boolean;
  version?: number;
};
export const shortcuts = {
  "New note": "n",
  "Open note": "o",
  Search: "k",
  "Quick switcher": "p",
  Save: "s",
  "Close tab": "w",
  "Next tab": "tab",
  Find: "f",
  "Global search": "shift+f",
  "Graph view": "g",
  Settings: ",",
};
const defaults = {
  shortcuts: shortcuts as Record<string, string>,
  tabs: [] as string[],
  current: "",
  recent: [] as string[],
  stars: [] as string[],
  expanded: [] as string[],
  left: 250,
  right: 300,
  hideLeft: false,
  hideRight: false,
  width: 720,
  light: false,
  mode: "Live",
  split: "",
  size: 18,
};
type Prefs = typeof defaults;
type State = {
  root: string;
  p: Prefs;
  files: FileInfo[];
  dirs: string[];
  docs: Record<string, Doc>;
  error: string;
  loading: boolean;
  zen: boolean;
  graph: boolean;
};
export const useStore = create<State>(() => ({
  root: "",
  p: defaults,
  files: [],
  dirs: [],
  docs: {},
  error: "",
  loading: true,
  zen: false,
  graph: false,
}));
export const get = useStore.getState,
  set = useStore.setState;
export const fail = (e: unknown) => set({ error: String(e) });
export const api = <T = void>(op: string, args: Record<string, unknown> = {}) =>
  invoke<T>("vault", { op, args: { root: get().root, ...args } });
export const prefs = (delta: Partial<Prefs>) =>
  set({ p: { ...get().p, ...delta } });
let persistTimer: number;
useStore.subscribe((s, old) => {
  if (s.root && s.p !== old.p) {
    clearTimeout(persistTimer);
    if (s.p !== defaults)
      persistTimer = window.setTimeout(() => persist().catch(fail), 180);
  }
});
async function persist() {
  clearTimeout(persistTimer);
  if (get().root) await api("workspace", { data: JSON.stringify(get().p) });
}
function update(path: string, doc: Doc) {
  set({ docs: { ...get().docs, [path]: doc } });
}
const prefix = () => "draft:" + JSON.stringify(get().root) + ":";
function backup(path: string, doc: Doc) {
  try {
    localStorage.setItem(prefix() + path, JSON.stringify(doc));
  } catch {
    fail("Recovery storage full. Save before closing.");
  }
}
const timers = new Map<string, number>();
const pending = new Map<string, Promise<boolean>>();
export function edit(path: string, text: string) {
  const doc = { ...get().docs[path], text, dirty: true };
  update(path, doc);
  backup(path, doc);
  clearTimeout(timers.get(path));
  timers.set(
    path,
    window.setTimeout(() => save(path), 500),
  );
}
export async function save(path: string): Promise<boolean> {
  if (pending.has(path)) return (await pending.get(path)!) && save(path);
  const doc = get().docs[path];
  if (!doc?.dirty) return true;
  if (doc.conflict) return false;
  const job = api<string>("save", { path, data: doc.text, base: doc.base })
    .then((base) => {
      const latest = get().docs[path];
      const dirty = latest.text !== doc.text;
      update(path, { ...latest, dirty, base });
      if (dirty) backup(path, get().docs[path]);
      else localStorage.removeItem(prefix() + path);
      return true;
    })
    .catch((e) => {
      update(path, { ...get().docs[path], conflict: true });
      fail(e);
      return false;
    })
    .finally(() => pending.delete(path));
  pending.set(path, job);
  const ok = await job;
  return ok && get().docs[path]?.dirty ? save(path) : ok;
}
export async function flush() {
  for (const path of Object.keys(get().docs))
    if (!(await save(path))) {
      activate(path);
      fail("Resolve the unsaved note before continuing.");
      return false;
    }
  await persist();
  return true;
}
export async function reload(path: string) {
  const disk = await api<Doc>("read", { path });
  update(path, { ...disk, version: (get().docs[path]?.version ?? 0) + 1 });
  localStorage.removeItem(prefix() + path);
}
export async function discard(path: string) {
  if (get().files.some((f) => f.path === path)) return reload(path);
  localStorage.removeItem(prefix() + path);
  update(path, { ...get().docs[path], dirty: false });
  await closeTab(path);
}
export async function copyDraft(path: string, to: string) {
  await api("create", { path: to, data: get().docs[path].text });
  await discard(path);
  await scan();
  await openNote(to);
}
function activate(path: string) {
  const { p } = get();
  const folders = parent(path)
    .split("/")
    .filter(Boolean)
    .map((_, i) =>
      path
        .split("/")
        .slice(0, i + 1)
        .join("/"),
    );
  prefs({
    tabs: [...new Set([...p.tabs, path])],
    current: path,
    split: p.split === path ? "" : p.split,
    recent: [path, ...p.recent.filter((x) => x !== path)].slice(0, 12),
    expanded: [...new Set([...p.expanded, ...folders])],
  });
  set({ graph: false });
}
export async function openNote(path: string) {
  if (!get().docs[path]) {
    const root = get().root;
    const disk = await api<Doc>("read", { path });
    if (root !== get().root) return;
    if (!get().docs[path]) update(path, disk);
  }
  activate(path);
}
export async function closeTab(path: string) {
  if (!(await save(path))) {
    activate(path);
    return;
  }
  const { p, docs } = get();
  const tabs = p.tabs.filter((x) => x !== path);
  const next = { ...docs };
  delete next[path];
  clearTimeout(timers.get(path));
  timers.delete(path);
  const current = p.current === path ? (tabs.at(-1) ?? "") : p.current;
  set({
    docs: next,
    p: {
      ...p,
      tabs,
      current,
      split: p.split === path || current === p.split ? "" : p.split,
    },
  });
}
let generation = 0;
export async function scan() {
  const token = ++generation;
  const result = await api<
    Pick<State, "files" | "dirs"> & { skipped: string[] }
  >("scan");
  if (token !== generation) return;
  if (result.skipped.length)
    fail(
      "Skipped unreadable Markdown: " + result.skipped.slice(0, 3).join(", "),
    );
  result.files.sort((a, b) => a.path.localeCompare(b.path));
  result.dirs.sort();
  if (
    JSON.stringify(result.files) !== JSON.stringify(get().files) ||
    JSON.stringify(result.dirs) !== JSON.stringify(get().dirs)
  )
    set(result);
  const revisions = new Map(result.files.map((f) => [f.path, f.base]));
  for (const [path, doc] of Object.entries(get().docs)) {
    if (
      revisions.get(path) === doc.base ||
      pending.has(path) ||
      token !== generation
    )
      continue;
    if (doc.dirty || !revisions.has(path)) {
      update(path, { ...doc, dirty: true, conflict: true });
      backup(path, get().docs[path]);
    } else {
      const disk = await api<Doc>("read", { path });
      if (get().docs[path] === doc && token === generation)
        update(path, { ...disk, version: (doc.version ?? 0) + 1 });
    }
  }
}
export async function switchVault(op: string, path = "") {
  if (!(await flush())) return;
  const opened = await api<{ root: string; prefs: string | null } | null>(op, {
    path,
  });
  if (!opened) return;
  generation++;
  set({
    root: opened.root,
    p: defaults,
    docs: {},
    files: [],
    dirs: [],
    graph: false,
    zen: false,
    error: "",
  });
  await scan();
  let saved: Partial<Prefs> = {};
  try {
    saved = JSON.parse(opened.prefs || "{}") ?? {};
  } catch {
    fail("Workspace preferences could not be read.");
  }
  const p = {
    ...defaults,
    ...saved,
    shortcuts: { ...shortcuts, ...saved.shortcuts },
  };
  for (const key of ["tabs", "recent", "expanded", "stars"] as const) {
    p[key] = Array.isArray(p[key])
      ? [...new Set(p[key].filter((x) => typeof x === "string"))]
      : [];
  }
  if (!["Live", "Reading", "Source"].includes(p.mode)) p.mode = "Live";
  const exists = (x: string) => get().files.some((f) => f.path === x);
  const docs: Record<string, Doc> = {};
  for (const key of Object.keys(localStorage).filter((k) =>
    k.startsWith(prefix()),
  )) {
    const path = key.slice(prefix().length);
    const draft = JSON.parse(localStorage.getItem(key)!);
    docs[path] = { ...draft, dirty: true, conflict: true };
  }
  for (const path of p.tabs.filter(exists))
    if (!docs[path]) docs[path] = await api<Doc>("read", { path });
  const tabs = Object.keys(docs);
  const current = tabs.includes(p.current) ? p.current : (tabs[0] ?? "");
  set({
    docs,
    p: {
      ...p,
      tabs,
      current,
      split: p.split !== current && tabs.includes(p.split) ? p.split : "",
      recent: p.recent.filter(exists),
      stars: p.stars.filter(exists),
    },
  });
  if (!opened.prefs && !tabs.length && get().files.length)
    await openNote(get().files[0].path);
}
export async function mutate(op: string, path: string, to = "", data = "") {
  if (!(await flush())) return;
  const result = await api<string>(op, { path, to, data });
  if (op === "move" || op === "trash") {
    const { p, docs } = get();
    const remap = (x: string) =>
      inside(x, path) ? (to ? to + x.slice(path.length) : "") : x;
    const list = (xs: string[]) => xs.map(remap).filter(Boolean);
    const tabs = list(p.tabs);
    set({
      docs: Object.fromEntries(
        Object.entries(docs)
          .filter(([x]) => remap(x))
          .map(([x, d]) => [remap(x), d]),
      ),
      p: {
        ...p,
        tabs,
        current: remap(p.current) || tabs.at(-1) || "",
        split: "",
        recent: list(p.recent),
        stars: list(p.stars),
        expanded: list(p.expanded),
      },
    });
  }
  await scan();
  if (op === "create" || (op === "import" && result))
    await openNote(op === "create" ? path : result);
  if (op === "folder") prefs({ expanded: [...get().p.expanded, path] });
  return result;
}
export async function start() {
  try {
    const win = getCurrentWindow();
    await win.onCloseRequested(async (e) => {
      e.preventDefault();
      if (await flush()) await win.destroy();
    });
    let timer: number;
    await listen("vault-change", () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (get().root) scan().catch(fail);
      }, 300);
    });
    await switchVault("resume");
  } catch (e) {
    fail(e);
  } finally {
    set({ loading: false });
  }
}
