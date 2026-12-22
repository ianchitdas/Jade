import { useEffect, useRef, useState } from "react";
import { EditorState, type Range } from "@codemirror/state";
import {
  EditorView,
  Decoration,
  WidgetType,
  ViewPlugin,
  keymap,
  drawSelection,
  highlightActiveLine,
  type ViewUpdate,
} from "@codemirror/view";
import {
  history,
  historyKeymap,
  defaultKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { markdown, markdownKeymap } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { GFM } from "@lezer/markdown";
import {
  syntaxHighlighting,
  defaultHighlightStyle,
  syntaxTree,
} from "@codemirror/language";
import { searchKeymap, openSearchPanel } from "@codemirror/search";
import {
  autocompletion,
  completionKeymap,
  type CompletionContext,
} from "@codemirror/autocomplete";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import frontmatter from "remark-frontmatter";
import katex from "rehype-katex";
import highlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import { api, edit, get, openNote, fail, useStore } from "./store";
import { resolve, name } from "./paths";
import { ImagePreview, imageEvents, imageUrl, notePath } from "./images";

export const views = new Map<string, EditorView>();
export function find(path: string) {
  const view = views.get(path);
  if (view) openSearchPanel(view);
}
function follow(path: string, target: string) {
  const note = resolve(
    path,
    target,
    get().files.map((f) => f.path),
  );
  if (note) openNote(note).catch(fail);
  else fail("No unique note matches “" + target + "”.");
}
class Check extends WidgetType {
  checked: boolean;
  constructor(checked: boolean) {
    super();
    this.checked = checked;
  }
  toDOM() {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.ariaLabel = "Toggle task";
    return input;
  }
  ignoreEvent() {
    return false;
  }
}
function decorate(view: EditorView) {
  const marks: Range<Decoration>[] = [];
  const { state } = view;
  const selection = state.selection.main;
  const tree = syntaxTree(state);
  for (const range of view.visibleRanges) {
    let line = state.doc.lineAt(range.from);
    while (true) {
      const { from, to, text } = line;
      const active =
        view.hasFocus && selection.from <= to && selection.to >= from;
      const block = tree.resolveInner(from + Math.min(1, line.length), -1);
      const heading = text.match(/^(#{1,6})\s+/);
      const prefix = text.match(/^(\s*)[-+*] \[([ xX])\] /);
      const bullet = text.match(/^\s*[-+*] /);
      const quote = text.match(/^> ?/);
      const code =
        block.name === "CodeText" ||
        block.name === "CodeMark" ||
        block.name === "FencedCode";
      const cls = code
        ? "code"
        : heading
          ? "h" + heading[1].length
          : quote
            ? "quote"
            : prefix
              ? "task"
              : bullet
                ? "bullet"
                : "";
      if (cls) marks.push(Decoration.line({ class: "md-" + cls }).range(from));
      if (!active && !code) {
        const hide = (a: number, b: number) => {
          if (b > a)
            marks.push(Decoration.replace({}).range(from + a, from + b));
        };
        if (prefix)
          marks.push(
            Decoration.replace({ widget: new Check(prefix[2] !== " ") }).range(
              from + prefix[1].length,
              from + prefix[0].length,
            ),
          );
        else if (heading || quote) hide(0, (heading || quote)![0].length);
        else if (bullet) hide(bullet[0].length - 2, bullet[0].length);
        const re =
          /!?\[\[([^\]]+)\]\]|!?\[([^\]]*)\]\(([^)]+)\)|(\*\*|~~|\x60|\*|_)(.+?)\4|(?:^|\s)(#[\p{L}\d_/-]+)/gu;
        for (const m of text.matchAll(re)) {
          const start = m.index;
          if (m[3] && m[0].startsWith("!")) {
            marks.push(
              Decoration.replace({
                widget: new ImagePreview(state.facet(notePath), m[3], m[2]),
              }).range(from + start, from + start + m[0].length),
            );
            continue;
          }
          const label = m[1]?.split("|").at(-1) || m[2] || m[5] || m[6];
          if (!label) continue;
          const a =
              start +
              (m[1]
                ? m[0].length - 2 - label.length
                : m[2]
                  ? 1
                  : (m[4]?.length ?? m[0].indexOf(label))),
            b = a + label.length;
          const target = m[1]?.split("|")[0] || m[3];
          const style = target
            ? "link"
            : m[6]
              ? "tag"
              : m[4] === "**"
                ? "bold"
                : m[4] === "~~"
                  ? "strike"
                  : m[4] === "\x60"
                    ? "inline"
                    : "italic";
          if (!m[6]) {
            hide(start, a);
            hide(b, start + m[0].length);
          }
          marks.push(
            Decoration.mark({
              class: "md-" + style,
              attributes: target ? { "data-note": target } : undefined,
            }).range(from + a, from + b),
          );
        }
      }
      if (to >= range.to) break;
      line = state.doc.line(line.number + 1);
    }
  }
  return Decoration.set(marks, true);
}
const live = ViewPlugin.fromClass(
  class {
    decorations;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        u.focusChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      )
        this.decorations = decorate(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);
function complete(c: CompletionContext) {
  const link = c.matchBefore(/\[\[[^\]\n]*/);
  if (link)
    return {
      from: link.from + 2,
      options: get().files.map((f) => ({
        label: name(f.path),
        detail: f.path,
        apply:
          f.path.slice(0, -3) +
          (f.path.includes("/") ? "|" + name(f.path) : "") +
          "]]",
      })),
    };
  const slash = c.matchBefore(/\/\w*$/);
  if (slash)
    return {
      from: slash.from,
      options: Object.entries({
        Heading: "# ",
        Subheading: "## ",
        Task: "- [ ] ",
        Quote: "> ",
        Code: "~~~\n\n~~~",
        Table: "| A | B |\n|---|---|\n|   |   |",
        Link: "[[",
        Date: new Date().toLocaleDateString(),
      }).map(([label, apply]) => ({ label: "/" + label, apply })),
    };
  return null;
}
function Image({
  path,
  src,
  alt,
}: {
  path: string;
  src: string;
  alt?: string;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl("");
    let mounted = true;
    imageUrl(path, src)
      .then((url) => {
        if (mounted) setUrl(url);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [path, src]);
  return url ? (
    <img src={url} alt={alt} />
  ) : (
    <span>{alt || "Image unavailable"}</span>
  );
}
// GFM's generated checkbox has no source position. Its list item does.
type TaskNode = {
  tagName?: string;
  position?: { start: { line: number } };
  children?: TaskNode[];
};
function positionTasks() {
  return (tree: TaskNode) => {
    function visit(node: TaskNode, item?: TaskNode) {
      if (node.tagName === "input" && item) node.position = item.position;
      for (const child of node.children ?? [])
        visit(child, node.tagName === "li" ? node : item);
    }
    visit(tree);
  };
}
export function Read({
  path,
  text,
  embedded = false,
  printEmbeds,
}: {
  path: string;
  text: string;
  embedded?: boolean;
  printEmbeds?: Record<string, string>;
}) {
  const [embeds, setEmbeds] = useState<Record<string, string>>(
    printEmbeds ?? {},
  );
  useEffect(() => {
    if (embedded || printEmbeds) return;
    for (const m of text.matchAll(/!\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g)) {
      const p = resolve(
        path,
        m[1],
        get().files.map((f) => f.path),
      );
      if (p)
        api<{ text: string }>("read", { path: p })
          .then((d) => setEmbeds((old) => ({ ...old, [p]: d.text })))
          .catch(fail);
    }
  }, [path, text, embedded, printEmbeds]);
  return (
    <Markdown
      remarkPlugins={[gfm, math, frontmatter]}
      rehypePlugins={[positionTasks, katex, highlight]}
      components={{
        img: ({ src, alt }) =>
          printEmbeds ? (
            <img data-source={String(src || "")} data-note={path} alt={alt} />
          ) : (
            <Image path={path} src={String(src || "")} alt={alt} />
          ),
        a: ({ href = "", children }) => {
          const p = href.startsWith("embed/")
            ? resolve(
                path,
                decodeURIComponent(href.slice(6)),
                get().files.map((f) => f.path),
              )
            : null;
          if (p && embeds[p])
            return (
              <span className="embed">
                <Read
                  embedded
                  path={p}
                  text={embeds[p]}
                  printEmbeds={printEmbeds}
                />
              </span>
            );
          return (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                follow(path, p || href);
              }}
            >
              {children}
            </a>
          );
        },
        input: ({ node, checked }) => (
          <input
            type="checkbox"
            aria-label="Toggle task"
            disabled={embedded}
            checked={!!checked}
            onChange={() => {
              const line = node?.position?.start.line;
              const lines = text.split("\n");
              const index = line ? line - 1 : -1;
              if (index < 0) return;
              lines[index] = lines[index].replace(
                /\[[ xX]\]/,
                checked ? "[ ]" : "[x]",
              );
              edit(path, lines.join("\n"));
            }}
          />
        ),
      }}
    >
      {text
        .replace(
          /(!?)\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,
          (_, bang, target, label) =>
            "[" +
            (label || target) +
            "](" +
            (bang ? "embed/" : "") +
            encodeURIComponent(target) +
            ")",
        )
        .replace(
          /\]\(([^)\n]* [^)\n]*)\)/g,
          (_, s) => "](" + s.replaceAll(" ", "%20") + ")",
        )}
    </Markdown>
  );
}
export function Editor({ path }: { path: string }) {
  const host = useRef<HTMLDivElement>(null);
  const doc = useStore((s) => s.docs[path]);
  const mode = useStore((s) => s.p.mode);
  const version = doc?.version;
  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuild CodeMirror only on external revisions, not keystrokes.
  useEffect(() => {
    if (!host.current || mode === "Reading") return;
    const initial = get().docs[path]?.text ?? "";
    const view = new EditorView({
      parent: host.current,
      doc: initial,
      extensions: [
        ...(initial.includes("\r\n") && !/(^|[^\r])\n/.test(initial)
          ? [EditorState.lineSeparator.of("\r\n")]
          : []),
        history(),
        notePath.of(path),
        imageEvents,
        drawSelection(),
        EditorView.lineWrapping,
        markdown({ extensions: GFM, codeLanguages: languages }),
        autocompletion({ override: [complete] }),
        syntaxHighlighting(defaultHighlightStyle),
        keymap.of([
          ...completionKeymap,
          ...markdownKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        mode === "Live" ? live : highlightActiveLine(),
        EditorView.contentAttributes.of({
          "aria-label": name(path),
          spellcheck: "true",
        }),
        EditorView.domEventHandlers({
          mousedown(e, v) {
            const el = e.target as HTMLElement;
            if (el.dataset.note) {
              e.preventDefault();
              follow(path, el.dataset.note);
              return true;
            }
            if (el.tagName === "INPUT" && el.closest(".md-task")) {
              e.preventDefault();
              const l = v.state.doc.lineAt(v.posAtDOM(el.closest(".cm-line")!));
              if (!/^\s*[-*+] \[[ xX]\]/.test(l.text)) return true;
              const at = l.from + l.text.indexOf("[") + 1;
              v.dispatch({
                changes: {
                  from: at,
                  to: at + 1,
                  insert: l.text[at - l.from] === " " ? "x" : " ",
                },
              });
              return true;
            }
          },
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) edit(path, u.state.sliceDoc());
        }),
      ],
    });
    views.set(path, view);
    if (!initial) view.focus();
    return () => {
      views.delete(path);
      view.destroy();
    };
  }, [path, mode, version]);
  return mode === "Reading" ? (
    <article className="reading">
      <Read path={path} text={doc.text} />
    </article>
  ) : (
    <div ref={host} className={mode === "Live" ? "live" : "source"} />
  );
}
