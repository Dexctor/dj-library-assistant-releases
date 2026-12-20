use crate::{archive, db, feedback, models::*, organizer, playlist, scanner, soulseek, spotify};
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
};
use tauri::{Manager, State};
pub struct AppState {
    pub db: PathBuf,
    pub progress: Arc<Mutex<ScanProgress>>,
    pub cancel: Arc<AtomicBool>,
    pub copy: Mutex<Option<organizer::CopyPlan>>,
    pub archive: Mutex<Option<archive::ArchivePreview>>,
    pub writing: Arc<AtomicBool>,
    pub spotify: Mutex<Option<spotify::Session>>,
    pub spotify_attempt: Arc<AtomicU64>,
    pub soulseek: soulseek::Shared,
}
impl AppState {
    pub fn new(db: PathBuf) -> Self {
        Self {
            db,
            progress: Arc::new(Mutex::new(ScanProgress::default())),
            cancel: Arc::new(AtomicBool::new(false)),
            copy: Mutex::new(None),
            archive: Mutex::new(None),
            writing: Arc::new(AtomicBool::new(false)),
            spotify: Mutex::new(None),
            spotify_attempt: Arc::new(AtomicU64::new(0)),
            soulseek: Arc::new(Mutex::new(soulseek::Service::default())),
        }
    }
}
pub struct WriteGuard(Arc<AtomicBool>);
impl Drop for WriteGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[tauri::command]
pub fn soulseek_status(state: State<'_, AppState>) -> soulseek::Status {
    soulseek::status(&state.soulseek)
}
#[tauri::command]
pub async fn soulseek_automatic(
    username: String,
    password: String,
    state: State<'_, AppState>,
) -> AppResult<serde_json::Value> {
    let base = std::env::var_os("LOCALAPPDATA").ok_or("Dossier local Windows introuvable")?;
    crate::soulseek_setup::automatic(&state.soulseek, Path::new(&base), username, password).await
}
#[tauri::command]
pub async fn soulseek_connect(
    address: String,
    key: String,
    download_root: String,
    state: State<'_, AppState>,
) -> AppResult<serde_json::Value> {
    soulseek::connect(&state.soulseek, &address, &key, Path::new(&download_root)).await
}
#[tauri::command]
pub async fn soulseek_start(
    playlist_id: i64,
    entry_ids: Vec<i64>,
    state: State<'_, AppState>,
) -> AppResult<()> {
    let db = state.db.clone();
    let entries = tauri::async_runtime::spawn_blocking(move || {
        soulseek::missing_entries(&db, playlist_id, &entry_ids)
    })
    .await
    .map_err(|e| e.to_string())??;
    soulseek::start(state.soulseek.clone(), entries)
}
#[tauri::command]
pub fn soulseek_stop(state: State<'_, AppState>) {
    state
        .soulseek
        .lock()
        .unwrap()
        .cancel
        .store(true, Ordering::Relaxed);
}
#[tauri::command]
pub fn soulseek_disconnect(state: State<'_, AppState>) -> AppResult<()> {
    soulseek::disconnect(&state.soulseek)
}
#[tauri::command]
pub fn soulseek_queue(
    tokens: Vec<String>,
    confirmed: bool,
    state: State<'_, AppState>,
) -> AppResult<usize> {
    soulseek::queue(state.soulseek.clone(), state.db.clone(), &tokens, confirmed)
}
#[tauri::command]
pub async fn soulseek_refresh(state: State<'_, AppState>) -> AppResult<soulseek::Status> {
    soulseek::refresh(&state.soulseek, &state.db).await
}
#[tauri::command]
pub async fn soulseek_cancel(token: String, state: State<'_, AppState>) -> AppResult<()> {
    soulseek::cancel_download(&state.soulseek, &state.db, &token).await
}
fn guard(s: &AppState) -> AppResult<WriteGuard> {
    s.writing
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .map_err(|_| "Une opération de fichiers est déjà en cours.".to_string())?;
    if s.progress.lock().unwrap().running {
        s.writing.store(false, Ordering::SeqCst);
        return Err("Attendez la fin du scan avant cette opération.".into());
    }
    Ok(WriteGuard(s.writing.clone()))
}
#[tauri::command]
pub async fn snapshot(state: State<'_, AppState>) -> AppResult<Snapshot> {
    let p = state.db.clone();
    let progress = state.progress.lock().unwrap().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let c = db::open(&p)?;
        Ok(Snapshot {
            tracks: db::tracks(&c)?,
            playlists: playlist::list(&c)?,
            logs: db::logs(&c)?,
            progress,
            data_dir: p.parent().unwrap().to_string_lossy().into(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn scan_progress(state: State<'_, AppState>) -> ScanProgress {
    state.progress.lock().unwrap().clone()
}
#[tauri::command]
pub fn start_scan(roots: Vec<String>, state: State<'_, AppState>) -> AppResult<()> {
    if roots.is_empty() {
        return Err("Sélectionnez au moins un dossier.".into());
    }
    if state.writing.load(Ordering::SeqCst) {
        return Err("Une copie ou extraction est en cours.".into());
    }
    {
        let mut p = state.progress.lock().unwrap();
        if p.running {
            return Err("Un scan est déjà en cours.".into());
        }
        for root in &roots {
            if !Path::new(root).is_dir() {
                return Err(format!("Dossier introuvable : {root}"));
            }
        }
        *p = ScanProgress {
            running: true,
            phase: "Exploration des dossiers".into(),
            ..Default::default()
        };
    }
    state.cancel.store(false, Ordering::Relaxed);
    let db = state.db.clone();
    let cancel = state.cancel.clone();
    let progress = state.progress.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = scanner::scan(&db, &roots, &cancel, &progress);
        let mut p = progress.lock().unwrap();
        p.running = false;
        p.cancelled = cancel.load(Ordering::Relaxed);
        p.phase = if p.cancelled {
            "Scan annulé"
        } else {
            "Scan terminé"
        }
        .into();
        if let Err(e) = result {
            p.errors += 1;
            p.phase = format!("Échec du scan : {e}");
            if let Ok(c) = db::open(&db) {
                let _ = db::log(&c, "erreur", &e);
                let _=c.execute("UPDATE scan_operations SET status='failed',finished_at=CURRENT_TIMESTAMP WHERE status='running'",[]);
            }
        }
    });
    Ok(())
}
#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>) {
    state.cancel.store(true, Ordering::Relaxed);
}
#[tauri::command]
pub async fn csv_preview(path: String) -> AppResult<playlist::CsvPreview> {
    tauri::async_runtime::spawn_blocking(move || playlist::preview_csv(Path::new(&path)))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn import_playlist(
    path: String,
    name: String,
    mapping: Option<playlist::CsvMapping>,
    state: State<'_, AppState>,
) -> AppResult<playlist::ImportResult> {
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let source = db::canonical(Path::new(&path))?;
        let wanted = if path.to_lowercase().ends_with(".csv") {
            playlist::parse_csv(&source, &mapping.ok_or("Choisissez les colonnes CSV")?)?
        } else {
            playlist::parse_m3u(&source)?
        };
        let mut c = db::open(&p)?;
        playlist::import(&mut c, &source.to_string_lossy(), &name, &wanted)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn playlist_entries(id: i64, state: State<'_, AppState>) -> AppResult<Vec<Entry>> {
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || playlist::entries(&db::open(&p)?, id))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn save_wishlist(
    id: Option<i64>,
    name: String,
    wanted: Vec<Wanted>,
    state: State<'_, AppState>,
) -> AppResult<playlist::ImportResult> {
    if id.is_some() {
        let s = soulseek::status(&state.soulseek);
        if s.progress.running
            || s.queueing
            || s.downloads
                .iter()
                .any(|d| !matches!(d.state.as_str(), "complete" | "failed" | "cancelled"))
        {
            return Err("Attendez la fin de la recherche et des téléchargements avant de modifier les titres.".into());
        }
    }
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        playlist::save_wishlist(&mut db::open(&p)?, id, &name, &wanted)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn spotify_liked(
    force: bool,
    offset: usize,
    state: State<'_, AppState>,
) -> AppResult<spotify::LikedPage> {
    let attempt = state.spotify_attempt.fetch_add(1, Ordering::SeqCst) + 1;
    let known = state.spotify.lock().unwrap().clone();
    let session = match known.filter(|s| !force && s.valid()) {
        Some(s) => s,
        None => spotify::login(force, attempt, state.spotify_attempt.clone()).await?,
    };
    *state.spotify.lock().unwrap() = Some(session.clone());
    spotify::liked(&session, offset).await
}
#[tauri::command]
pub fn save_decision(
    entry_id: i64,
    track_id: Option<i64>,
    state: State<'_, AppState>,
) -> AppResult<()> {
    playlist::decide(&db::open(&state.db)?, entry_id, track_id)
}
#[tauri::command]
pub async fn save_decisions(
    decisions: Vec<(i64, Option<i64>)>,
    state: State<'_, AppState>,
) -> AppResult<usize> {
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        playlist::decide_many(&mut db::open(&p)?, &decisions)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn reset_decision(entry_id: i64, state: State<'_, AppState>) -> AppResult<()> {
    db::open(&state.db)?
        .execute("DELETE FROM decisions WHERE entry_id=?1", [entry_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub async fn preview_copy(
    destination: String,
    label: String,
    mode: String,
    track_ids: Vec<i64>,
    playlist_id: Option<i64>,
    state: State<'_, AppState>,
) -> AppResult<organizer::CopyPlan> {
    let p = state.db.clone();
    let plan = tauri::async_runtime::spawn_blocking(move || {
        let c = db::open(&p)?;
        let library = db::tracks(&c)?;
        let ordered = if let Some(id) = playlist_id {
            let entries = playlist::entries(&c, id)?;
            let mut tracks = vec![];
            for e in entries {
                if e.status == "reliable"
                    && let Some(t) = library.iter().find(|t| Some(t.id) == e.track_id)
                {
                    tracks.push(t.clone());
                }
            }
            tracks
        } else {
            track_ids
                .iter()
                .map(|id| {
                    library
                        .iter()
                        .find(|t| t.id == *id)
                        .cloned()
                        .ok_or_else(|| format!("Fichier absent : {id}"))
                })
                .collect::<AppResult<Vec<_>>>()?
        };
        organizer::preview(Path::new(&destination), &label, &mode, &ordered)
    })
    .await
    .map_err(|e| e.to_string())??;
    *state.copy.lock().unwrap() = Some(plan.clone());
    Ok(plan)
}
#[tauri::command]
pub async fn execute_copy(
    token: String,
    state: State<'_, AppState>,
) -> AppResult<organizer::CopyResult> {
    let _guard = guard(&state)?;
    let plan = state
        .copy
        .lock()
        .unwrap()
        .take()
        .ok_or("Prévisualisez d’abord l’export")?;
    if plan.token != token {
        return Err("Aperçu périmé.".into());
    }
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || organizer::execute(&db::open(&p)?, &plan))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn preview_archive(
    path: String,
    limits: archive::Limits,
    state: State<'_, AppState>,
) -> AppResult<archive::ArchivePreview> {
    let plan =
        tauri::async_runtime::spawn_blocking(move || archive::preview(Path::new(&path), limits))
            .await
            .map_err(|e| e.to_string())??;
    *state.archive.lock().unwrap() = Some(plan.clone());
    Ok(plan)
}
#[tauri::command]
pub async fn extract_archive(
    token: String,
    destination: String,
    state: State<'_, AppState>,
) -> AppResult<String> {
    let writing = guard(&state)?;
    let plan = state
        .archive
        .lock()
        .unwrap()
        .take()
        .ok_or("Prévisualisez d’abord l’archive")?;
    if plan.token != token {
        return Err("Aperçu ZIP périmé.".into());
    }
    let path = tauri::async_runtime::spawn_blocking(move || {
        archive::extract(&plan, Path::new(&destination))
    })
    .await
    .map_err(|e| e.to_string())??;
    db::log(
        &db::open(&state.db)?,
        "zip",
        &format!("Extraction sûre : {path}"),
    )?;
    drop(writing);
    start_scan(vec![path.clone()], state)?;
    Ok(path)
}
#[tauri::command]
pub fn spotify_configured() -> bool {
    spotify::client_id().is_some()
}
#[tauri::command]
pub async fn music_suggestions(
    artist: String,
    title: String,
) -> AppResult<Vec<crate::music_catalog::Suggestion>> {
    crate::music_catalog::search(artist, title).await
}
#[tauri::command]
pub fn cancel_music_suggestions() {
    crate::music_catalog::cancel();
}
/// Connecte si besoin (navigateur), puis liste les playlists du compte.
#[tauri::command]
pub async fn spotify_playlists(
    force: bool,
    state: State<'_, AppState>,
) -> AppResult<Vec<spotify::SpotifyPlaylist>> {
    let attempt = state.spotify_attempt.fetch_add(1, Ordering::SeqCst) + 1;
    let known = state.spotify.lock().unwrap().clone();
    let session = match known.filter(|s| !force && s.valid()) {
        Some(s) => s,
        None => spotify::login(force, attempt, state.spotify_attempt.clone()).await?,
    };
    *state.spotify.lock().unwrap() = Some(session.clone());
    let result = spotify::playlists(&session).await;
    if result.is_err() {
        // Un compte refusé ne doit pas bloquer la prochaine tentative.
        *state.spotify.lock().unwrap() = None;
    }
    result
}
#[tauri::command]
pub fn spotify_cancel(state: State<'_, AppState>) {
    state.spotify_attempt.fetch_add(1, Ordering::SeqCst);
}
#[tauri::command]
pub async fn spotify_import(
    id: String,
    name: String,
    state: State<'_, AppState>,
) -> AppResult<playlist::ImportResult> {
    let session = state
        .spotify
        .lock()
        .unwrap()
        .clone()
        .filter(spotify::Session::valid)
        .ok_or("La connexion à Spotify a expiré. Reconnectez-vous.")?;
    let wanted = spotify::tracks(&session, &id).await?;
    let p = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut c = db::open(&p)?;
        playlist::import(&mut c, &format!("spotify:playlist:{id}"), &name, &wanted)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn data_dir(state: &AppState) -> PathBuf {
    state.db.parent().unwrap().to_path_buf()
}
#[tauri::command]
pub fn feedback_status(state: State<'_, AppState>) -> feedback::Status {
    feedback::status(&data_dir(&state))
}
/// Enregistre la remarque puis tente l'envoi. Ok(true) = envoyée, Ok(false) = gardée pour plus tard.
#[tauri::command]
pub async fn send_feedback(
    kind: String,
    message: String,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> AppResult<bool> {
    let dir = data_dir(&state);
    feedback::add(&dir, &kind, &message)?;
    let version = app.package_info().version.to_string();
    Ok(feedback::flush(dir, version).await.is_ok_and(|n| n > 0))
}
#[tauri::command]
pub async fn flush_feedback(app: tauri::AppHandle, state: State<'_, AppState>) -> AppResult<usize> {
    let version = app.package_info().version.to_string();
    feedback::flush(data_dir(&state), version).await
}
#[tauri::command]
pub async fn feedback_received(state: State<'_, AppState>) -> AppResult<Vec<feedback::Received>> {
    if !feedback::is_owner(&data_dir(&state)) {
        return Err("Réservé au propriétaire.".into());
    }
    feedback::received().await
}
#[tauri::command]
pub async fn feedback_close(number: u64, state: State<'_, AppState>) -> AppResult<()> {
    if !feedback::is_owner(&data_dir(&state)) {
        return Err("Réservé au propriétaire.".into());
    }
    feedback::close(number).await
}
pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    // Fournisseur TLS pour l'envoi des remarques (ring est déjà utilisé par le module de mise à jour).
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let p = dir.join("library.sqlite3");
    let c = db::open(&p).map_err(std::io::Error::other)?;
    db::migrate(&c).map_err(std::io::Error::other)?;
    let mut state = AppState::new(p);
    state.soulseek = Arc::new(Mutex::new(
        soulseek::load(&state.db).map_err(std::io::Error::other)?,
    ));
    app.manage(state);
    Ok(())
}
