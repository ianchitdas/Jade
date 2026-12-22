export const name = (path: string) =>
  path.split("/").pop()!.replace(/\.md$/i, "");
export const parent = (path: string) =>
  path.slice(0, path.lastIndexOf("/") + 1);
export const inside = (p: string, dir: string) =>
  p === dir || p.startsWith(dir + "/");

export function imageMarkdown(note: string, asset: string, filename: string) {
  const depth = parent(note).split("/").filter(Boolean).length;
  const alt = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[[\]\\\r\n]/g, " ")
    .trim();
  return "![" + (alt || "Image") + "](" + "../".repeat(depth) + asset + ")";
}
export function relative(from: string, link: string) {
  let decoded = link.split("#")[0];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return "";
  }
  const parts = decoded.startsWith("/")
    ? []
    : parent(from).split("/").filter(Boolean);
  for (const part of decoded.split("/")) {
    if (part === "..") {
      if (!parts.pop()) return "";
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}
export function resolve(from: string, target: string, paths: string[]) {
  const local = relative(from, target);
  if (!local) return;
  const norm = (s: string) => s.replace(/\.md$/i, "").toLowerCase();
  const exact =
    paths.find((p) => norm(p) === norm(local)) ??
    paths.find((p) => norm(p) === norm(target));
  if (exact) return exact;
  const matches = paths.filter((p) => norm(name(p)) === norm(target));
  if (matches.length === 1) return matches[0];
}
export function datePath(d = new Date()) {
  return (
    "Journal/" +
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-") +
    ".md"
  );
}
