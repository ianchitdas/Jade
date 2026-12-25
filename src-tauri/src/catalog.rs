use crate::{vault::*, Result};
use regex::Regex;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
    sync::LazyLock,
    time::SystemTime,
};
use tantivy::{
    collector::TopDocs,
    doc,
    query::QueryParser,
    schema::{Field, Schema, Value as FieldValue, STORED, STRING, TEXT},
    Index, IndexReader, IndexWriter, TantivyDocument, Term,
};

struct Entry {
    stamp: (SystemTime, u64),
    base: String,
    refs: Vec<(String, String)>,
    tags: Vec<String>,
    preview: String,
}
static LINK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[\[([^\]|#]+)[^\]]*\]\]|\[[^\]]*\]\(([^)]+)\)").unwrap());
static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:^|\s)#([\pL\pN_/-]+)").unwrap());
static INLINE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\x60][^\x60]*[\x60]").unwrap());
fn parse(text: &str, stamp: (SystemTime, u64)) -> Entry {
    let mut tags = vec![];
    let mut refs = vec![];
    let mut fence = None;
    let mut preview = String::new();
    let mut yaml = false;
    let mut tag_list = false;
    for (i, line) in text.lines().enumerate() {
        let l = line.trim();
        if l == "---" && (i == 0 || yaml) {
            yaml = !yaml;
            continue;
        }
        if yaml {
            if let Some(rest) = l.strip_prefix("tags:") {
                tag_list = true;
                tags.extend(
                    rest.trim_matches([' ', '[', ']'])
                        .split(',')
                        .map(|s| s.trim_matches([' ', '#', '\'', '"']).to_lowercase())
                        .filter(|t| !t.is_empty()),
                )
            } else if tag_list && l.starts_with("- ") {
                tags.push(l[2..].trim_matches([' ', '#', '\'', '"']).to_lowercase())
            } else {
                tag_list = false
            }
            continue;
        }
        if l.starts_with("~~~") || l.starts_with("\x60\x60\x60") {
            if fence == Some(&l[..3]) {
                fence = None
            } else if fence.is_none() {
                fence = Some(&l[..3])
            }
            continue;
        }
        if fence.is_some() {
            continue;
        }
        if preview.is_empty() && !l.is_empty() && !l.starts_with('#') {
            preview = l.chars().take(160).collect()
        }
        let clean = INLINE.replace_all(l, "");
        for c in LINK.captures_iter(&clean) {
            let target = c
                .get(1)
                .or(c.get(2))
                .unwrap()
                .as_str()
                .split('#')
                .next()
                .unwrap()
                .trim_matches(['<', '>', ' ']);
            if !target.is_empty() && !target.contains(':') {
                refs.push((
                    percent_encoding::percent_decode_str(target)
                        .decode_utf8_lossy()
                        .into_owned(),
                    l.chars().take(165).collect(),
                ))
            }
        }
        tags.extend(TAG.captures_iter(&clean).map(|c| c[1].to_lowercase()));
    }
    tags.sort();
    tags.dedup();
    Entry {
        stamp,
        base: hash(text.as_bytes()),
        refs,
        tags,
        preview,
    }
}
fn key(t: &str) -> String {
    let mut s = t.to_lowercase();
    if s.ends_with(".md") {
        s.truncate(s.len() - 3)
    }
    s
}
fn resolve<'a>(
    path: &str,
    link: &str,
    paths: &HashMap<String, &'a str>,
    names: &HashMap<String, Option<&'a str>>,
) -> Option<&'a str> {
    let mut parts: Vec<_> = path.split('/').collect();
    parts.pop();
    if link.starts_with('/') {
        parts.clear()
    }
    for seg in link.split('/') {
        match seg {
            "." | "" => {}
            ".." => {
                parts.pop()?;
            }
            s => parts.push(s),
        }
    }
    paths
        .get(&key(&parts.join("/")))
        .or_else(|| paths.get(&key(link)))
        .copied()
        .or_else(|| names.get(&key(link)).copied().flatten())
}
pub struct Catalog {
    entries: HashMap<String, Entry>,
    index: Index,
    writer: IndexWriter,
    reader: IndexReader,
    path: Field,
    body: Field,
}
impl Catalog {
    pub fn paths(&self) -> Vec<String> {
        self.entries.keys().cloned().collect()
    }

