# Jade roadmap

## Phase 3 — Local AI preview

The [Ask Jade sidebar](README.md#ask-jade) supports local Ollama chat and embeddings, a per-vault SQLite vector cache, keyword and hybrid retrieval, answers with source links, reviewed writing suggestions and related notes. Optional hosted generation supports Claude, OpenAI, Groq and OpenRouter using in-memory keys and a prompt preview.

### Verification — 2026-12-22

- `pnpm build` passed with a large-chunk warning. `pnpm lint` passed. `pnpm test` passed all 3 tests.
- Stable Rust: `cargo test --manifest-path src-tauri/Cargo.toml` passed 6 tests. The benchmark and 2 live model tests are ignored by default.
- Separately exercised both live tests on temporary vaults: local phi4-mini answered a grounded question, and all-minilm on a temporary Ollama server retrieved a semantic match across repeated searches and a Markdown edit. Run individually with the model prerequisites in [ai.rs](src-tauri/src/ai.rs) and the test filter followed by `-- --ignored`.
- Browser smoke checks with simulated desktop calls: related results, applying a writing suggestion, rejecting a stale edit, previewing a hosted prompt before sending, and checking that the dummy key was absent from local storage.

### README verification — 2026-12-25

- Simplified the setup and optional AI instructions. `pnpm build` passed with a large chunk warning. `pnpm lint` and all 3 tests in `pnpm test` passed.
- On stable Rust, `cargo test --manifest-path src-tauri/Cargo.toml` passed 6 tests. The benchmark and 2 live model tests were skipped. Desktop launch and model setup were not retested.

### Remaining gaps

- Verify real hosted accounts, provider-specific model compatibility and packaged desktop behavior. No billable provider requests were made. Keys and model choices do not persist across restarts.
- Benchmark large vaults. Retrieval currently rereads Markdown and scans vectors on demand. First-run embedding may be slow; progress by file, cancellation and background indexing are not implemented.
- Evaluate answer quality and citation accuracy. Retrieval returns up to five distinct notes, one passage each. Related uses the first 1,000 characters; Write accepts up to 12,000 UTF-16 code units. Models may truncate inputs or return inaccurate answers.
- Phase 4 agent and MCP access remains outside this preview.
