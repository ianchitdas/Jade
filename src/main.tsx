import "@fontsource-variable/inter";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { createRoot } from "react-dom/client";
import { useState, useEffect, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Palette, Relations, Network, daily } from "./Knowledge";
import { Assistant } from "./Assistant";
import {
  Calendar,
  Waypoints,
  Bookmark,
  PanelLeft,
  PanelRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
  X,
  ChevronDown,
  ChevronRight,
  Settings,
  Database,
  Ellipsis,
  Minus,
  Square,
  CircleCheck,
  Clock,
  Columns2,
  FilePlus,
  FileInput,
  ImagePlus,
  FileDown,
  PenLine,
  Trash2,
  Maximize,
  Search,
} from "lucide-react";
import logo from "../icon.png";
import { Editor, views, find } from "./Editor";
import { pickImages } from "./images";
import { exportPdf } from "./exportPdf";
import {
  useStore,
  discard,
  shortcuts,
  set,
  prefs,
  fail,
  openNote,
  closeTab,
  mutate,
  switchVault,
  start,
  save,
  copyDraft,
} from "./store";
import { name, parent, inside } from "./paths";

window.addEventListener("unhandledrejection", (e) => fail(e.reason));
const shortcut = navigator.platform.includes("Mac") ? "⌘" : "Ctrl";
const toggle = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((v) => v !== x) : [...xs, x];
type Menu = { path: string; x: number; y: number; doc?: boolean };
type Prompt = {
  title: string;
  value: string;
  accept: (value: string) => unknown;
};
function Modal({
  close,
  children,
}: {
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <motion.section
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        role="dialog"
        className="modal"
      >
        <button type="button" className="dismiss" title="Close" onClick={close}>
          <X />
        </button>
        {children}
      </motion.section>
    </div>
  );
}
function Outline({ path }: { path: string }) {
  const text = useStore((s) => s.docs[path]?.text ?? "");
  return (
    <details>
      <summary>Outline</summary>
      {Array.from(text.matchAll(/^(#{1,6}) (.+)$/gm), (m) => (
        <button
          type="button"
          key={m.index}
          style={{ paddingLeft: m[1].length * 12 }}
          onClick={() => {
            const v = views.get(path);
            const i = text.slice(0, m.index).split("\n").length;
            if (v) {
              v.dispatch({
                selection: { anchor: v.state.doc.line(i).from },
                scrollIntoView: true,
              });
              v.focus();
            } else
              document
                .querySelectorAll(
                  ".reading h1,.reading h2,.reading h3,.reading h4,.reading h5,.reading h6",
                )
                .forEach((el) => {
                  if (el.textContent === m[2]) el.scrollIntoView();
                });
          }}
        >
          {m[2]}
        </button>
      ))}
    </details>
  );
}
function Resize({ left = false }: { left?: boolean }) {
  return (
    <div
      className={"resize " + (left ? "l" : "r")}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          prefs({
            [left ? "left" : "right"]: Math.min(
              innerWidth * 0.34,
              Math.max(180, left ? e.clientX : innerWidth - e.clientX),
            ),
          });
      }}
    />
  );
}
function App() {
  const { root, p, files, dirs, docs, error, loading, zen, graph } = useStore();
  const [initial, tag] = useState("");
  const [modal, dialog] = useState("");
  const [prompt, ask] = useState<Prompt | null>(null);
  const [menu, show] = useState<Menu | null>(null);
  const [rename, renaming] = useState("");
  const [undo, deleted] = useState("");
  const [exporting, setExporting] = useState(false);
  const [notice, notify] = useState("");
  async function download(path: string) {
    if (exporting) return;
    setExporting(true);
    notify("");
    try {
      if (await exportPdf(path)) notify("PDF saved");
    } catch (e) {
      fail(e);
    } finally {
      setExporting(false);
    }
  }
  const { current: cur, tabs, split } = p;
  const file = docs[cur];
  const win = getCurrentWindow;
  const close = () => {
    tag("");
    dialog("");
    ask(null);
    show(null);
    renaming("");
  };
  function create(dir = "", folder = false) {
    ask({
      title: folder ? "New folder" : "New note",
      value: "",
      accept: (v) =>
        mutate(
          folder ? "folder" : "create",
          dir + v + (folder || /\.md$/i.test(v) ? "" : ".md"),
        ),
    });
  }
  function choose(op: string, path = "") {
    close();
    deleted("");
    return switchVault(op, path);
  }
  const vaultButtons = (
    <>
      <button
        type="button"
        className="primary"
        onClick={() =>
          ask({
            title: "Create vault in…",
            value: "",
            accept: (v) => choose("newVault", v),
          })
        }
      >
        <Plus /> Create a vault
      </button>
      <button type="button" onClick={() => choose("choose")}>
        <FolderOpen /> Open existing folder
      </button>
    </>
  );
  function move(path: string, to: string) {
    if (!to || to === path || inside(to, path)) return;
    return mutate("move", path, to);
  }
  function drop(dir: string) {
    return {
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: (e: React.DragEvent) => {
        e.stopPropagation();
        e.preventDefault();
        const path = e.dataTransfer.getData("application/jade");
        if (path) move(path, dir + path.split("/").pop());
      },
    };
  }
  function row(path: string, depth = 0, folder = false, alias = false) {
    const expanded = p.expanded.includes(path);
    const label = folder ? path.split("/").pop()! : name(path);
    const click = () =>
      folder ? prefs({ expanded: toggle(p.expanded, path) }) : openNote(path);
    return (
      <div key={path} {...(folder ? drop(path + "/") : {})}>
        {!alias && rename === path ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = String(
                new FormData(e.currentTarget).get("rename"),
              ).trim();
              if (v) move(path, parent(path) + v + (folder ? "" : ".md"));
              close();
            }}
          >
            <input
              name="rename"
              autoFocus
              onFocus={(e) => e.target.select()}
              onBlur={close}
              defaultValue={label}
            />
          </form>
        ) : (
          <button
            type="button"
            className={"row " + (cur === path && !graph ? "active" : "")}
            style={{ paddingLeft: 8 + depth * 17 + (folder ? 0 : 18) }}
            title={path}
            onClick={click}
            draggable
            onDragStart={(e) =>
              e.dataTransfer.setData("application/jade", path)
            }
            onKeyDown={(e) => {
              if (e.key === "F2") renaming(path);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              show({ path, x: e.clientX, y: e.clientY });
            }}
          >
            {folder ? (
              expanded ? (
                <>
                  <ChevronDown size={14} />
                  <FolderOpen />
                </>
              ) : (
                <>
                  <ChevronRight size={14} />
                  <Folder />
                </>
              )
            ) : (
              <FileText />
            )}
            <span className="truncate">{label}</span>
          </button>
        )}
        {folder && expanded && tree(path + "/", depth + 1)}
      </div>
    );
  }
  function tree(dir = "", depth = 0): ReactNode {
    return (
      <>
        {dirs.filter((d) => parent(d) === dir).map((d) => row(d, depth, true))}
        {files
          .filter((f) => parent(f.path) === dir)
          .map((f) => row(f.path, depth))}
      </>
    );
  }
  const actions: Record<string, () => unknown> = {
    "New note": () => create(parent(cur)),
    "Open note": () => dialog("Quick switcher"),
    Search: () => dialog("Search"),
    "Quick switcher": () => dialog("Quick switcher"),
    Save: () => save(cur),
    "Close tab": () => (graph ? set({ graph: false }) : cur && closeTab(cur)),
    "Next tab": () =>
      tabs.length && openNote(tabs[(tabs.indexOf(cur) + 1) % tabs.length]),
    Find: () => {
      if (cur) {
        set({ graph: false });
        prefs({ mode: p.mode === "Reading" ? "Live" : p.mode });
        setTimeout(() => find(cur), 60);
      }
    },
    "Global search": () => dialog("Global search"),
    "Graph view": () => set({ graph: !graph, zen: false }),
    Settings: () => dialog("Settings"),
    "Daily note": daily,
    "Zen mode": () => set({ zen: !zen, graph: false }),
    "Switch vault": () => dialog("Switch vault"),
    "New folder": () => create("", true),
    "Import Markdown": () => mutate("import", ""),
    ...(cur && !graph
      ? {
          "Insert image": () => pickImages(cur, views.get(cur)),
          "Export as PDF": () => download(cur),
        }
      : {}),
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        if (!modal && !prompt && !menu) set({ zen: false, graph: false });
        return;
      }
      if (!root || modal || prompt || rename) return;
      const key = e.key.toLowerCase();
      if (key === "f11") {
        e.preventDefault();
        set({ zen: !zen, graph: false });
        return;
      }
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.shiftKey && key === "tab" && tabs.length) {
        e.preventDefault();
        openNote(tabs[(tabs.indexOf(cur) + tabs.length - 1) % tabs.length]);
        return;
      }
      const action = Object.keys(shortcuts).find(
        (x) => p.shortcuts[x] === (e.shiftKey ? "shift+" : "") + key,
      );
      if (action) {
        e.preventDefault();
        e.stopPropagation();
        actions[action]();
      }
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });
  const left = root && !zen && !p.hideLeft,
    right = root && !zen && !graph && !p.hideRight;
  useEffect(() => {
    if (cur)
      document
        .querySelector(".tab.selected")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cur]);
  const buttonStar = (path: string) => (
    <button
      type="button"
      title="Toggle favorite"
      onClick={() => prefs({ stars: toggle(p.stars, path) })}
    >
      <Bookmark fill={p.stars.includes(path) ? "var(--mint)" : "none"} />
    </button>
  );
  const breadcrumb = (path: string) => (
    <div className="crumb">
      <FolderOpen />
      <span className="truncate">
        {path.replace(/\.md$/i, "").replaceAll("/", "   /   ")}
      </span>
      <div className="grow" />
      <button
        type="button"
        title={p.mode === "Reading" ? "Append image" : "Insert image"}
        onClick={() => pickImages(path, views.get(path))}
      >
        <ImagePlus />
      </button>
      {buttonStar(path)}
      <button
        type="button"
        title="Document options"
        onClick={(e) =>
          show({ path, x: e.clientX - 175, y: e.clientY, doc: true })
        }
      >
        <Ellipsis />
      </button>
    </div>
  );
  const doc = (path: string) => (
    <div
      key={path}
      className="pane"
      hidden={!tabs.includes(path) || graph || (path !== cur && path !== split)}
    >
      {!zen && breadcrumb(path)}
      {docs[path]?.conflict && (
        <div className="conflict">
          Draft differs from disk.{" "}
          <button
            type="button"
            onClick={() =>
              ask({
                title: "Save draft as a new note",
                value: name(path) + " copy",
                accept: (v) =>
                  copyDraft(
                    path,
                    (dirs.includes(parent(path).slice(0, -1))
                      ? parent(path)
                      : "") +
                      v +
                      ".md",
                  ),
              })
            }
          >
            Save copy
          </button>
          <button
            type="button"
            onClick={() => dialog("Discard draft: " + path)}
          >
            Discard draft
          </button>
        </div>
      )}
      <div className="scroll">
        <div className="paper">
          <Editor path={path} />
        </div>
      </div>
    </div>
  );
  const menuDir =
    menu && (dirs.includes(menu.path) ? menu.path + "/" : parent(menu.path));
  return (
    <div
      className={"app " + (p.light ? "light " : "") + (zen ? "zen" : "")}
      style={
        {
          "--left": left ? p.left + "px" : "0px",
          "--right": right ? p.right + "px" : "0px",
          "--width": p.width + "px",
          "--size": p.size + "px",
        } as CSSProperties
      }
      onMouseDown={(e) => {
        if (!(e.target as Element).closest(".menu")) show(null);
      }}
    >
      <header data-tauri-drag-region>
        {left && (
          <div className="brand" data-tauri-drag-region>
            <img src={logo} alt="" />
            Jade
          </div>
        )}
        {root && !zen && (
          <>
            <button
              type="button"
              title="Toggle files"
              onClick={() => prefs({ hideLeft: !p.hideLeft })}
            >
              <PanelLeft />
            </button>
            <div className="tabs">
              {tabs.map((x) => (
                <div
                  key={x}
                  className={"tab " + (cur === x && !graph ? "selected" : "")}
                >
                  <button type="button" title={x} onClick={() => openNote(x)}>
                    <FileText />
                    <span className="truncate">{name(x)}</span>
                    {docs[x]?.dirty ? " •" : ""}
                  </button>
                  <button
                    type="button"
                    title={"Close " + name(x)}
                    onClick={() => closeTab(x)}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              title="New note"
              onClick={() => create(parent(cur))}
            >
              <Plus />
            </button>
          </>
        )}
        <div data-tauri-drag-region className="grow h-full" />
        {zen ? (
          <button type="button" onClick={() => set({ zen: false })}>
            Exit Zen
          </button>
        ) : (
          root && (
            <>
              {!left && (
                <button
                  type="button"
                  title="Settings"
                  onClick={() => dialog("Settings")}
                >
                  <Settings />
                </button>
              )}
              {!graph && (
                <button
                  type="button"
                  title="Toggle connections"
                  onClick={() => prefs({ hideRight: !p.hideRight })}
                >
                  <PanelRight />
                </button>
              )}
            </>
          )
        )}
        <button type="button" title="Minimize" onClick={() => win().minimize()}>
          <Minus />
        </button>
        <button
          type="button"
          title="Maximize / restore"
          onClick={() => win().toggleMaximize()}
        >
          <Square size={14} />
        </button>
        <button
          type="button"
          className="exit"
          title="Close window"
          onClick={() => win().close()}
        >
          <X />
        </button>
      </header>
      {!root ? (
        <div className="welcome">
          <img src={logo} alt="" />
          <h1>Jade</h1>
          <p>A second brain for you and your AI agents.</p>
          {!loading && vaultButtons}
        </div>
      ) : (
        <>
          {left && (
            <aside className="left">
              <Resize left />
              <button type="button" className="search" onClick={actions.Search}>
                <Search /> Search <div className="grow" />
                <kbd>
                  {shortcut} {p.shortcuts.Search.toUpperCase()}
                </kbd>
              </button>
              <button type="button" onClick={daily}>
                <Calendar />
                Daily note
              </button>
              <button
                type="button"
                className={graph ? "active" : ""}
                onClick={actions["Graph view"]}
              >
                <Waypoints />
                Graph view
              </button>
              <div
                className="explorer"
                {...drop("")}
                onKeyDown={(e) => {
                  if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                    e.preventDefault();
                    const rows = Array.from(
                      e.currentTarget.querySelectorAll<HTMLButtonElement>(
                        ".row",
                      ),
                    );
                    rows[
                      rows.indexOf(e.target as HTMLButtonElement) +
                        (e.key === "ArrowUp" ? -1 : 1)
                    ]?.focus();
                  }
                }}
              >
                {p.stars.length > 0 && (
                  <details open>
                    <summary>Favorites</summary>
                    {p.stars.map((x) => row(x, 0, false, true))}
                  </details>
                )}
                <div className="section">
                  Files
                  <div className="grow" />
                  <button
                    type="button"
                    title="New folder"
                    onClick={() => create("", true)}
                  >
                    <FolderPlus />
                  </button>
                  <button
                    type="button"
                    title="New note"
                    onClick={() => create()}
                  >
                    <Plus />
                  </button>
                </div>
                {tree()}
                {p.recent.length > 0 && (
                  <details>
                    <summary>
                      <Clock size={14} /> Recent notes
                    </summary>
                    {p.recent.map((x) => row(x, 0, false, true))}
                  </details>
                )}
              </div>
              <div className="vault">
                <button type="button" onClick={() => dialog("Switch vault")}>
                  <Database />
                  <span className="truncate">{root.split(/[\\/]/).pop()}</span>
                  <ChevronDown size={14} />
                </button>
                <div className="grow" />
                <button
                  type="button"
                  title="Settings"
                  onClick={() => dialog("Settings")}
                >
                  <Settings />
                </button>
              </div>
            </aside>
          )}
          <main>
            {graph && <Network />}
            <div className="panes" hidden={graph}>
              {[cur, split, ...tabs.filter((t) => t !== cur && t !== split)]
                .filter(Boolean)
                .map(doc)}
              {!file && !graph && (
                <div className="empty">
                  <h2>Start writing</h2>
                  <button type="button" onClick={() => create()}>
                    <FilePlus />
                    New note
                  </button>
                  <button type="button" onClick={() => mutate("import", "")}>
                    <FileInput />
                    Import Markdown
                  </button>
                </div>
              )}
            </div>
            {!zen && file && !graph && (
              <footer>
                <CircleCheck size={15} />
                {file.conflict
                  ? "Needs review"
                  : file.dirty
                    ? "Unsaved"
                    : "Saved locally"}
                <div className="grow" />
                {file.text.match(/\S+/g)?.length ?? 0} words ·{" "}
                {file.text.length} characters
              </footer>
            )}
          </main>
          <aside className="right" hidden={!right}>
            <Resize />
            <Assistant key={root}>
              {right && cur && (
                <>
                  <Relations
                    path={cur}
                    tag={(value) => {
                      tag(value);
                      dialog("Search");
                    }}
                  />
                  <Outline path={cur} />
                </>
              )}
            </Assistant>
          </aside>
        </>
      )}
      {menu && (
        <div
          className="menu"
          style={{
            left: Math.max(4, Math.min(innerWidth - 215, menu.x)),
            top: Math.min(innerHeight - 360, menu.y),
          }}
          onClick={() => show(null)}
        >
          {menu.doc && (
            <>
              <button
                type="button"
                onClick={() => pickImages(menu.path, views.get(menu.path))}
              >
                <ImagePlus />
                {p.mode === "Reading" ? "Append image" : "Insert image"}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => download(menu.path)}
              >
                <FileDown />
                Export as PDF
              </button>
              {["Live", "Source", "Reading"].map((mode) => (
                <button
                  type="button"
                  key={mode}
                  className={p.mode === mode ? "active" : ""}
                  onClick={() => prefs({ mode })}
                >
                  {mode}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  prefs({ mode: "Live" });
                  setTimeout(() => find(menu.path), 50);
                }}
              >
                <Search />
                Find and replace
              </button>
              {files.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    split ? prefs({ split: "" }) : dialog("Split with…")
                  }
                >
                  <Columns2 />
                  {split ? "Close split" : "Split with…"}
                </button>
              )}
              <button type="button" onClick={() => set({ zen: true })}>
                <Maximize />
                Zen mode
              </button>
            </>
          )}
          {!menu.doc && (
            <>
              <button type="button" onClick={() => create(menuDir!)}>
                <FilePlus />
                New note
              </button>
              <button type="button" onClick={() => create(menuDir!, true)}>
                <FolderPlus />
                New folder
              </button>
            </>
          )}
          <button type="button" onClick={() => mutate("import", menuDir!)}>
            <FileInput />
            Import Markdown
          </button>
          <button
            type="button"
            onClick={() => {
              prefs({
                hideLeft: false,
                expanded: [
                  ...new Set([
                    ...p.expanded,
                    ...dirs.filter((d) => inside(menu.path, d)),
                  ]),
                ],
              });
              renaming(menu.path);
            }}
          >
            <PenLine />
            Rename
          </button>
          <button
            type="button"
            onClick={() => dialog("Move to trash: " + menu.path)}
          >
            <Trash2 />
            Move to trash
          </button>
        </div>
      )}
      {(prompt || modal) && (
        <Modal close={close}>
          <h2>{prompt?.title || modal}</h2>
          {prompt ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (value && !/[\\/]/.test(value)) {
                  close();
                  prompt.accept(value);
                }
              }}
            >
              <input
                required
                autoFocus
                name="name"
                placeholder="Name"
                defaultValue={prompt.value}
                pattern="[^/\\]+"
              />
              <button type="submit" className="primary">
                Continue
              </button>
            </form>
          ) : ["Search", "Quick switcher", "Global search"].includes(modal) ? (
            <Palette
              mode={modal}
              close={close}
              commands={actions}
              initial={initial}
            />
          ) : modal === "Switch vault" ? (
            <>
              {vaultButtons}
              <button
                type="button"
                onClick={() => {
                  close();
                  mutate("import", "");
                }}
              >
                <FileInput />
                Import Markdown
              </button>
              <small>{root}</small>
            </>
          ) : modal === "Keyboard shortcuts" ? (
            <>
              {Object.keys(shortcuts).map((x) => (
                <label key={x}>
                  {x}
                  <button
                    type="button"
                    className="key"
                    title="Focus and press a key, optionally with Shift"
                    onClick={(e) => e.currentTarget.focus()}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Escape" ||
                        e.key === "Tab" ||
                        e.key.length !== 1
                      )
                        return;
                      e.preventDefault();
                      const value =
                        (e.shiftKey ? "shift+" : "") + e.key.toLowerCase();
                      const other = Object.keys(p.shortcuts).find(
                        (k) => p.shortcuts[k] === value,
                      );
                      if (other && other !== x) {
                        fail("Already used by " + other);
                        return;
                      }
                      prefs({ shortcuts: { ...p.shortcuts, [x]: value } });
                    }}
                  >
                    {shortcut} + {p.shortcuts[x].toUpperCase()}
                  </button>
                </label>
              ))}
              <small>
                Focus a shortcut and press a letter, optionally with Shift. F11
                toggles Zen.
              </small>
              <button type="button" onClick={() => prefs({ shortcuts })}>
                Restore defaults
              </button>
            </>
          ) : modal === "Settings" ? (
            <>
              <label>
                Light theme
                <input
                  type="checkbox"
                  checked={p.light}
                  onChange={() => prefs({ light: !p.light })}
                />
              </label>
              <label>
                Text · {p.size}px
                <input
                  type="range"
                  min="14"
                  max="24"
                  value={p.size}
                  onChange={(e) => prefs({ size: +e.target.value })}
                />
              </label>
              <label>
                Page · {p.width}px
                <input
                  type="range"
                  min="480"
                  max="1080"
                  value={p.width}
                  onChange={(e) => prefs({ width: +e.target.value })}
                />
              </label>
              <label>
                Editor
                <select
                  value={p.mode}
                  onChange={(e) => prefs({ mode: e.target.value })}
                >
                  {["Live", "Source", "Reading"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => dialog("Switch vault")}>
                <Database />
                Switch vault
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  prefs({
                    left: 250,
                    right: 300,
                    hideLeft: false,
                    hideRight: false,
                  });
                }}
              >
                Reset layout
              </button>
              <button
                type="button"
                onClick={() => dialog("Keyboard shortcuts")}
              >
                Keyboard shortcuts
              </button>
            </>
          ) : modal === "Split with…" ? (
            files
              .filter((f) => f.path !== cur)
              .map((f) => (
                <button
                  type="button"
                  key={f.path}
                  onClick={async () => {
                    close();
                    await openNote(f.path);
                    prefs({ current: cur, split: f.path });
                  }}
                >
                  {f.path}
                </button>
              ))
          ) : modal.startsWith("Discard") ? (
            <button
              type="button"
              onClick={() => {
                close();
                discard(modal.slice(15));
              }}
            >
              Discard local draft and reload disk
            </button>
          ) : (
            <>
              <p>Includes all contents. Recoverable in .jade/trash.</p>
              <button
                type="button"
                onClick={async () => {
                  close();
                  deleted((await mutate("trash", modal.slice(15))) || "");
                }}
              >
                Confirm deletion
              </button>
            </>
          )}
        </Modal>
      )}
      {(error || undo || notice || exporting) && (
        <div className="toast">
          {error || (exporting ? "Preparing PDF…" : notice || "Moved to trash")}
          {!error && !notice && !exporting && undo && (
            <button
              type="button"
              onClick={async () => {
                await mutate("restore", undo);
                deleted("");
              }}
            >
              Undo
            </button>
          )}
          {!exporting && (
            <button
              type="button"
              title="Dismiss"
              onClick={() => {
                set({ error: "" });
                if (!error && !notice) deleted("");
                notify("");
              }}
            >
              <X />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
start();