    pub fn new() -> Result<Self> {
        let mut b = Schema::builder();
        let path = b.add_text_field("path", STRING | STORED);
        let body = b.add_text_field("body", TEXT | STORED);
        let index = Index::create_in_ram(b.build());
        let reader = index.reader()?;
        let writer = index.writer_with_num_threads(1, 20_000_000)?;
        Ok(Self {
            entries: HashMap::new(),
            index,
            writer,
            reader,
            path,
            body,
        })
    }
    pub fn scan(&mut self, root: &Path) -> Result<Value> {
        let mut skipped = vec![];
        let mut seen = HashSet::new();
        let mut dirs = vec![];
        let mut changed = false;
        for e in walkdir::WalkDir::new(root)
            .min_depth(1)
            .into_iter()
            .filter_entry(|e| {
                e.file_name().to_str().is_some_and(valid)
                    && fs::symlink_metadata(e.path()).is_ok_and(|m| !linked(&m))
            })
        {
            let e = e?;
            let path = e
                .path()
                .strip_prefix(root)?
                .to_string_lossy()
                .replace('\\', "/");
            if e.file_type().is_dir() {
                dirs.push(path);
                continue;
            }
            if !e.file_type().is_file() || !markdown(&path) {
                continue;
            }
            seen.insert(path.clone());
            let meta = e.metadata()?;
            let stamp = (meta.modified()?, meta.len());
            if self.entries.get(&path).is_some_and(|x| x.stamp == stamp) {
                continue;
            }
            let Ok(text) = fs::read_to_string(e.path()) else {
                seen.remove(&path);
                skipped.push(path);
                continue;
            };
            self.writer
                .delete_term(Term::from_field_text(self.path, &path));
            self.writer
                .add_document(doc!(self.path=>path.as_str(),self.body=>text.as_str()))?;
            self.entries.insert(path, parse(&text, stamp));
            changed = true;
        }
        self.entries.retain(|p, _| {
            if seen.contains(p) {
                return true;
            }
            self.writer.delete_term(Term::from_field_text(self.path, p));
            changed = true;
            false
        });
        if changed {
            self.writer.commit()?;
            self.reader.reload()?
        }
        let mut paths = HashMap::new();
        let mut names = HashMap::new();
        for p in self.entries.keys() {
            paths.insert(key(p), p.as_str());
            names
                .entry(key(p.rsplit('/').next().unwrap()))
                .and_modify(|x| *x = None)
                .or_insert(Some(p.as_str()));
        }
        let mut files = vec![];
        for (p, e) in &self.entries {
            let mut links = vec![];
            let mut snippets = HashMap::new();
            for (target, line) in &e.refs {
                if let Some(dest) = resolve(p, target, &paths, &names) {
                    if dest != p && snippets.insert(dest, line).is_none() {
                        links.push(dest)
                    }
                }
            }
            files.push(json!({"path":p,"base":e.base,"tags":e.tags,"links":links,"preview":e.preview,"snippets":snippets}));
        }
        Ok(json!({"files":files,"dirs":dirs,"skipped":skipped}))
    }
    pub fn search(&self, query: &str) -> Result<Value> {
        let mut parser = QueryParser::for_index(&self.index, vec![self.body]);
        parser.set_conjunction_by_default();
        let (q, _) = parser.parse_query_lenient(query);
        let searcher = self.reader.searcher();
        let mut hits = vec![];
        let term = query
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim_matches('"')
            .to_lowercase();
        for (_, addr) in searcher.search(&q, &TopDocs::with_limit(60))? {
            let d: TantivyDocument = searcher.doc(addr)?;
            let field = |f| d.get_first(f).and_then(|x| x.as_str()).unwrap_or("");
            let body = field(self.body);
            let line = body
                .lines()
                .find(|l| l.to_lowercase().contains(&term))
                .unwrap_or(body);
            let start = line
                .to_lowercase()
                .find(&term)
                .unwrap_or(0)
                .saturating_sub(55)
                .min(line.len());
            let preview: String = line[line.floor_char_boundary(start)..]
                .chars()
                .take(155)
                .collect();
            hits.push(json!({"path":field(self.path),"preview":preview}))
        }
        Ok(json!(hits))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn links_tags_and_updates() -> Result<()> {
        let d = tempfile::tempdir()?;
        let root = d.path();
        fs::create_dir(root.join("P"))?;
        fs::write(root.join("P/A.md"),"---\ntags: [Rust, Search]\n---\n[[Deep Work|book]] #agents\n[other](../B.md)\n~~~\n#ignored [[C]]\n~~~")?;
        fs::write(root.join("Deep Work.md"), "retrieval benchmark")?;
        fs::write(root.join("B.md"), "other")?;
        let mut c = Catalog::new()?;
        let list = c.scan(root)?;
        let a = list["files"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["path"] == "P/A.md")
            .unwrap();
        assert_eq!(a["links"], json!(["Deep Work.md", "B.md"]));
        assert_eq!(a["tags"], json!(["agents", "rust", "search"]));
        assert_eq!(c.search("retrieval")?[0]["path"], "Deep Work.md");
        fs::write(root.join("Deep Work.md"), "revised")?;
        c.scan(root)?;
        assert_eq!(c.search("retrieval")?, json!([]));
        fs::remove_file(root.join("Deep Work.md"))?;
        c.scan(root)?;
        assert_eq!(c.search("revised")?, json!([]));
        Ok(())
    }
    #[test]
    fn invalid_utf8_does_not_hide_valid_notes() -> Result<()> {
        let d = tempfile::tempdir()?;
        fs::write(d.path().join("broken.md"), [0xff, 0xfe])?;
        fs::write(d.path().join("good.md"), "valid")?;
        let listing = Catalog::new()?.scan(d.path())?;
        assert_eq!(listing["skipped"], json!(["broken.md"]));
        assert_eq!(listing["files"][0]["path"], "good.md");
        Ok(())
    }
    #[test]
    #[ignore]
    fn benchmark() -> Result<()> {
        let mut c = Catalog::new()?;
        for i in 0..10000 {
            c.writer.add_document(doc!(c.path=>format!("Research/{i}.md"),c.body=>format!("Memory retrieval experiment {i}")))?;
        }
        c.writer.commit()?;
        c.reader.reload()?;
        let mut times = vec![];
        for _ in 0..100 {
            let now = std::time::Instant::now();
            assert_eq!(c.search("memory retrieval")?.as_array().unwrap().len(), 60);
            times.push(now.elapsed())
        }
        times.sort();
        println!(
            "100 warm in-memory searches: median {:?}, p95 {:?}",
            times[49], times[94]
        );
        Ok(())
    }
}
