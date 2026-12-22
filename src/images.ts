import { Facet, Text } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { api, edit, fail, get } from "./store";
import { imageMarkdown, relative } from "./paths";

const accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";
export const notePath = Facet.define<string, string>({
  combine: (values) => values[0],
});

export function imageUrl(path: string, src: string) {
  const file = relative(path, src);
  if (!file || src.includes(":") || src.startsWith("//"))
    return Promise.reject(new Error("Not a local image"));
  return api<string>("image", { path: file });
}

export class ImagePreview extends WidgetType {
  constructor(path: string, src: string, alt: string) {
    super();
    this.path = path;
    this.src = src;
    this.alt = alt;
  }
  path: string;
  src: string;
  alt: string;
  eq(other: ImagePreview) {
    return (
      this.path === other.path &&
      this.src === other.src &&
      this.alt === other.alt
    );
  }
  toDOM(view: EditorView) {
    const image = document.createElement("img");
    image.className = "note-image";
    image.alt = this.alt || "Image unavailable";
    image.draggable = false;
    image.onload = () => view.requestMeasure();
    imageUrl(this.path, this.src)
      .then((url) => {
        image.src = url;
      })
      .catch(() => {
        image.title = "Image unavailable: " + this.src;
      });
    return image;
  }
  ignoreEvent() {
    return false;
  }
}

async function readImage(file: File) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = data;
  try {
    await image.decode();
  } catch {
    throw new Error("Cannot decode image: " + file.name);
  }
  return data.slice(data.indexOf(",") + 1);
}

async function insert(
  path: string,
  files: File[],
  view?: EditorView,
  at?: number,
) {
  const { root, docs } = get();
  const original = docs[path];
  if (!original || !files.length) return;
  const doc = view?.state.doc;
  const from = at ?? view?.state.selection.main.from ?? original.text.length;
  const to = at ?? view?.state.selection.main.to ?? from;
  const links: string[] = [];
  for (const file of files) {
    const data = await readImage(file);
    const asset = await api<string>("addImage", { data, root });
    links.push(imageMarkdown(path, asset, file.name));
  }
  // A delayed file read must never replace edits made during the import.
  if (
    get().root !== root ||
    get().docs[path]?.text !== original.text ||
    (view && !view.dom.isConnected) ||
    view?.state.doc !== doc
  ) {
    throw new Error(
      "The note changed during import. Images saved in assets; insert them again.",
    );
  }
  const before = doc ? doc.sliceString(0, from) : original.text;
  const after = doc ? doc.sliceString(to) : "";
  const insert =
    (before && !before.endsWith("\n") ? "\n\n" : "") +
    links.join("\n\n") +
    (after && !after.startsWith("\n") ? "\n\n" : "\n");
  if (view) {
    view.dispatch({
      changes: { from, to, insert: Text.of(insert.split("\n")) },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
      userEvent: "input.paste",
    });
    view.focus();
  } else {
    edit(
      path,
      original.text +
        insert.replaceAll("\n", original.text.includes("\r\n") ? "\r\n" : "\n"),
    );
  }
}

export function pickImages(path: string, view?: EditorView) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = true;
  input.onchange = () =>
    insert(path, Array.from(input.files ?? []), view).catch(fail);
  input.click();
}

function imageFiles(transfer: DataTransfer | null) {
  return Array.from(transfer?.files ?? []).filter(
    (file) =>
      file.type.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name),
  );
}
export const imageEvents = EditorView.domEventHandlers({
  paste(event, view) {
    const files = imageFiles(event.clipboardData);
    if (!files.length) return false;
    event.preventDefault();
    insert(view.state.facet(notePath), files, view).catch(fail);
    return true;
  },
  dragover(event) {
    if (!event.dataTransfer?.types.includes("Files")) return false;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    return true;
  },
  drop(event, view) {
    if (!event.dataTransfer?.types.includes("Files")) return false;
    event.preventDefault();
    const files = imageFiles(event.dataTransfer);
    if (!files.length) {
      fail("Drop an image file to attach it to this note.");
      return true;
    }
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    insert(view.state.facet(notePath), files, view, at).catch(fail);
    return true;
  },
});
