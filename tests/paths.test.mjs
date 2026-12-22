import test from "node:test";
import assert from "node:assert/strict";
import {
  resolve,
  relative,
  inside,
  datePath,
  imageMarkdown,
} from "../src/paths.ts";
test("relative links, URL escapes and duplicate names", () => {
  const files = ["A/Foo.md", "B/Foo.md", "C/Deep Work.md"];
  assert.equal(resolve("A/a.md", "Foo", files), files[0]);
  assert.equal(resolve("a.md", "Foo", files), undefined);
  assert.equal(resolve("B/a.md", "../C/Deep%20Work.md#start", files), files[2]);
  assert.equal(relative("a.md", "../secret"), "");
  assert(!inside("ABC/a.md", "A"));
});
test("daily names use local time", () =>
  assert.equal(datePath(new Date(2025, 1, 3)), "Journal/2025-02-03.md"));

test("image links point to vault assets from root and nested notes", () => {
  const asset = "assets/ab1234.png";
  assert.equal(
    imageMarkdown("A.md", asset, "photo.png"),
    "![photo](assets/ab1234.png)",
  );
  const nested = imageMarkdown("A/B/note.md", asset, "plot[1].png");
  assert.equal(nested, "![plot 1](../../assets/ab1234.png)");
  assert.equal(
    relative("A/B/note.md", nested.split("](")[1].slice(0, -1)),
    asset,
  );
});
