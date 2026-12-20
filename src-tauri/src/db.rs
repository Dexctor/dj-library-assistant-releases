use crate::models::*;
use rusqlite::{Connection, params};
use std::path::{Path, PathBuf};

pub fn open(path: &Path) -> AppResult<Connection> {
    let db = Connection::open(path).map_err(|e| e.to_string())?;
    db.busy_timeout(std::time::Duration::from_secs(10))
        .map_err(|e| e.to_string())?;
    db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
        .map_err(|e| e.to_string())?;
    Ok(db)
}
pub fn migrate(db: &Connection) -> AppResult<()> {
    let version: i64 = db
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if version > 2 {
        return Err("Base créée par une version plus récente de l’application.".into());
    }
    if version == 0 {
        db.execute_batch(include_str!("../migrations/001_initial.sql"))
            .map_err(|e| e.to_string())?;
    }
    if version < 2 {
        db.execute_batch(include_str!("../migrations/002_soulseek.sql"))
            .map_err(|e| e.to_string())?;
    }
    db.execute(
        "UPDATE scan_operations SET status='interrupted' WHERE status='running'",
        [],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
pub fn tracks(db: &Connection) -> AppResult<Vec<Track>> {
    let mut s=db.prepare("SELECT id,path,size,modified,artist,title,album,genre,duration,bitrate,sample_rate,format,isrc,error,hash FROM files ORDER BY artist COLLATE NOCASE,title COLLATE NOCASE,id").map_err(|e|e.to_string())?;
    let rows = s
        .query_map([], |r| {
            Ok(Track {
                id: r.get(0)?,
                path: r.get(1)?,
                size: r.get::<_, i64>(2)? as u64,
                modified: r.get(3)?,
                artist: r.get(4)?,
                title: r.get(5)?,
                album: r.get(6)?,
                genre: r.get(7)?,
                duration: r.get(8)?,
                bitrate: r.get(9)?,
                sample_rate: r.get(10)?,
                format: r.get(11)?,
                isrc: r.get(12)?,
                error: r.get(13)?,
                hash: r.get(14)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}
pub fn upsert(db: &Connection, t: &Track) -> AppResult<()> {
    db.execute("INSERT INTO files(path,size,modified,artist,title,album,genre,duration,bitrate,sample_rate,format,isrc,error) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13) ON CONFLICT(path) DO UPDATE SET size=excluded.size,modified=excluded.modified,artist=excluded.artist,title=excluded.title,album=excluded.album,genre=excluded.genre,duration=excluded.duration,bitrate=excluded.bitrate,sample_rate=excluded.sample_rate,format=excluded.format,isrc=excluded.isrc,error=excluded.error,hash=NULL",params![t.path,t.size as i64,t.modified,t.artist,t.title,t.album,t.genre,t.duration,t.bitrate,t.sample_rate,t.format,t.isrc,t.error]).map_err(|e|e.to_string())?;
    Ok(())
}
pub fn log(db: &Connection, kind: &str, message: &str) -> AppResult<()> {
    db.execute(
        "INSERT INTO history(kind,message) VALUES(?1,?2)",
        params![kind, message],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
pub fn logs(db: &Connection) -> AppResult<Vec<Log>> {
    let mut s = db
        .prepare("SELECT id,kind,message,created_at FROM history ORDER BY id DESC LIMIT 100")
        .map_err(|e| e.to_string())?;
    s.query_map([], |r| {
        Ok(Log {
            id: r.get(0)?,
            kind: r.get(1)?,
            message: r.get(2)?,
            created_at: r.get(3)?,
        })
    })
    .map_err(|e| e.to_string())?
    .collect::<Result<Vec<_>, _>>()
    .map_err(|e| e.to_string())
}
pub fn canonical(path: &Path) -> AppResult<PathBuf> {
    std::fs::canonicalize(path).map_err(|e| format!("{} : {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migration_is_repeatable_and_data_persists() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("lib.sqlite");
        {
            let c = open(&p).unwrap();
            migrate(&c).unwrap();
            upsert(
                &c,
                &Track {
                    path: "C:\\Été\\échantillon.wav".into(),
                    title: "Été".into(),
                    ..Default::default()
                },
            )
            .unwrap();
        }
        let c = open(&p).unwrap();
        migrate(&c).unwrap();
        migrate(&c).unwrap();
        assert_eq!(tracks(&c).unwrap()[0].title, "Été");
    }
}
