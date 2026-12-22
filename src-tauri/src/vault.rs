use crate::Result;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

pub fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.is_symlink()
}
pub fn valid(part: &str) -> bool {
    !part.is_empty()
        && !part.starts_with('.')
        && !part.ends_with([' ', '.'])
        && !part.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|'])
        && !part.chars().any(char::is_control)
}
pub fn child(root: &Path, rel: &str) -> Result<PathBuf> {
    let mut p = root.to_owned();
    if linked(&fs::symlink_metadata(root)?) {
        return Err("Vault moved".into());
    }
    for part in rel.split('/') {
        if !valid(part) {
            return Err("Invalid or hidden path".into());
        }
        p.push(part);
        match fs::symlink_metadata(&p) {
            Ok(m) if linked(&m) => return Err("Linked paths are not supported".into()),
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(p)
}
pub fn markdown(path: &str) -> bool {
    path.to_ascii_lowercase().ends_with(".md")
}
pub fn note(root: &Path, rel: &str) -> Result<PathBuf> {
    if !markdown(rel) {
        return Err("Expected a Markdown note".into());
    }
    child(root, rel)
}
pub fn hash(data: &[u8]) -> String {
    blake3::hash(data).to_hex().to_string()
}

/// Derive the file type and name from the bytes, never a clipboard filename.
pub fn store_image(root: &Path, bytes: &[u8]) -> Result<String> {
    let ext = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        "jpg"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "gif"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "webp"
    } else if matches!(bytes.get(4..12), Some(b"ftypavif" | b"ftypavis")) {
        "avif"
    } else {
        return Err("Unsupported image. Choose PNG, JPEG, GIF, WebP or AVIF.".into());
    };
    let folder = child(root, "assets")?;
    if !folder.try_exists()? {
        fs::create_dir(&folder)?;
    }
    let rel = format!("assets/{}.{}", &hash(bytes)[..24], ext);
    let file = child(root, &rel)?;
    if !file.try_exists()? {
        write_file(&file, bytes, None)?;
    } else if fs::read(file)? != bytes {
        return Err("Image name collision: the existing asset was not overwritten".into());
    }
    Ok(rel)
}
pub fn write_file(path: &Path, data: &[u8], base: Option<&str>) -> Result<()> {
    let mut tmp = NamedTempFile::new_in(path.parent().ok_or("Missing parent")?)?;
    tmp.write_all(data)?;
    tmp.as_file().sync_all()?;
    if let Some(base) = base {
        if hash(&fs::read(path)?) != base {
            return Err("Changed on disk".into());
        }
        tmp.as_file()
            .set_permissions(fs::metadata(path)?.permissions())?;
        tmp.persist(path)?;
    } else {
        tmp.persist_noclobber(path)?;
    }
    Ok(())
}
pub fn move_entry(root: &Path, from: &str, to: &str) -> Result<()> {
    let a = child(root, from)?;
    let b = child(root, to)?;
    if !a.is_dir() && !(markdown(from) && markdown(to)) {
        return Err("Only Markdown files can be moved".into());
    }
    if b.try_exists()? {
        return Err("Name already in use".into());
    }
    fs::rename(a, b)?;
    Ok(())
}
pub fn trash(root: &Path, rel: &str) -> Result<String> {
    let path = child(root, rel)?;
    if !path.is_dir() && !markdown(rel) {
        return Err("Not a note".into());
    }
    let private = root.join(".jade");
    if fs::symlink_metadata(&private).is_ok_and(|m| linked(&m)) {
        return Err("Unsafe metadata directory".into());
    }
    let dir = private.join("trash");
    if dir.try_exists()? && linked(&fs::symlink_metadata(&dir)?) {
        return Err("Unsafe trash".into());
    }
    fs::create_dir_all(&dir)?;
    let dest = tempfile::Builder::new()
        .prefix("deleted-")
        .tempdir_in(dir)?
        .keep();
    fs::write(dest.join(".original"), rel)?;
    fs::rename(&path, dest.join(path.file_name().ok_or("Invalid name")?))?;
    Ok(dest.file_name().unwrap().to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn images_are_lazy_deduplicated_and_never_clobbered() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let root = dir.path();
        assert!(store_image(root, b"not an image").is_err());
        assert!(!root.join("assets").exists());
        let bytes = include_bytes!("../icons/32x32.png");
        let rel = store_image(root, bytes)?;
        assert!(rel.starts_with("assets/") && rel.ends_with(".png"));
        assert_eq!(fs::read(root.join(&rel))?, bytes);
        assert_eq!(store_image(root, bytes)?, rel);
        assert_ne!(
            store_image(root, include_bytes!("../icons/64x64.png"))?,
            rel
        );
        fs::write(root.join(&rel), b"changed externally")?;
        assert!(store_image(root, bytes).is_err());
        assert_eq!(fs::read(root.join(rel))?, b"changed externally");
        Ok(())
    }
    #[test]
    fn boundaries_and_conflicts() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        for s in [
            "../a.md",
            "/a.md",
            "C:/a.md",
            ".jade/a.md",
            "a\\b.md",
            "a.md:x.md",
            "b.txt",
        ] {
            assert!(note(root, s).is_err())
        }
        let p = note(root, "one.md").unwrap();
        write_file(&p, b"abc", None).unwrap();
        assert!(write_file(&p, b"new", None).is_err());
        assert!(write_file(&p, b"new", Some("stale")).is_err());
        assert_eq!(fs::read(&p).unwrap(), b"abc");
        write_file(&p, b"new", Some(&hash(b"abc"))).unwrap();
        move_entry(root, "one.md", "two.md").unwrap();
        let id = trash(root, "two.md").unwrap();
        assert_eq!(
            fs::read(root.join(".jade/trash").join(id).join("two.md")).unwrap(),
            b"new"
        );
    }
}
