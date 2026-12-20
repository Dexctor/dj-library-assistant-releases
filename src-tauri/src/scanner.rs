use crate::{db, models::*};
use lofty::{
    file::{AudioFile, TaggedFileExt},
    prelude::{Accessor, ItemKey},
    probe::Probe,
};
use std::{
    collections::HashSet,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use walkdir::WalkDir;

pub fn supported(path: &Path) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .is_some_and(|x| ["mp3", "wav", "flac", "m4a"].contains(&x.to_ascii_lowercase().as_str()))
}
pub fn stamp(path: &Path) -> AppResult<(u64, String)> {
    let m = std::fs::metadata(path).map_err(|e| e.to_string())?;
    let t = m
        .modified()
        .map_err(|e| e.to_string())?
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?;
    Ok((m.len(), format!("{}:{}", t.as_secs(), t.subsec_nanos())))
}
pub fn read_track(path: &Path) -> AppResult<Track> {
    let (size, modified) = stamp(path)?;
    let mut t = Track {
        path: path.to_string_lossy().into(),
        size,
        modified,
        format: path
            .extension()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_uppercase(),
        ..Default::default()
    };
    match Probe::open(path)
        .and_then(|p| Ok(p.guess_file_type()?))
        .and_then(|p| p.read())
    {
        Ok(file) => {
            let props = file.properties();
            t.duration = props.duration().as_secs_f64();
            t.bitrate = props
                .audio_bitrate()
                .or(props.overall_bitrate())
                .unwrap_or(0);
            t.sample_rate = props.sample_rate().unwrap_or(0);
            if let Some(tag) = file.primary_tag().or_else(|| file.first_tag()) {
                t.artist = tag.artist().map(|x| x.into_owned()).unwrap_or_default();
                t.title = tag.title().map(|x| x.into_owned()).unwrap_or_default();
                t.album = tag.album().map(|x| x.into_owned()).unwrap_or_default();
                t.genre = tag.genre().map(|x| x.into_owned()).unwrap_or_default();
                t.isrc = tag.get_string(ItemKey::Isrc).unwrap_or_default().into();
            }
            if t.duration <= 0.0 {
                t.error = Some("Durée audio nulle ou données audio illisibles.".into());
            }
        }
        Err(e) => t.error = Some(format!("Fichier illisible : {e}")),
    };
    Ok(t)
}
pub fn scan(
    db_path: &Path,
    roots: &[String],
    cancel: &AtomicBool,
    progress: &Arc<Mutex<ScanProgress>>,
) -> AppResult<()> {
    let conn = db::open(db_path)?;
    conn.execute("INSERT INTO scan_operations(status) VALUES('running')", [])
        .map_err(|e| e.to_string())?;
    let op = conn.last_insert_rowid();
    let mut paths = Vec::new();
    let mut seen = HashSet::new();
    for root in roots {
        let root = db::canonical(Path::new(root))?;
        for item in WalkDir::new(root).follow_links(false) {
            if cancel.load(Ordering::Relaxed) {
                break;
            }
            match item {
                Ok(e) if e.file_type().is_file() && supported(e.path()) => {
                    let p = e.path().to_path_buf();
                    if seen.insert(p.clone()) {
                        paths.push(p);
                    }
                }
                Err(e) => {
                    progress.lock().unwrap().errors += 1;
                    db::log(&conn, "scan", &e.to_string())?;
                }
                _ => {}
            }
        }
    }
    {
        let mut p = progress.lock().unwrap();
        p.total = paths.len();
        p.phase = "Lecture des métadonnées".into();
    }
    for path in paths {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let outcome = (|| -> AppResult<bool> {
            let (size, modified) = stamp(&path)?;
            let cached: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM files WHERE path=?1 AND size=?2 AND modified=?3)",
                    rusqlite::params![path.to_string_lossy(), size as i64, modified],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            if cached {
                return Ok(true);
            }
            let t = read_track(&path)?;
            if t.error.is_some() {
                progress.lock().unwrap().errors += 1;
            }
            db::upsert(&conn, &t)?;
            Ok(false)
        })();
        let mut p = progress.lock().unwrap();
        p.processed += 1;
        p.current = path.to_string_lossy().into();
        match outcome {
            Ok(true) => p.cached += 1,
            Err(e) => {
                p.errors += 1;
                drop(p);
                db::log(&conn, "scan", &format!("{} : {e}", path.display()))?;
            }
            _ => {}
        }
    }
    let p = progress.lock().unwrap();
    let cancelled = cancel.load(Ordering::Relaxed);
    let status = if cancelled { "cancelled" } else { "complete" };
    conn.execute("UPDATE scan_operations SET status=?1,finished_at=CURRENT_TIMESTAMP,processed=?2,errors=?3 WHERE id=?4",rusqlite::params![status,p.processed as i64,p.errors as i64,op]).map_err(|e|e.to_string())?;
    db::log(
        &conn,
        "scan",
        &format!(
            "{} fichiers traités, {} en cache, {} erreurs{}",
            p.processed,
            p.cached,
            p.errors,
            if cancelled { " — annulé" } else { "" }
        ),
    )?;
    Ok(())
}
#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    pub fn wav(path: &Path) {
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: 44100,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut w = hound::WavWriter::create(path, spec).unwrap();
        for _ in 0..44100 {
            w.write_sample(0i16).unwrap();
        }
        w.finalize().unwrap();
    }
    #[test]
    fn synthetic_wav_without_tags_and_corrupt_file() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("Été #1.wav");
        wav(&p);
        let t = read_track(&p).unwrap();
        assert!(t.error.is_none());
        assert!((t.duration - 1.0).abs() < 0.02);
        assert!(t.artist.is_empty());
        std::fs::write(&p, b"not audio").unwrap();
        assert!(read_track(&p).unwrap().error.is_some());
    }
    #[test]
    fn scan_cache_modification_empty_and_cancel() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("Musique");
        std::fs::create_dir(&root).unwrap();
        let dbp = d.path().join("library.sqlite");
        let c = db::open(&dbp).unwrap();
        db::migrate(&c).unwrap();
        let p = Arc::new(Mutex::new(ScanProgress::default()));
        let cancel = AtomicBool::new(false);
        scan(&dbp, &[root.to_string_lossy().into()], &cancel, &p).unwrap();
        assert_eq!(p.lock().unwrap().processed, 0);
        let audio = root.join("Été.wav");
        wav(&audio);
        scan(&dbp, &[root.to_string_lossy().into()], &cancel, &p).unwrap();
        assert_eq!(db::tracks(&c).unwrap().len(), 1);
        *p.lock().unwrap() = ScanProgress::default();
        scan(&dbp, &[root.to_string_lossy().into()], &cancel, &p).unwrap();
        assert_eq!(p.lock().unwrap().cached, 1);
        std::fs::write(&audio, b"bad").unwrap();
        *p.lock().unwrap() = ScanProgress::default();
        scan(&dbp, &[root.to_string_lossy().into()], &cancel, &p).unwrap();
        assert!(db::tracks(&c).unwrap()[0].error.is_some());
        cancel.store(true, Ordering::Relaxed);
        *p.lock().unwrap() = ScanProgress::default();
        scan(&dbp, &[root.to_string_lossy().into()], &cancel, &p).unwrap();
        assert_eq!(p.lock().unwrap().processed, 0);
    }
}
