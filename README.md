<div align="center">

<img src="icon.png" alt="Jade application icon" width="112" />

# Jade

**A second brain for you and your AI agents.**

*A local-first Markdown desktop workspace. Editing stays offline. Phase 3 adds optional AI via Ollama or your own provider key.*

[![Tauri](https://img.shields.io/badge/Tauri-2.13-24C8D8?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Zustand](https://img.shields.io/badge/Zustand-5.1-443E38?style=flat-square)](https://zustand-demo.pmnd.rs/)
[![CodeMirror](https://img.shields.io/badge/CodeMirror-6-D30707?style=flat-square)](https://codemirror.net/)
[![Tantivy](https://img.shields.io/badge/Tantivy-0.25-FF6F00?style=flat-square)](https://github.com/quickwit-oss/tantivy)
[![SQLite](https://img.shields.io/badge/SQLite-rusqlite_0.37-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Sigma.js](https://img.shields.io/badge/Sigma.js-3.0-E11D48?style=flat-square)](https://www.sigmajs.org/)
[![Biome](https://img.shields.io/badge/Biome-2.6-60A5FA?style=flat-square&logo=biome&logoColor=white)](https://biomejs.dev/)
[![pnpm](https://img.shields.io/badge/pnpm-10-F69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-91F5C1?style=flat-square)](LICENSE)

</div>

---

<p align="center">
  <img src="screenshot.jpg" alt="Jade workspace screenshot" width="880" />
</p>

## Overview

Jade is a fast, local-first Markdown knowledge base built on **Tauri 2**, **Rust**, **React**, and **CodeMirror 6**. Plain UTF-8 Markdown files on disk—not a proprietary database or search index—are always the source of truth.

You can open any existing folder of Markdown files (including an Obsidian vault), create a new vault, or launch directly into the bundled [`sample-vault`](sample-vault) to explore notes, links, tags, search, and the knowledge graph.

> [!NOTE]
> **Phase 3 preview:** AI is opt-in. Jade does not download models or grant agents access to your files. See [ROADMAP.md](ROADMAP.md) for verification and limitations.

## Ask Jade

Start [Ollama](https://ollama.com/) locally on port 11434. For the default setup, pull a chat model and a separate embedding model:

```sh
ollama pull phi4-mini
ollama pull all-minilm
```

Open the right sidebar and choose **Ask Jade**. Click the model name to list installed models or change settings.

- **Ask** searches saved Markdown and answers with numbered sources. Open a source to check a claim. Citations are generated, not verified.
- **Write** uses the selection in Live or Source mode, or the whole active note when nothing is selected. Review the proposed Markdown before replacing text. Normal undo and autosave apply.
- **Related** finds other notes using the beginning of the active note. No chat model or API key is needed.

Hybrid search embeds the vault locally on first use and reuses vectors on subsequent searches. Turn off **Hybrid search** for keyword-only retrieval without an embedding model.

For hosted generation select **Claude**, **OpenAI**, **Groq**, or **OpenRouter** and enter an API key and supported model ID. API billing can be separate from a chat subscription. Jade previews the outgoing prompt (including note paths and excerpts for Ask, or the passage for Write) before you explicitly send it. The key stays in memory until you change providers, switch vaults or close Jade. No hosted embeddings or automatic cloud fallback.

---

## Tech Stack

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Desktop Runtime** | [Tauri](https://v2.tauri.app/) & `tauri-plugin-dialog` | `2.13` / `2` | Native desktop window, custom title bar controls, IPC commands, and native file/folder dialogs |
| **Backend Language** | [Rust](https://www.rust-lang.org/) | Edition `2021` | Blocking vault operations, filesystem boundary checks, indexing, and PDF printing |
| **Frontend UI** | [React](https://react.dev/) & [TypeScript](https://www.typescriptlang.org/) | `19.3.1` / `7.1.2` | Strict TypeScript UI components, workspace tabs, split panes, and modals |
| **State Management** | [Zustand](https://zustand-demo.pmnd.rs/) | `5.1.0` | Workspace preferences, open tabs, autosave debouncing, conflict tracking, and draft backup |
| **Styling & Motion** | [Tailwind CSS](https://tailwindcss.com/), [Motion](https://motion.dev/), [Lucide React](https://lucide.dev/) | `4.3.5` / `15.0.3` / `1.94.0` | Light/dark design tokens, compact UI controls, subtle transitions, and vector icons |
| **Bundled Typography** | Inter, Source Serif 4, JetBrains Mono (`@fontsource-variable/*`) | `5.3.x` | Offline-bundled UI sans, editorial headings, and monospace code fonts |
| **Editor Engine** | [CodeMirror 6](https://codemirror.net/) (`@codemirror/*`, `@lezer/markdown`) | `6.x` / `1.8.3` | Live Preview decorations, raw Source mode, `/` slash commands, `[[` link completion, find/replace |
| **Reading & Math** | `react-markdown`, `remark-gfm`, `remark-frontmatter`, `remark-math`, `rehype-katex`, [KaTeX](https://katex.org/), `rehype-highlight` | `10.1.0` / `0.19.1` | GFM tables/tasks, YAML frontmatter handling, LaTeX math equations, syntax highlighting, safe rendering |
| **Full-Text Search** | [Tantivy](https://github.com/quickwit-oss/tantivy) | `0.25` | In-memory full-text note indexing with ranked search snippets |
| **Graph Visualization** | [Sigma.js](https://www.sigmajs.org/), [Graphology](https://graphology.github.io/), `graphology-layout-forceatlas2` | `3.0.2` / `0.26.0` / `0.10.1` | Interactive WebGL node/edge graph with ForceAtlas2 layout computed in a dedicated Web Worker |
| **Persistence & Integrity** | [SQLite](https://www.sqlite.org/) (`rusqlite`), [BLAKE3](https://github.com/BLAKE3-team/BLAKE3), `notify`, `walkdir`, `tempfile` | `0.37` / `1` / `8` / `2` / `3` | Per-vault workspace state, revision-checked atomic writes, image deduplication, and filesystem watching |
| **Windows PDF Export** | `webview2-com` & `windows-core` | `0.39` / `0.62` | Native WebView2 `PrintToPdf` export with atomic persistence via `tempfile` |
| **Build & Quality** | [Vite](https://vite.dev/), [Biome](https://biomejs.dev/), [pnpm](https://pnpm.io/) | `8.4.5` / `2.6.11` / `10` | Fast bundling, strict `tsc --noEmit` checking, linting, and Node test runner |

---

## Features

### Vaults, Workspace & Organization
- **Authoritative Markdown Vaults:** Open any folder of UTF-8 `.md` files (including Obsidian vaults) or create a new vault. Jade stores internal metadata in `.jade/` and keeps your notes untouched.
- **Persistent Workspace State:** Restores your last opened vault from platform app config and persists per-vault tab order, active note, recents, favorites/stars, expanded folders, sidebar widths, theme (dark `#171717` / light), split view, and font size in `.jade/workspace.sqlite`.
- **File & Folder Operations:** Create notes or folders, import external `.md` files, rename with `F2`, drag-and-drop entries to reorganize folders, and open today's daily journal note (`Journal/YYYY-MM-DD.md` in local time).
- **Recoverable Trash:** Deleting a note or folder moves the entire entry (including non-Markdown files) into `.jade/trash` alongside its `.original` path metadata so you can **Undo** immediately or restore manually.

### Writing & Reading Modes
- **Live, Source & Reading Views:** Switch per workspace between **Live** (CodeMirror 6 line and inline Markdown decorations), **Source** (raw Markdown), and **Reading** (rendered `react-markdown` with GFM tables, interactive task checkboxes, KaTeX equations, code highlighting, local images, and one-level `[[note]]` embeds).
- **Split Workspace & Zen Mode:** Edit two notes side-by-side in split view, adjust editor width/font size, or press `F11` (`Escape` to exit) for distraction-free Zen mode.
- **Slash Commands & Link Autocomplete:**
  - Type `[[` to autocomplete note links (using relative paths automatically when names are ambiguous).
  - Type `/` for quick block insertions: `/Heading`, `/Subheading`, `/Task`, `/Quote`, `/Code`, `/Table`, `/Link`, and `/Date`.
- **Find & Replace:** Built-in CodeMirror search and replacement inside the active note.

### Images & PDF Export
- **Image Insertion & Deduplication:** Insert PNG, JPEG, GIF, WebP, or AVIF images via the toolbar image button, **Insert image** in the document menu, clipboard paste, or drag-and-drop (Live/Source inserts at the cursor; Reading appends to the note).
- **Content-Addressed Vault Assets:** On first insertion, Jade creates `assets/` in the vault root, validates image magic bytes, and writes `assets/<blake3-prefix>.<ext>` without duplicating identical files. Notes reference images with standard relative Markdown (e.g., `![diagram](../assets/....png)`).
- **PDF Export:** Choose **… → Export as PDF** or trigger **Export as PDF** from the command palette (`Ctrl+K` / `⌘+K`). Exports the current buffer (including unsaved edits) with bundled fonts and local images, omitting workspace chrome:
  - **Windows:** Uses native WebView2 `PrintToPdf` with a native save dialog and atomic temp-file replacement.
  - **macOS & Linux:** Opens the system print panel where you can choose the OS PDF destination.

### Knowledge Graph & Discovery
- **Full-Text Search & Quick Switcher:** Tantivy indexes note contents in memory at launch and updates incrementally on vault changes, returning ranked snippets combined with fuzzy filename matching and actions in the command palette.
- **Connections & Document Outline:** Inspect incoming **Backlinks** with surrounding context, **Outgoing** links, **Tags** (from YAML frontmatter `tags:` and inline `#tags`), **Outline** headings, and **Shared-tag** note suggestions in the right panel.
- **Interactive Knowledge Graph:** Open the local or global graph (`Ctrl+G` / `⌘+G`) powered by Sigma.js and a ForceAtlas2 Web Worker. Filter by tags, note path, hop distance from the active note, or orphan status, and pan, zoom, or drag nodes.

### Reliability & Security Boundaries
- **Revision-Checked Autosave & Draft Recovery:** Edits debounce to disk after `500 ms` using a sibling temporary file and BLAKE3 revision comparison (`no-clobber` on creation). Dirty drafts are also journaled per vault/path in WebView `localStorage` so restarts or external edits prompt an explicit conflict review rather than silently overwriting data. Closing the app waits for pending saves.
- **Strict Vault Containment:** Backend commands verify the active vault root and reject path traversal, hidden files/directories (`.` prefix), Windows alternate data streams / invalid filename characters, and symlinks/junctions.
- **Offline Rendering Safety:** Raw HTML in Markdown is not enabled, and remote images are never fetched during preview or PDF export.

---

## Keyboard Shortcuts

All letter shortcuts are customizable in **Settings → Keyboard shortcuts** (`Ctrl` on Windows/Linux, `⌘` on macOS):

| Action | Default Shortcut |
| :--- | :--- |
| **Command Palette / Search** | `Ctrl+K` / `⌘+K` |
| **Quick Switcher** | `Ctrl+P` / `⌘+P` |
| **Open Note** | `Ctrl+O` / `⌘+O` |
| **Global Content Search** | `Ctrl+Shift+F` / `⌘+Shift+F` |
| **Graph View** | `Ctrl+G` / `⌘+G` |
| **New Note** | `Ctrl+N` / `⌘+N` |
| **Save Now** | `Ctrl+S` / `⌘+S` |
| **Close Tab** | `Ctrl+W` / `⌘+W` |
| **Next Tab** | `Ctrl+Tab` / `⌘+Tab` |
| **Find in Note** | `Ctrl+F` / `⌘+F` |
| **Rename Entry** (Explorer) | `F2` |
| **Zen Mode** | `F11` (`Escape` to exit) |
| **Settings** | `Ctrl+,` / `⌘+,` |

---

## Getting Started

### Prerequisites
- **Rust:** Stable toolchain
- **Node.js:** `22.18+`
- **pnpm:** `10.x`
- **Tauri 2 OS Dependencies:** Follow the [Tauri 2 prerequisites guide](https://v2.tauri.app/start/prerequisites/). On Windows, install MSVC C++ Build Tools, a Windows SDK, and Microsoft Edge WebView2.

### Run in Development

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

### Try the Sample Vault

Use **one** of these options to launch with the bundled [`sample-vault`](sample-vault) (edits real files in `sample-vault` without overwriting your last-opened vault preference):

```sh
# Option 1: Single command via Tauri CLI
pnpm tauri dev -- -- --sample
```

```sh
# Option 2: Two terminals from the repository root
# Terminal 1
pnpm dev

# Terminal 2
cargo run --manifest-path src-tauri/Cargo.toml -- --sample
```

> [!IMPORTANT]
> Running `pnpm dev` alone only serves the Vite frontend (`http://localhost:1420`). Jade requires the Tauri Rust backend to open and index vaults.

### Build Standalone Executable

```sh
pnpm tauri build --no-bundle
```

On Windows, this outputs `src-tauri/target/release/jade.exe` (requires WebView2 at runtime, no Vite dev server needed; release binaries are currently unsigned).

---

## Project Structure

```text
jade/
├── icon.png                 # Application icon
├── layout.png               # UI design reference
├── screenshot.jpg           # Workspace preview screenshot
├── index.html               # Frontend entry HTML
├── package.json             # Frontend dependencies & scripts
├── vite.config.ts           # Vite + React + Tailwind v4 config
├── biome.json               # Biome linter configuration
├── ARCHITECTURE.md          # Vault boundary, persistence, search & rendering architecture
├── DESIGN.md                # Visual tokens, typography & layout principles
├── ROADMAP.md               # Phase 3 verification & known gaps
├── src/
│   ├── main.tsx             # App shell, title bar, sidebars, tabs, modals & shortcuts
│   ├── store.ts             # Zustand store, autosave queue, draft backup & IPC helpers
│   ├── Editor.tsx           # CodeMirror 6 Live/Source editor & react-markdown Reading view
│   ├── Knowledge.tsx        # Command palette, global search, backlinks, tags & outline
│   ├── Graph.tsx            # Sigma.js graph canvas & filtering controls
│   ├── layout.worker.ts     # Off-thread ForceAtlas2 graph layout Web Worker
│   ├── images.ts            # Image picker, clipboard/drop ingestion & vault image loading
│   ├── exportPdf.tsx        # Cross-platform PDF export / print orchestration
│   ├── paths.ts             # Vault-relative path utilities
│   ├── style.css            # Theme tokens, editor & layout styles
│   └── print.css            # Print / PDF stylesheet
├── src-tauri/
│   ├── Cargo.toml           # Rust dependencies (Tauri 2, Tantivy, rusqlite, BLAKE3, etc.)
│   ├── tauri.conf.json      # Tauri window, CSP, capabilities & bundle config
│   ├── icons/               # Platform app icons (.ico, .icns, PNGs)
│   └── src/
│       ├── main.rs          # Tauri command dispatcher, vault lifecycle & notify watcher
│       ├── vault.rs         # Path validation, symlink checks, atomic writes & image storage
│       ├── catalog.rs       # Directory scanner, link/tag parser & Tantivy search index
│       └── pdf.rs           # Windows WebView2 PrintToPdf implementation
├── sample-vault/            # Bundled demo vault (Archive, Journal, Projects, Research, etc.)
└── tests/
    └── paths.test.mjs       # Path normalization & validation unit tests
```

---

## Verification

Run the full validation suite from the repository root:

```sh
pnpm test
pnpm lint
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

Run the optional Rust Tantivy search benchmark:

```sh
cargo test --manifest-path src-tauri/Cargo.toml benchmark -- --ignored --nocapture
```

---

## Documentation & License

- [ARCHITECTURE.md](ARCHITECTURE.md) — Vault security boundary, SQLite & draft persistence, Tantivy indexing, and rendering pipeline.
- [DESIGN.md](DESIGN.md) — Visual tokens, typography, and layout principles.
- [ROADMAP.md](ROADMAP.md) — Phase 3 scope, verification and current limitations.
- [LICENSE](LICENSE) — Released under the **MIT License**.
