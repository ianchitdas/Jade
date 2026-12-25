# Architecture

## Vault boundary

[The Tauri dispatcher](src-tauri/src/main.rs) serializes vault commands on blocking workers. Native pickers choose directories and imports. The backend checks the active root on subsequent requests. [Vault operations](src-tauri/src/vault.rs) reject traversal, hidden paths, alternate data streams and linked entries. Saves sync a sibling temporary file, compare the current BLAKE3 revision, then persist it. New files use no-clobber persistence. This is not an OS lock against concurrent third-party writers.

## Persistence and recovery

The platform app config stores the last folder. Each vault stores serialized tab order, active documents, recent notes, bookmarks, expansion, layout and preferences in .jade/workspace.sqlite. .jade/trash keeps recoverable entries. [The Zustand store](src/store.ts) journals dirty text per vault/path to local WebView storage, coalesces changes, serializes same-document saves and intercepts native close. On restart a recovered draft must be resolved, never automatically written. Native filesystem notifications trigger a debounced comparison of disk revisions. Clean buffers reload; dirty or removed buffers go to review.

## Search and graph

[Catalog](src-tauri/src/catalog.rs) walks non-hidden Markdown, caches timestamps and sizes, indexes changed content with Tantivy and computes tags and references. Links resolve relative to the source, from the root or by unique basename. The in-memory index can always be discarded; a vault switch drops it. Search returns ranked snippets, combined with filenames, tags and actions in [Knowledge](src/Knowledge.tsx). The visible subgraph goes to [a worker](src/layout.worker.ts) running ForceAtlas2. [Sigma](src/Graph.tsx) handles rendering, camera and interaction.

## Rendering

[CodeMirror](src/Editor.tsx) uses line and inline decorations for live preview without editing the underlying Markdown. Raw source is available separately. Reading uses react-markdown with GFM, math and code plugins. Raw HTML is not enabled and images are read via a restricted native command. All fonts are bundled.

## Phase 3: optional AI

[Assistant](src/Assistant.tsx) keeps prompts, credentials and results out of workspace preferences and draft storage. It displays plain text, never executes model output, and only applies a reviewed edit through CodeMirror if the original buffer still matches. Hosted requests require a separate preview and send action.

[Native AI](src-tauri/src/ai.rs) exposes only model listing, retrieval and generation through the existing dispatcher. Model traffic runs on blocking workers without holding the vault mutex. Ollama uses loopback, with installed model checks. Hosted generation uses fixed HTTPS destinations, no redirects or proxy, and provider-specific authentication. No general HTTP bridge or WebView CSP expansion is needed.

Retrieval snapshots catalog paths and reads validated Markdown from disk. Each passage includes its relative path for matching. The vault SQLite database caches normalized embeddings by model digest and passage hash; stale rows are pruned on hybrid retrieval. Treat vectors as sensitive derived data. Rust combines exact cosine similarity with query term coverage and keeps the strongest passage per note, up to five notes. Neither the cache nor model output is authoritative.
