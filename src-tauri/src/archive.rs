use crate::{db, models::*, organizer, scanner};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Limits {
    pub max_files: usize,
    pub max_total: u64,
    pub max_file: u64,
    pub max_ratio: u64,
}
impl Default for Limits {
    fn default() -> Self {
        Self {
            max_files: 10_000,
            max_total: 8 * 1024 * 1024 * 1024,
            max_file: 1024 * 1024 * 1024,
            max_ratio: 200,
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchiveItem {
    pub name: String,
    pub size: u64,
    pub audio: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchivePreview {
    pub token: String,
    pub source: String,
    pub size: u64,
    pub modified: String,
    pub items: Vec<ArchiveItem>,
    pub bytes: u64,
    pub audio_count: usize,
    pub limits: Limits,
}
pub fn validate_name(name: &str) -> AppResult<PathBuf> {
    if name.len() > 220
        || name.starts_with(['/', '\\'])
        || name.contains('\\')
        || name.contains(':')
        || name.chars().any(|c| c.is_control())
    {
        return Err(format!("Chemin ZIP dangereux : {name}"));
    }
    let trimmed = name.trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Nom ZIP vide.".into());
    }
    let mut path = PathBuf::new();
    for part in trimmed.split('/') {
        if part.is_empty()
            || part == "."
            || part == ".."
            || part.ends_with(['.', ' '])
            || organizer::safe_component(part) != part
        {
            return Err(format!("Nom Windows non sûr dans l’archive : {name}"));
        }
        path.push(part);
    }
    Ok(path)
}
pub fn preview(path: &Path, limits: Limits) -> AppResult<ArchivePreview> {
    if limits.max_files == 0
        || limits.max_files > 100_000
        || limits.max_file == 0
        || limits.max_total == 0
        || limits.max_ratio == 0
        || limits.max_ratio > 1000
    {
        return Err("Limites ZIP invalides.".into());
    }
    let source = db::canonical(path)?;
    let (size, modified) = scanner::stamp(&source)?;
    let file = File::open(&source).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    if zip.len() > limits.max_files {
        return Err("Archive refusée : trop d’entrées.".into());
    }
    let mut bytes = 0u64;
    let mut items = vec![];
    let mut names = HashSet::new();
    let mut audio_count = 0;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(|e| e.to_string())?;
        let relative = validate_name(&entry.name().map_err(|e| e.to_string())?)?;
        if !names.insert(relative.to_string_lossy().to_lowercase()) {
            return Err("Archive refusée : noms en collision sous Windows.".into());
        }
        if let Some(mode) = entry.unix_mode() {
            let kind = mode & 0o170000;
            if kind != 0 && kind != 0o100000 && kind != 0o040000 {
                return Err("Les liens et fichiers spéciaux ZIP sont refusés.".into());
            }
        }
        if entry.is_symlink() {
            return Err("Les liens symboliques ZIP sont refusés.".into());
        }
        if entry.is_dir() {
            continue;
        }
        bytes = bytes
            .checked_add(entry.size())
            .ok_or("Taille ZIP excessive")?;
        if entry.size() > limits.max_file
            || bytes > limits.max_total
            || entry.size()
                > entry
                    .compressed_size()
                    .max(1)
                    .saturating_mul(limits.max_ratio)
        {
            return Err("Archive refusée : limites de taille ou de compression dépassées.".into());
        }
        let audio = scanner::supported(&relative);
        if audio {
            audio_count += 1;
        }
        items.push(ArchiveItem {
            name: entry.name().map_err(|e| e.to_string())?.into_owned(),
            size: entry.size(),
            audio,
        });
    }
    Ok(ArchivePreview {
        token: organizer::unique_token(),
        source: source.to_string_lossy().into(),
        size,
        modified,
        items,
        bytes,
        audio_count,
        limits,
    })
}
pub fn extract(plan: &ArchivePreview, destination: &Path) -> AppResult<String> {
    let stamp = scanner::stamp(Path::new(&plan.source))?;
    if stamp != (plan.size, plan.modified.clone()) {
        return Err("L’archive a changé depuis l’aperçu.".into());
    }
    // Revalidate on execution; no trust in a frontend-supplied list of entries.
    let checked = preview(Path::new(&plan.source), plan.limits.clone())?;
    if checked.audio_count == 0 {
        return Err("Aucun fichier audio compatible dans cette archive.".into());
    }
    let parent = db::canonical(destination)?;
    let target = parent.join(format!("Import ZIP — {}", plan.token));
    fs::create_dir(&target).map_err(|e| e.to_string())?;
    let root = db::canonical(&target)?;
    let result = (|| -> AppResult<()> {
        let file = File::open(&plan.source).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
        let mut total = 0u64;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
            let relative = validate_name(&entry.name().map_err(|e| e.to_string())?)?;
            if entry.is_dir() || !scanner::supported(&relative) {
                continue;
            }
            let mut dir = root.clone();
            for component in relative.parent().unwrap_or(Path::new("")).components() {
                if let std::path::Component::Normal(name) = component {
                    dir.push(name);
                    if !dir.exists() {
                        fs::create_dir(&dir).map_err(|e| e.to_string())?;
                    }
                    let meta = fs::symlink_metadata(&dir).map_err(|e| e.to_string())?;
                    if organizer::is_reparse(&meta) || !meta.is_dir() {
                        return Err("Lien dangereux dans le dossier d’extraction.".into());
                    }
                } else {
                    return Err("Chemin ZIP invalide.".into());
                }
            }
            let dir = db::canonical(&dir)?;
            if !dir.starts_with(&root) {
                return Err("Extraction hors du dossier autorisé.".into());
            }
            let output = dir.join(relative.file_name().ok_or("Nom ZIP absent")?);
            let mut f = OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(output)
                .map_err(|e| e.to_string())?;
            let declared = entry.size();
            let mut count = 0u64;
            let mut buffer = [0u8; 64 * 1024];
            loop {
                let n = entry.read(&mut buffer).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                count += n as u64;
                total += n as u64;
                if count > declared || count > plan.limits.max_file || total > plan.limits.max_total
                {
                    return Err("Décompression arrêtée : limite réelle dépassée.".into());
                }
                f.write_all(&buffer[..n]).map_err(|e| e.to_string())?;
            }
            if count != declared {
                return Err("Taille extraite incohérente.".into());
            }
            f.sync_all().map_err(|e| e.to_string())?;
        }
        Ok(())
    })();
    if let Err(e) = result {
        if let Ok(mut f) = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(root.join("IMPORT_INCOMPLET.txt"))
        {
            let _ = f.write_all(e.as_bytes());
        }
        return Err(format!(
            "Extraction incomplète dans {} : {e}",
            root.display()
        ));
    }
    Ok(root.to_string_lossy().into())
}
#[cfg(test)]
mod tests {
    use super::*;
    fn make(path: &Path, name: &str, bytes: &[u8]) {
        let mut z = zip::ZipWriter::new(File::create(path).unwrap());
        z.start_file(name, zip::write::SimpleFileOptions::default())
            .unwrap();
        z.write_all(bytes).unwrap();
        z.finish().unwrap();
    }
    #[test]
    fn rejects_windows_traversals_ads_and_reserved_names() {
        for name in [
            "../evil.wav",
            "/a.wav",
            "C:/a.wav",
            "a:b.wav",
            "a/../b.wav",
            "a\\b.wav",
            "CON.wav",
            "a./b.wav",
            "a /b.wav",
            "a//b.wav",
        ] {
            assert!(validate_name(name).is_err(), "{name}");
        }
        assert!(validate_name("Été/son #1.wav").is_ok());
    }
    #[test]
    fn safe_archive_extracts_only_audio() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.zip");
        make(&p, "sous-dossier/Été.wav", b"synthetic");
        let v = preview(&p, Limits::default()).unwrap();
        assert_eq!(v.audio_count, 1);
        let root = extract(&v, d.path()).unwrap();
        assert_eq!(
            fs::read(Path::new(&root).join("sous-dossier/Été.wav")).unwrap(),
            b"synthetic"
        );
        assert!(extract(&v, d.path()).is_err());
    }
    #[test]
    fn rejects_malicious_and_oversized_archives() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.zip");
        make(&p, "../evil.wav", b"x");
        assert!(preview(&p, Limits::default()).is_err());
        make(&p, "a.wav", b"12345");
        assert!(
            preview(
                &p,
                Limits {
                    max_file: 4,
                    ..Default::default()
                }
            )
            .is_err()
        );
        fs::write(&p, b"bad zip").unwrap();
        assert!(preview(&p, Limits::default()).is_err());
    }
    #[test]
    fn compression_ratio_limit_blocks_bombs() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.zip");
        make(&p, "a.wav", &vec![0; 1_000_000]);
        assert!(
            preview(
                &p,
                Limits {
                    max_ratio: 2,
                    ..Default::default()
                }
            )
            .is_err()
        );
    }
}
