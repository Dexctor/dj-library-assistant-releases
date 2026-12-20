use crate::{db, matching, models::*};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, VecDeque},
    path::Path,
};

const MAX_IMPORT: u64 = 20 * 1024 * 1024;
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CsvMapping {
    pub artist: usize,
    pub title: usize,
    pub duration: Option<usize>,
    pub isrc: Option<usize>,
    pub delimiter: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CsvPreview {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub delimiter: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportResult {
    pub playlist_id: i64,
    pub count: usize,
    pub added: usize,
    pub removed: usize,
}
/// A wishlist owns metadata only. Retained rows keep their IDs and download history.
pub fn save_wishlist(
    db: &mut Connection,
    id: Option<i64>,
    name: &str,
    wanted: &[Wanted],
) -> AppResult<ImportResult> {
    if name.trim().is_empty() || name.len() > 200 || wanted.len() > 10_000 {
        return Err("Donnez un nom (200 caractères maximum) et au plus 10 000 titres.".into());
    }
    if wanted.iter().any(|w| {
        w.artist.trim().is_empty()
            || w.title.trim().is_empty()
            || w.artist.len() > 1000
            || w.title.len() > 1000
            || w.path.is_some()
            || w.duration.is_some_and(|d| !d.is_finite() || d <= 0.0)
    }) {
        return Err(
            "Chaque titre doit avoir un artiste et un titre, sans chemin de fichier.".into(),
        );
    }
    let tx = db.transaction().map_err(|e| e.to_string())?;
    let id = match id {
        Some(id) => {
            let source: String = tx
                .query_row("SELECT source FROM playlists WHERE id=?1", [id], |r| {
                    r.get(0)
                })
                .map_err(|e| e.to_string())?;
            if !source.starts_with("wishlist:") {
                return Err(
                    "Créez une nouvelle playlist pour modifier cette sélection importée.".into(),
                );
            }
            tx.execute(
                "UPDATE playlists SET name=?1 WHERE id=?2",
                params![name.trim(), id],
            )
            .map_err(|e| e.to_string())?;
            id
        }
        None => {
            tx.execute(
                "INSERT INTO playlists(name,source) VALUES(?1,?2)",
                params![
                    name.trim(),
                    format!("wishlist:{}", crate::organizer::unique_token())
                ],
            )
            .map_err(|e| e.to_string())?;
            tx.last_insert_rowid()
        }
    };
    let mut old: HashMap<String, VecDeque<i64>> = HashMap::new();
    {
        let mut stmt = tx
            .prepare("SELECT identity,id FROM entries WHERE playlist_id=?1 ORDER BY position")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (key, id) = row.map_err(|e| e.to_string())?;
            old.entry(key).or_default().push_back(id);
        }
    }
    let mut added = 0;
    tx.execute(
        "UPDATE entries SET position=-position-1 WHERE playlist_id=?1",
        [id],
    )
    .map_err(|e| e.to_string())?;
    for (position, w) in wanted.iter().enumerate() {
        let mut w = w.clone();
        w.artist = w.artist.trim().into();
        w.title = w.title.trim().into();
        let key = identity(&w);
        if let Some(entry) = old.get_mut(&key).and_then(VecDeque::pop_front) {
            tx.execute(
                "UPDATE entries SET position=?1 WHERE id=?2",
                params![position as i64, entry],
            )
            .map_err(|e| e.to_string())?;
        } else {
            tx.execute("INSERT INTO entries(playlist_id,position,identity,artist,title,duration,isrc,path) VALUES(?1,?2,?3,?4,?5,?6,?7,NULL)",params![id,position as i64,key,w.artist,w.title,w.duration,w.isrc]).map_err(|e|e.to_string())?;
            added += 1;
        }
    }
    let mut removed = 0;
    for entry in old.values().flatten() {
        tx.execute("DELETE FROM entries WHERE id=?1", [entry])
            .map_err(|e| e.to_string())?;
        removed += 1;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ImportResult {
        playlist_id: id,
        count: wanted.len(),
        added,
        removed,
    })
}
/// Supprime la liste et ses choix ; les fichiers et la bibliothèque ne sont pas touchés.
pub fn delete(db: &Connection, id: i64) -> AppResult<()> {
    match db.execute("DELETE FROM playlists WHERE id=?1", [id]) {
        Ok(0) => Err("Playlist introuvable.".into()),
        Ok(_) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
fn text(path: &Path) -> AppResult<String> {
    if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > MAX_IMPORT {
        return Err("Playlist trop volumineuse (maximum 20 Mio).".into());
    }
    std::fs::read_to_string(path)
        .map(|s| s.trim_start_matches('\u{feff}').into())
        .map_err(|e| format!("Le fichier doit être encodé en UTF-8 : {e}"))
}
fn delimiter(value: &str) -> AppResult<u8> {
    match value {
        "," => Ok(b','),
        ";" => Ok(b';'),
        "\t" => Ok(b'\t'),
        _ => Err("Séparateur CSV non pris en charge.".into()),
    }
}
pub fn preview_csv(path: &Path) -> AppResult<CsvPreview> {
    let input = text(path)?;
    let first = input.lines().next().unwrap_or("");
    let delim = if first.matches(';').count() > first.matches(',').count() {
        ";"
    } else if first.contains('\t') {
        "\t"
    } else {
        ","
    };
    let mut reader = csv::ReaderBuilder::new()
        .delimiter(delimiter(delim)?)
        .from_reader(input.as_bytes());
    let headers = reader
        .headers()
        .map_err(|e| e.to_string())?
        .iter()
        .map(String::from)
        .collect();
    let rows = reader
        .records()
        .take(5)
        .map(|r| {
            r.map(|r| r.iter().map(String::from).collect())
                .map_err(|e| e.to_string())
        })
        .collect::<AppResult<_>>()?;
    Ok(CsvPreview {
        headers,
        rows,
        delimiter: delim.into(),
    })
}
pub fn parse_duration(value: &str) -> Option<f64> {
    let s = value.trim();
    if s.is_empty() {
        return None;
    }
    let duration = if s.contains(':') {
        let mut total = 0.0;
        for part in s.split(':') {
            let n = part.parse::<f64>().ok()?;
            if !n.is_finite() || n < 0.0 {
                return None;
            }
            total = total * 60.0 + n;
        }
        total
    } else {
        s.replace(',', ".").parse::<f64>().ok()?
    };
    if duration.is_finite() && duration >= 0.0 {
        Some(duration)
    } else {
        None
    }
}
pub fn parse_csv(path: &Path, map: &CsvMapping) -> AppResult<Vec<Wanted>> {
    let input = text(path)?;
    let mut r = csv::ReaderBuilder::new()
        .delimiter(delimiter(&map.delimiter)?)
        .trim(csv::Trim::All)
        .from_reader(input.as_bytes());
    let headers = r.headers().map_err(|e| e.to_string())?.clone();
    let n = headers.len();
    // Exports Spotify (Exportify…) : « Duration (ms) », « duration_ms ».
    let ms_column = map.duration.and_then(|i| headers.get(i)).is_some_and(|h| {
        let h = h.to_lowercase();
        h.contains("(ms)") || h.contains("_ms") || h.ends_with(" ms") || h.contains("milli")
    });
    if [Some(map.artist), Some(map.title), map.duration, map.isrc]
        .into_iter()
        .flatten()
        .any(|i| i >= n)
    {
        return Err("Une colonne sélectionnée n’existe pas.".into());
    }
    let mut result = vec![];
    for row in r.records() {
        let row = row.map_err(|e| e.to_string())?;
        let get = |i| row.get(i).unwrap_or_default().to_owned();
        let title = get(map.title);
        if title.is_empty() {
            return Err(format!("Titre vide à la ligne {}.", result.len() + 2));
        }
        let duration = match map.duration {
            Some(i) => {
                let raw = get(i);
                // Sans « : », une valeur > 3 h ne peut être qu'en millisecondes.
                let parsed = parse_duration(&raw).map(|d| {
                    if ms_column || (!raw.contains(':') && d > 10_800.0) {
                        d / 1000.0
                    } else {
                        d
                    }
                });
                if !raw.is_empty() && parsed.is_none() {
                    return Err(format!(
                        "Durée invalide à la ligne {} : {raw}",
                        result.len() + 2
                    ));
                }
                parsed
            }
            None => None,
        };
        result.push(Wanted {
            artist: get(map.artist),
            title,
            duration,
            isrc: map.isrc.map(get).unwrap_or_default(),
            path: None,
        });
        if result.len() > 100_000 {
            return Err("Maximum 100 000 entrées par playlist.".into());
        }
    }
    Ok(result)
}
pub fn parse_m3u(path: &Path) -> AppResult<Vec<Wanted>> {
    let input = text(path)?;
    let parent = path.parent().unwrap_or(Path::new("."));
    let mut result = vec![];
    let mut info: Option<(Option<f64>, String)> = None;
    for line in input.lines().map(str::trim) {
        if let Some(i) = line.strip_prefix("#EXTINF:") {
            let (d, label) = i.split_once(',').unwrap_or((i, ""));
            info = Some((parse_duration(d), label.into()));
            continue;
        }
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if line.contains("://") {
            return Err(
                "Les M3U réseau ne sont pas acceptés ; utilisez des fichiers locaux.".into(),
            );
        }
        let p = Path::new(line);
        let p = if p.is_absolute() {
            p.to_path_buf()
        } else {
            parent.join(p)
        };
        let p = db::canonical(&p).unwrap_or(p);
        let (duration, label) = info.take().unwrap_or_default();
        let (artist, title) = label
            .split_once(" - ")
            .map(|(a, t)| (a.to_owned(), t.to_owned()))
            .unwrap_or_else(|| crate::matching::from_filename(&p.to_string_lossy()));
        result.push(Wanted {
            artist,
            title,
            duration,
            isrc: String::new(),
            path: Some(p.to_string_lossy().into()),
        });
    }
    Ok(result)
}
fn identity(w: &Wanted) -> String {
    serde_json::to_string(&(
        matching::normalize(&w.artist),
        matching::normalize(&w.title),
        &w.isrc,
        &w.path,
        w.duration,
    ))
    .unwrap()
}
pub fn import(
    db: &mut Connection,
    source: &str,
    name: &str,
    wanted: &[Wanted],
) -> AppResult<ImportResult> {
    if name.trim().is_empty() {
        return Err("Donnez un nom à la playlist.".into());
    }
    let tx = db.transaction().map_err(|e| e.to_string())?;
    tx.execute("INSERT INTO playlists(name,source) VALUES(?1,?2) ON CONFLICT(source) DO UPDATE SET name=excluded.name,imported_at=CURRENT_TIMESTAMP",params![name.trim(),source]).map_err(|e|e.to_string())?;
    let id: i64 = tx
        .query_row("SELECT id FROM playlists WHERE source=?1", [source], |r| {
            r.get(0)
        })
        .map_err(|e| e.to_string())?;
    let mut old: HashMap<String, VecDeque<(Option<i64>, bool)>> = HashMap::new();
    let mut old_count = 0;
    {
        let mut s=tx.prepare("SELECT e.identity,d.track_id,d.entry_id IS NOT NULL FROM entries e LEFT JOIN decisions d ON d.entry_id=e.id WHERE e.playlist_id=?1 ORDER BY e.position").map_err(|e|e.to_string())?;
        let rows = s
            .query_map([id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<i64>>(1)?,
                    r.get::<_, bool>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (key, track, manual) = row.map_err(|e| e.to_string())?;
            old.entry(key).or_default().push_back((track, manual));
            old_count += 1;
        }
    }
    tx.execute("DELETE FROM entries WHERE playlist_id=?1", [id])
        .map_err(|e| e.to_string())?;
    let mut kept = 0;
    for (position, w) in wanted.iter().enumerate() {
        let key = identity(w);
        let decision = old.get_mut(&key).and_then(VecDeque::pop_front);
        if decision.is_some() {
            kept += 1;
        }
        tx.execute("INSERT INTO entries(playlist_id,position,identity,artist,title,duration,isrc,path) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",params![id,position as i64,key,w.artist,w.title,w.duration,w.isrc,w.path]).map_err(|e|e.to_string())?;
        if let Some((track, true)) = decision {
            tx.execute(
                "INSERT INTO decisions(entry_id,track_id) VALUES(?1,?2)",
                params![tx.last_insert_rowid(), track],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    db::log(
        &tx,
        "playlist",
        &format!(
            "{name} : {} titres, {} ajoutés, {} retirés",
            wanted.len(),
            wanted.len() - kept,
            old_count - kept
        ),
    )?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ImportResult {
        playlist_id: id,
        count: wanted.len(),
        added: wanted.len() - kept,
        removed: old_count - kept,
    })
}
pub fn list(db: &Connection) -> AppResult<Vec<Playlist>> {
    let mut s=db.prepare("SELECT p.id,p.name,p.source,COUNT(e.id) FROM playlists p LEFT JOIN entries e ON e.playlist_id=p.id GROUP BY p.id ORDER BY p.name").map_err(|e|e.to_string())?;
    s.query_map([], |r| {
        Ok(Playlist {
            id: r.get(0)?,
            name: r.get(1)?,
            source: r.get(2)?,
            count: r.get(3)?,
        })
    })
    .map_err(|e| e.to_string())?
    .collect::<Result<Vec<_>, _>>()
    .map_err(|e| e.to_string())
}
pub fn entries(db: &Connection, id: i64) -> AppResult<Vec<Entry>> {
    let library: Vec<Track> = db::tracks(db)?
        .into_iter()
        .filter(|t| Path::new(&t.path).is_file())
        .collect();
    let mut s=db.prepare("SELECT e.id,e.position,e.artist,e.title,e.duration,e.isrc,e.path,d.track_id,d.entry_id IS NOT NULL FROM entries e LEFT JOIN decisions d ON d.entry_id=e.id WHERE e.playlist_id=?1 ORDER BY e.position").map_err(|e|e.to_string())?;
    let rows = s
        .query_map([id], |r| {
            Ok(Entry {
                id: r.get(0)?,
                position: r.get(1)?,
                wanted: Wanted {
                    artist: r.get(2)?,
                    title: r.get(3)?,
                    duration: r.get(4)?,
                    isrc: r.get(5)?,
                    path: r.get(6)?,
                },
                track_id: r.get(7)?,
                manual: r.get(8)?,
                status: String::new(),
                reasons: vec![],
                candidates: vec![],
            })
        })
        .map_err(|e| e.to_string())?;
    let mut result = vec![];
    for row in rows {
        let mut e = row.map_err(|e| e.to_string())?;
        e.candidates = library
            .iter()
            .filter_map(|t| matching::compare(&e.wanted, t))
            .collect();
        e.candidates.sort_by(|a, b| {
            b.score
                .total_cmp(&a.score)
                .then(a.track_id.cmp(&b.track_id))
        });
        e.candidates.truncate(8);
        if e.manual {
            e.status = if let Some(t) = e.track_id {
                if library
                    .iter()
                    .any(|x| x.id == t && x.error.is_none() && Path::new(&x.path).is_file())
                {
                    "reliable"
                } else {
                    "review"
                }
            } else {
                "missing"
            }
            .into();
            e.reasons = vec![
                if e.track_id.is_some() {
                    "Choix manuel mémorisé"
                } else {
                    "Signalé manquant manuellement"
                }
                .into(),
            ];
        } else if let Some(c) = e.candidates.first() {
            e.status = c.status.clone();
            e.reasons = c.reasons.clone();
            if e.candidates
                .iter()
                .filter(|x| x.status == "reliable")
                .count()
                > 1
            {
                e.status = "review".into();
                e.reasons
                    .push("Plusieurs fichiers candidats : choisissez la version souhaitée".into());
            }
            if e.status == "reliable" {
                e.track_id = Some(c.track_id);
            }
        } else {
            e.status = "missing".into();
            e.reasons = vec!["Aucun fichier local suffisamment proche".into()];
        }
        result.push(e);
    }
    Ok(result)
}
pub fn decide(db: &Connection, entry: i64, track: Option<i64>) -> AppResult<()> {
    store_decision(db, entry, track)?;
    db::log(
        db,
        "correspondance",
        &format!("Entrée {entry} : choix manuel {track:?}"),
    )
}
/// Enregistre plusieurs décisions d'un coup (« Accepter les meilleurs candidats »).
pub fn decide_many(db: &mut Connection, decisions: &[(i64, Option<i64>)]) -> AppResult<usize> {
    let tx = db.transaction().map_err(|e| e.to_string())?;
    for (entry, track) in decisions {
        store_decision(&tx, *entry, *track)?;
    }
    db::log(
        &tx,
        "correspondance",
        &format!(
            "{} correspondance(s) validée(s) en une fois",
            decisions.len()
        ),
    )?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(decisions.len())
}
fn store_decision(db: &Connection, entry: i64, track: Option<i64>) -> AppResult<()> {
    if let Some(id) = track {
        let path: String = db
            .query_row(
                "SELECT path FROM files WHERE id=?1 AND error IS NULL",
                [id],
                |r| r.get(0),
            )
            .map_err(|_| "Fichier invalide ou absent de la bibliothèque.".to_string())?;
        if !Path::new(&path).is_file() {
            return Err("Le fichier choisi n’existe plus.".into());
        }
    }
    db.execute("INSERT INTO decisions(entry_id,track_id) VALUES(?1,?2) ON CONFLICT(entry_id) DO UPDATE SET track_id=excluded.track_id,confirmed_at=CURRENT_TIMESTAMP",params![entry,track]).map_err(|e|e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wishlist_without_files_preserves_ids_and_decisions_when_reordered() {
        let mut c = Connection::open_in_memory().unwrap();
        db::migrate(&c).unwrap();
        let a = Wanted {
            artist: "Studio".into(),
            title: "Original".into(),
            ..Default::default()
        };
        let b = Wanted {
            title: "Second".into(),
            ..a.clone()
        };
        let r = save_wishlist(&mut c, None, "Mon set", &[a.clone(), b.clone()]).unwrap();
        let first = entries(&c, r.playlist_id).unwrap();
        assert!(
            first
                .iter()
                .all(|e| e.status == "missing" && e.wanted.path.is_none())
        );
        decide(&c, first[0].id, None).unwrap();
        save_wishlist(&mut c, Some(r.playlist_id), "Renommé", &[b, a]).unwrap();
        let reordered = entries(&c, r.playlist_id).unwrap();
        assert_eq!(reordered[1].id, first[0].id);
        assert!(reordered[1].manual);
        assert!(save_wishlist(&mut c, None, "x", &[Wanted::default()]).is_err());
        assert_eq!(list(&c).unwrap().len(), 1);
        save_wishlist(&mut c, Some(r.playlist_id), "Vide", &[]).unwrap();
        assert!(entries(&c, r.playlist_id).unwrap().is_empty());
    }
    #[test]
    fn removed_local_file_is_not_reliably_matched() {
        let c = Connection::open_in_memory().unwrap();
        db::migrate(&c).unwrap();
        db::upsert(
            &c,
            &Track {
                path: "Z:\\file-that-does-not-exist.wav".into(),
                artist: "Studio".into(),
                title: "Titre".into(),
                ..Default::default()
            },
        )
        .unwrap();
        let mut c = c;
        let r = import(
            &mut c,
            "test",
            "Test",
            &[Wanted {
                artist: "Studio".into(),
                title: "Titre".into(),
                ..Default::default()
            }],
        )
        .unwrap();
        assert_ne!(entries(&c, r.playlist_id).unwrap()[0].status, "reliable");
    }
    #[test]
    fn csv_mapping_order_and_duration() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("Été.csv");
        std::fs::write(&p, "Titre;Artiste;Durée\nHalo;Beyoncé;3:00\nÉté;DJ;180\n").unwrap();
        let v = preview_csv(&p).unwrap();
        assert_eq!(v.delimiter, ";");
        let w = parse_csv(
            &p,
            &CsvMapping {
                title: 0,
                artist: 1,
                duration: Some(2),
                isrc: None,
                delimiter: ";".into(),
            },
        )
        .unwrap();
        assert_eq!(w[0].title, "Halo");
        assert_eq!(w[0].duration, Some(180.0));
        assert_eq!(w[1].title, "Été");
    }
    #[test]
    fn spotify_milliseconds() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("spotify.csv");
        std::fs::write(
            &p,
            "Track Name,Artist Name(s),Duration (ms)\nHalo,Beyoncé,261640\n",
        )
        .unwrap();
        let w = parse_csv(
            &p,
            &CsvMapping {
                title: 0,
                artist: 1,
                duration: Some(2),
                isrc: None,
                delimiter: ",".into(),
            },
        )
        .unwrap();
        assert_eq!(w[0].duration, Some(261.64));
    }
    #[test]
    fn reimport_preserves_decisions_and_many_to_many() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("test.wav");
        std::fs::write(&p, b"fixture").unwrap();
        let mut c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys=ON").unwrap();
        db::migrate(&c).unwrap();
        db::upsert(
            &c,
            &Track {
                path: p.to_string_lossy().into(),
                format: "WAV".into(),
                ..Default::default()
            },
        )
        .unwrap();
        let w = Wanted {
            artist: "DJ".into(),
            title: "Été".into(),
            ..Default::default()
        };
        let a = import(&mut c, "a", "A", &[w.clone(), w.clone()]).unwrap();
        let ids = entries(&c, a.playlist_id).unwrap();
        decide(&c, ids[0].id, Some(1)).unwrap();
        decide(&c, ids[1].id, None).unwrap();
        let b = import(&mut c, "b", "B", std::slice::from_ref(&w)).unwrap();
        let report = import(&mut c, "a", "A", &[w.clone(), w]).unwrap();
        assert_eq!(report.added, 0);
        let e = entries(&c, a.playlist_id).unwrap();
        assert_eq!(e[0].track_id, Some(1));
        assert!(e[1].manual);
        assert!(e[1].track_id.is_none());
        assert_eq!(db::tracks(&c).unwrap().len(), 1);
        assert_eq!(entries(&c, b.playlist_id).unwrap().len(), 1);
    }
    #[test]
    fn network_m3u_rejected_and_local_order_preserved() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("list.m3u8");
        std::fs::write(&p, "#EXTM3U\n#EXTINF:180,DJ - Été\nÉté.wav\nsecond.wav\n").unwrap();
        let w = parse_m3u(&p).unwrap();
        assert_eq!(w[0].title, "Été");
        assert_eq!(w[1].title, "second");
        std::fs::write(&p, "https://example.com/a.mp3").unwrap();
        assert!(parse_m3u(&p).is_err());
    }
}
