//! Dossier surveillé : ajoute les nouveaux fichiers qui correspondent à un titre encore manquant.
//! Les autres fichiers du dossier sont ignorés ; rien n'est déplacé ni modifié.
use crate::{db, matching, models::*, scanner};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    time::Duration,
};

pub type Seen = HashSet<(PathBuf, String)>;

pub fn check(
    db_path: &Path,
    folder: &Path,
    seen: &mut Seen,
    quiet: Duration,
) -> AppResult<Vec<String>> {
    let folder = db::canonical(folder)?;
    let c = db::open(db_path)?;
    let mut fresh = vec![];
    for item in walkdir::WalkDir::new(&folder)
        .max_depth(3)
        .follow_links(false)
        .into_iter()
        .flatten()
        .filter(|e| e.file_type().is_file() && scanner::supported(e.path()))
    {
        // Un fichier modifié à l'instant est peut-être encore en cours de téléchargement.
        let settled = item
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .is_some_and(|t| quiet.is_zero() || t.elapsed().is_ok_and(|age| age >= quiet));
        let Ok((_, modified)) = scanner::stamp(item.path()) else {
            continue;
        };
        let key = (item.path().to_path_buf(), modified);
        if settled && !seen.contains(&key) {
            fresh.push(key);
        }
    }
    if fresh.is_empty() {
        return Ok(vec![]);
    }
    let mut library: Vec<Track> = db::tracks(&c)?
        .into_iter()
        .filter(|t| Path::new(&t.path).is_file())
        .collect();
    let wishes: Vec<(i64, Wanted)> = {
        let mut s = c
            .prepare("SELECT e.id,e.artist,e.title,e.duration,e.isrc,e.path FROM entries e LEFT JOIN decisions d ON d.entry_id=e.id WHERE d.track_id IS NULL")
            .map_err(|e| e.to_string())?;
        s.query_map([], |r| {
            Ok((
                r.get(0)?,
                Wanted {
                    artist: r.get(1)?,
                    title: r.get(2)?,
                    duration: r.get(3)?,
                    isrc: r.get(4)?,
                    path: r.get(5)?,
                },
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<_, _>>()
        .map_err(|e| e.to_string())?
    };
    let reliable = |w: &Wanted, t: &Track| {
        matching::compare(w, t).is_some_and(|candidate| candidate.status == "reliable")
    };
    let mut added = vec![];
    for (path, modified) in fresh {
        // Un fichier illisible (verrouillé, effacé entre-temps) ne bloque pas les autres.
        let Ok(track) = scanner::read_track(&path) else {
            continue;
        };
        seen.insert((path.clone(), modified));
        if track.error.is_some() || library.iter().any(|t| t.path == track.path) {
            continue;
        }
        let matched: Vec<&(i64, Wanted)> = wishes
            .iter()
            .filter(|(_, w)| {
                matching::compare(w, &track).is_some() && !library.iter().any(|t| reliable(w, t))
            })
            .collect();
        let Some((_, first)) = matched.first() else {
            continue;
        };
        db::upsert(&c, &track)?;
        for (id, w) in &matched {
            if reliable(w, &track) {
                // Le titre avait été signalé manquant : le bon fichier vient d'arriver.
                c.execute(
                    "DELETE FROM decisions WHERE entry_id=?1 AND track_id IS NULL",
                    [id],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        added.push(format!("{} — {}", first.artist, first.title));
        db::log(
            &c,
            "dossier",
            &format!("Fichier reconnu et ajouté : {}", path.display()),
        )?;
        library.push(track);
    }
    Ok(added)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_wanted_files_are_added_once() {
        let d = tempfile::tempdir().unwrap();
        let dbp = d.path().join("b.sqlite3");
        let mut c = db::open(&dbp).unwrap();
        db::migrate(&c).unwrap();
        let wanted = Wanted {
            artist: "Studio".into(),
            title: "Aurore".into(),
            ..Default::default()
        };
        let id = crate::playlist::save_wishlist(&mut c, None, "Set", &[wanted])
            .unwrap()
            .playlist_id;
        let entry = crate::playlist::entries(&c, id).unwrap()[0].id;
        crate::playlist::decide(&c, entry, None).unwrap();
        let folder = d.path().join("Téléchargements");
        std::fs::create_dir(&folder).unwrap();
        for name in ["Studio - Aurore.wav", "Note vocale.wav"] {
            scanner::tests::wav(&folder.join(name));
        }
        let mut seen = Seen::new();
        let wait = Duration::from_secs(60);
        assert!(check(&dbp, &folder, &mut seen, wait).unwrap().is_empty());
        let none = Duration::ZERO;
        assert_eq!(
            check(&dbp, &folder, &mut seen, none).unwrap(),
            ["Studio — Aurore"]
        );
        assert!(check(&dbp, &folder, &mut seen, none).unwrap().is_empty());
        assert_eq!(db::tracks(&c).unwrap().len(), 1);
        assert_eq!(
            crate::playlist::entries(&c, id).unwrap()[0].status,
            "reliable"
        );
        // Une copie du même morceau ne remet pas le titre « à vérifier ».
        scanner::tests::wav(&folder.join("01 Studio - Aurore.wav"));
        assert!(check(&dbp, &folder, &mut seen, none).unwrap().is_empty());
        // Supprimer la playlist garde la bibliothèque.
        crate::playlist::delete(&c, id).unwrap();
        assert!(crate::playlist::delete(&c, id).is_err());
        assert!(crate::playlist::entries(&c, id).unwrap().is_empty());
        assert_eq!(db::tracks(&c).unwrap().len(), 1);
    }
}
