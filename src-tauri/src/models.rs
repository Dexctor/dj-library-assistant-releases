use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Track {
    pub id: i64,
    pub path: String,
    pub size: u64,
    pub modified: String,
    pub artist: String,
    pub title: String,
    pub album: String,
    pub genre: String,
    pub duration: f64,
    pub bitrate: u32,
    pub sample_rate: u32,
    pub format: String,
    pub isrc: String,
    pub error: Option<String>,
    pub hash: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Wanted {
    pub artist: String,
    pub title: String,
    pub duration: Option<f64>,
    pub isrc: String,
    pub path: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Candidate {
    pub track_id: i64,
    pub score: f64,
    pub status: String,
    pub reasons: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Playlist {
    pub id: i64,
    pub name: String,
    pub source: String,
    pub count: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: i64,
    pub position: i64,
    #[serde(flatten)]
    pub wanted: Wanted,
    pub track_id: Option<i64>,
    pub manual: bool,
    pub status: String,
    pub reasons: Vec<String>,
    pub candidates: Vec<Candidate>,
}
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ScanProgress {
    pub running: bool,
    pub phase: String,
    pub total: usize,
    pub processed: usize,
    pub cached: usize,
    pub errors: usize,
    pub current: String,
    pub cancelled: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Log {
    pub id: i64,
    pub kind: String,
    pub message: String,
    pub created_at: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
    pub logs: Vec<Log>,
    pub progress: ScanProgress,
    pub data_dir: String,
}
pub type AppResult<T> = Result<T, String>;
