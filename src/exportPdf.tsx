import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Read } from "./Editor";
import { imageUrl } from "./images";
import { resolve } from "./paths";
import { api, get } from "./store";
import "./print.css";

export async function exportPdf(path: string) {
  const { root, files, docs } = get();
  const text = docs[path].text;
  const targets = new Set<string>();
  for (const m of text.matchAll(/!\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g)) {
    const target = resolve(
      path,
      m[1],
      files.map((f) => f.path),
    );
    if (target) targets.add(target);
  }
  const embeds: Record<string, string> = {};
  await Promise.all(
    [...targets].map(async (target) => {
      embeds[target] =
        docs[target]?.text ??
        (await api<{ text: string }>("read", { path: target, root })).text;
    }),
  );
  // A separate snapshot avoids changing the user's mode, scroll or selection.
  const page = document.createElement("article");
  page.className = "reading print-note";
  page.inert = true;
  document.body.appendChild(page);
  const snapshot = createRoot(page);
  const originalTitle = document.title;
  try {
    flushSync(() =>
      snapshot.render(<Read path={path} text={text} printEmbeds={embeds} />),
    );
    if (!page.hasChildNodes())
      throw new Error("This note has no printable content.");
    await Promise.all(
      Array.from(
        page.querySelectorAll<HTMLImageElement>("img[data-source]"),
        async (image) => {
          const src = image.dataset.source ?? "";
          if (!src || src.includes(":") || src.startsWith("//")) {
            image.replaceWith(
              document.createTextNode(image.alt || "Remote image"),
            );
            return;
          }
          try {
            image.src = await imageUrl(image.dataset.note!, src);
            await image.decode();
          } catch {
            throw new Error(
              "Could not export image: " +
                src +
                ". Check its link and try again.",
            );
          }
        },
      ),
    );
    // Materialize layout first so locally bundled fonts are included.
    page.getBoundingClientRect();
    await document.fonts.ready;
    if (get().root !== root) throw new Error("Vault changed before export.");
    document.title = path.split("/").pop()!.replace(/\.md$/i, "");
    if (navigator.platform.startsWith("Win"))
      return await api<boolean>("exportPdf", { path, root });
    // The macOS and Linux system print panels offer PDF as a destination.
    window.print();
    return false;
  } finally {
    document.title = originalTitle;
    snapshot.unmount();
    page.remove();
  }
}
