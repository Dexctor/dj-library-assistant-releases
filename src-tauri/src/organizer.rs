use crate::export::{DjExportAdapter, GenericM3u};
use crate::{db, models::*, scanner};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopyItem {
    pub track_id: i64,
    pub source: String,
    pub relative: String,
    pub size: u64,
    pub modified: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopyPlan {
    pub token: String,
    pub destination: String,
    pub label: String,
    pub items: Vec<CopyItem>,
    pub bytes: u64,
    pub warnings: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopyResult {
    pub folder: String,
    pub copied: usize,
    pub skipped_duplicates: usize,
    pub playlist: String,
}
pub fn safe_component(s: &str) -> String {
    let mut s: String = s
        .chars()
        .map(|c| {
            if c.is_control() || "<>:\"/\\|?*".contains(c) {
                '_'
            } else {
                c
            }
        })
        .take(90)
        .collect();
    s = s.trim().trim_end_matches(['.', ' ']).to_owned();
    if s.is_empty() {
        s = "Sans titre".into();
    }
    let stem = s.split('.').next().unwrap_or("").to_ascii_uppercase();
    if [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9", "COM¹",
        "COM²", "COM³", "LPT¹", "LPT²", "LPT³",
    ]
    .contains(&stem.as_str())
    {
        s.insert(0, '_');
    }
    s
}
pub fn unique_token() -> String {
    format!(
        "{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    )
}
pub fn preview(
    destination: &Path,
    label: &str,
    mode: &str,
    tracks: &[Track],
) -> AppResult<CopyPlan> {
    let dest = db::canonical(destination)?;
    if !dest.is_dir() {
        return Err("La destination doit être un dossier existant.".into());
    }
    if tracks.is_empty() {
        return Err("Aucun morceau validé à organiser.".into());
    }
    if !["playlist", "artist", "genre"].contains(&mode) {
        return Err("Mode d’organisation invalide.".into());
    }
    let token = unique_token();
    let target = dest.join(format!("{} — {}", safe_component(label), token));
    let mut names = HashSet::new();
    let mut items = vec![];
    let mut warnings = vec![];
    let mut bytes = 0;
    for (i, t) in tracks.iter().enumerate() {
        if let Some(e) = &t.error {
            return Err(format!("{} : {e}", t.path));
        }
        let p = db::canonical(Path::new(&t.path))?;
        let (size, modified) = scanner::stamp(&p)?;
        if size != t.size || modified != t.modified {
            return Err(format!(
                "{} a changé : relancez un scan avant de l’organiser.",
                t.path
            ));
        }
        let group = match mode {
            "artist" => {
                if t.artist.is_empty() {
                    "Artiste inconnu"
                } else {
                    &t.artist
                }
            }
            "genre" => {
                if t.genre.is_empty() {
                    "Genre inconnu"
                } else {
                    &t.genre
                }
            }
            _ => label,
        };
        let title = if t.title.is_empty() {
            p.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        } else {
            t.title.clone()
        };
        let name = safe_component(&format!(
            "{} - {}",
            if t.artist.is_empty() {
                "Artiste inconnu"
            } else {
                &t.artist
            },
            title
        ));
        let ext = p
            .extension()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_lowercase();
        let mut relative = format!("{}/{}.{ext}", safe_component(group), name);
        if !names.insert(relative.to_lowercase()) {
            relative = format!(
                "{}/{} ({:04}-{}).{ext}",
                safe_component(group),
                name,
                i + 1,
                t.id
            );
            names.insert(relative.to_lowercase());
            warnings.push(format!("Collision résolue : {relative}"));
        }
        bytes += size;
        items.push(CopyItem {
            track_id: t.id,
            source: p.to_string_lossy().into(),
            relative,
            size,
            modified,
        });
    }
    Ok(CopyPlan {
        token,
        destination: target.to_string_lossy().into(),
        label: label.into(),
        items,
        bytes,
        warnings,
    })
}
pub fn hash_file(path: &Path) -> AppResult<String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut h = blake3::Hasher::new();
    let mut buf = [0u8; 128 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().to_hex().to_string())
}
fn checked_dir(parent: &Path, relative: &Path) -> AppResult<PathBuf> {
    let mut current = parent.to_path_buf();
    for c in relative.components() {
        if let std::path::Component::Normal(name) = c {
            current.push(name);
            if current.exists() {
                let m = fs::symlink_metadata(&current).map_err(|e| e.to_string())?;
                if m.file_type().is_symlink() || !m.is_dir() || is_reparse(&m) {
                    return Err("Dossier de sortie substitué par un lien ou un fichier.".into());
                }
            } else {
                fs::create_dir(&current).map_err(|e| e.to_string())?;
            }
        } else {
            return Err("Chemin relatif invalide.".into());
        }
    }
    let canonical = db::canonical(&current)?;
    if !canonical.starts_with(parent) {
        return Err("Destination hors du dossier autorisé.".into());
    }
    Ok(canonical)
}
pub fn is_reparse(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        m.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        m.file_type().is_symlink()
    }
}
pub fn execute(db: &rusqlite::Connection, plan: &CopyPlan) -> AppResult<CopyResult> {
    let target = Path::new(&plan.destination);
    fs::create_dir(target).map_err(|e| {
        format!("Impossible de créer un nouveau dossier (aucun écrasement autorisé) : {e}")
    })?;
    let root = db::canonical(target)?;
    let result = (|| -> AppResult<CopyResult> {
        let mut hashes = std::collections::HashMap::<String, String>::new();
        let mut ordered_paths = Vec::new();
        let mut copied = 0;
        let mut skipped = 0;
        for item in &plan.items {
            let source = Path::new(&item.source);
            let (size, modified) = scanner::stamp(source)?;
            if size != item.size || modified != item.modified {
                return Err(format!("Le fichier source a changé : {}", item.source));
            }
            let relative = Path::new(&item.relative);
            let parent = checked_dir(&root, relative.parent().unwrap_or(Path::new("")))?;
            let output = parent.join(relative.file_name().ok_or("Nom de sortie absent")?);
            let expected = hash_file(source)?;
            db.execute(
                "UPDATE files SET hash=?1 WHERE id=?2",
                rusqlite::params![expected, item.track_id],
            )
            .map_err(|e| e.to_string())?;
            if let Some(existing) = hashes.get(&expected) {
                ordered_paths.push(existing.clone());
                skipped += 1;
                continue;
            }
            let mut input = File::open(source).map_err(|e| e.to_string())?;
            let mut out = OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&output)
                .map_err(|e| e.to_string())?;
            std::io::copy(&mut input, &mut out).map_err(|e| e.to_string())?;
            out.sync_all().map_err(|e| e.to_string())?;
            drop(out);
            if hash_file(&output)? != expected
                || scanner::stamp(source)? != (item.size, item.modified.clone())
            {
                return Err(format!(
                    "Vérification d’intégrité échouée : {}",
                    item.source
                ));
            }
            hashes.insert(expected, item.relative.clone());
            ordered_paths.push(item.relative.clone());
            copied += 1;
            db::log(
                db,
                "copie",
                &format!("{} → {} — BLAKE3 vérifié", item.source, output.display()),
            )?;
        }
        let adapter = GenericM3u;
        let playlist = root.join(adapter.playlist_filename());
        let m3u = adapter.render_playlist(&ordered_paths)?;
        let mut f = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&playlist)
            .map_err(|e| e.to_string())?;
        f.write_all(&m3u).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
        db::log(
            db,
            "export",
            &format!(
                "{} fichiers copiés, {skipped} doublons évités : {}",
                copied,
                root.display()
            ),
        )?;
        Ok(CopyResult {
            folder: root.to_string_lossy().into(),
            copied,
            skipped_duplicates: skipped,
            playlist: playlist.to_string_lossy().into(),
        })
    })();
    if let Err(e) = &result {
        let marker = root.join("EXPORT_INCOMPLET.txt");
        if let Ok(mut f) = OpenOptions::new().create_new(true).write(true).open(marker) {
            let _ = f.write_all(e.as_bytes());
        }
        let _ = db::log(
            db,
            "erreur",
            &format!("Export incomplet {} : {e}", root.display()),
        );
    }
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn safe_windows_names() {
        for name in ["CON", "con.txt", "a:b", "../Été", "A\nB", "NUL."] {
            let s = safe_component(name);
            assert!(!s.contains(':'));
            assert!(!s.contains('/'));
            assert!(!s.contains('\n'));
            assert_ne!(s, "CON");
            assert_ne!(s, "NUL");
        }
    }
    #[test]
    fn copies_verify_hashes_resolve_collisions_and_never_overwrite() {
        let d = tempfile::tempdir().unwrap();
        let source = d.path().join("source");
        let dest = d.path().join("output");
        fs::create_dir(&source).unwrap();
        fs::create_dir(&dest).unwrap();
        let a = source.join("a.wav");
        let b = source.join("b.wav");
        fs::write(&a, b"aaa").unwrap();
        fs::write(&b, b"bbb").unwrap();
        let c = rusqlite::Connection::open_in_memory().unwrap();
        db::migrate(&c).unwrap();
        let mut tracks = vec![];
        for (i, p) in [&a, &b].into_iter().enumerate() {
            let (size, modified) = scanner::stamp(p).unwrap();
            let t = Track {
                id: i as i64 + 1,
                path: p.to_string_lossy().into(),
                size,
                modified,
                artist: "DJ".into(),
                title: "Même titre".into(),
                format: "WAV".into(),
                ..Default::default()
            };
            db::upsert(&c, &t).unwrap();
            tracks.push(t);
        }
        let plan = preview(&dest, "Été", "playlist", &tracks).unwrap();
        assert_eq!(plan.warnings.len(), 1);
        let r = execute(&c, &plan).unwrap();
        assert_eq!(r.copied, 2);
        assert_eq!(fs::read(&a).unwrap(), b"aaa");
        assert_eq!(fs::read(&b).unwrap(), b"bbb");
        assert!(execute(&c, &plan).is_err());
        let lines = fs::read_to_string(r.playlist).unwrap();
        assert_eq!(lines.lines().count(), 3);
    }
    #[test]
    fn changed_sources_are_rejected() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.wav");
        fs::write(&p, b"one").unwrap();
        let (size, modified) = scanner::stamp(&p).unwrap();
        let t = Track {
            path: p.to_string_lossy().into(),
            size,
            modified,
            ..Default::default()
        };
        let plan = preview(d.path(), "Export", "artist", &[t]).unwrap();
        fs::write(&p, b"changed").unwrap();
        let c = rusqlite::Connection::open_in_memory().unwrap();
        db::migrate(&c).unwrap();
        assert!(execute(&c, &plan).is_err());
        assert_eq!(fs::read(&p).unwrap(), b"changed");
    }
    #[test]
    fn hash_named_playlist_and_duplicate_files_roundtrip() {
        let d = tempfile::tempdir().unwrap();
        let a = d.path().join("a.wav");
        let b = d.path().join("b.wav");
        fs::write(&a, b"same bytes").unwrap();
        fs::write(&b, b"same bytes").unwrap();
        let c = rusqlite::Connection::open_in_memory().unwrap();
        db::migrate(&c).unwrap();
        let mut tracks = vec![];
        for (i, p) in [&a, &b].into_iter().enumerate() {
            let (size, modified) = scanner::stamp(p).unwrap();
            let t = Track {
                id: i as i64 + 1,
                path: p.to_string_lossy().into(),
                size,
                modified,
                artist: "Studio".into(),
                title: format!("Titre {i}"),
                format: "WAV".into(),
                ..Default::default()
            };
            db::upsert(&c, &t).unwrap();
            tracks.push(t);
        }
        let plan = preview(d.path(), "#Mon set", "playlist", &tracks).unwrap();
        let result = execute(&c, &plan).unwrap();
        assert_eq!(result.copied, 1);
        assert_eq!(result.skipped_duplicates, 1);
        let wanted = crate::playlist::parse_m3u(Path::new(&result.playlist)).unwrap();
        assert_eq!(wanted.len(), 2);
        assert_eq!(wanted[0].path, wanted[1].path);
        assert!(db::tracks(&c).unwrap().iter().all(|t| t.hash.is_some()));
    }
}
