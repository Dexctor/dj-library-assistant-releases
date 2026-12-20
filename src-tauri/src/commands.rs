use crate::{
    account, archive, db, feedback, incoming, models::*, organizer, playlist, scanner, soulseek,
    spotify,
};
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
    pub seen: Arc<Mutex<incoming::Seen>>,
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
            seen: Arc::default(),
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
    crate::soulseek_setup::automatic(&state.soulseek, &local_data()?, username, password).await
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
    state.seen.lock().unwrap().clear();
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
        no_transfer(&state)?;
    }
    let p = state.db.clone();
    state.seen.lock().unwrap().clear();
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
    let session = spotify_session(&state, force).await?;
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
fn local_data() -> AppResult<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .ok_or("Dossier local Windows introuvable".into())
}
#[tauri::command]
pub async fn soulseek_shutdown(state: State<'_, AppState>) -> AppResult<()> {
    soulseek::disconnect(&state.soulseek)?;
    crate::soulseek_setup::stop(&local_data()?, crate::soulseek_setup::ADDRESS).await
}
/// À la fermeture de l'application : ne laisse pas le connecteur tourner en arrière-plan.
pub fn stop_connector() {
    if let Ok(base) = local_data() {
        // Adresse remplaçable uniquement dans les versions de test (scripts/verify-account-native.mjs).
        let test = std::env::var("DJLA_TEST_SLSKD").ok();
        let address = test
            .as_deref()
            .filter(|_| cfg!(debug_assertions))
            .unwrap_or(crate::soulseek_setup::ADDRESS);
        let _ = tauri::async_runtime::block_on(crate::soulseek_setup::stop(&base, address));
    }
}
fn no_transfer(state: &AppState) -> AppResult<()> {
    let s = soulseek::status(&state.soulseek);
    if s.progress.running
        || s.queueing
        || s.downloads
            .iter()
            .any(|d| !matches!(d.state.as_str(), "complete" | "failed" | "cancelled"))
    {
        return Err(
            "Attendez la fin de la recherche et des téléchargements avant de modifier les titres."
                .into(),
        );
    }
    Ok(())
}
#[tauri::command]
pub fn delete_playlist(id: i64, state: State<'_, AppState>) -> AppResult<()> {
    no_transfer(&state)?;
    playlist::delete(&db::open(&state.db)?, id)
}
/// Connexion en cours, sinon celle mémorisée, sinon demande dans le navigateur.
async fn spotify_session(state: &AppState, force: bool) -> AppResult<spotify::Session> {
    let attempt = state.spotify_attempt.fetch_add(1, Ordering::SeqCst) + 1;
    let known = state.spotify.lock().unwrap().clone();
    if let Some(s) = known.filter(|s| !force && s.valid()) {
        return Ok(s);
    }
    let dir = data_dir(state);
    let client = spotify::client_id(&account::load(&dir).spotify_client_id)
        .ok_or("Liez d’abord votre compte Spotify dans « Mon compte ».")?;
    let saved = if force {
        None
    } else {
        account::spotify_token()
    };
    let resumed = match saved {
        Some(token) => spotify::resume(&client, &token).await?,
        None => None,
    };
    let session = match resumed {
        Some(s) => s,
        None => {
            let s = spotify::login(&client, force, attempt, state.spotify_attempt.clone()).await?;
            // Le nom n'est qu'un affichage : son absence ne bloque pas la connexion.
            let name = spotify::account_name(&s).await.unwrap_or_default();
            let mut profile = account::load(&dir);
            profile.spotify_name = name;
            account::save(&dir, &profile)?;
            s
        }
    };
    if let Some(token) = &session.refresh {
        account::store_spotify_token(token)?;
    }
    *state.spotify.lock().unwrap() = Some(session.clone());
    Ok(session)
}
fn forget_spotify(state: &AppState) -> AppResult<()> {
    state.spotify_attempt.fetch_add(1, Ordering::SeqCst);
    *state.spotify.lock().unwrap() = None;
    account::forget_spotify_token()
}
#[tauri::command]
pub async fn account_status(state: State<'_, AppState>) -> AppResult<account::Account> {
    let dir = data_dir(&state);
    tauri::async_runtime::spawn_blocking(move || {
        let profile = account::load(&dir);
        Ok(account::Account {
            spotify_ready: spotify::client_id(&profile.spotify_client_id).is_some(),
            spotify_linked: account::spotify_token().is_some(),
            soulseek_running: crate::soulseek_setup::running(&local_data()?),
            profile,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn account_save(
    name: String,
    watch: bool,
    folder: Option<String>,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> AppResult<()> {
    let dir = data_dir(&state);
    let mut profile = account::load(&dir);
    profile.name = account::clean_name(&name)?;
    profile.watch = watch;
    if let Some(folder) = folder {
        if !Path::new(&folder).is_dir() {
            return Err("Ce dossier est introuvable.".into());
        }
        profile.folder = folder;
        state.seen.lock().unwrap().clear();
    }
    if watch && profile.folder.is_empty() {
        profile.folder = app
            .path()
            .download_dir()
            .map_err(|_| "Dossier Téléchargements introuvable : choisissez-le.".to_string())?
            .to_string_lossy()
            .into();
    }
    account::save(&dir, &profile)
}
/// Enregistre le Client ID de l'utilisateur ; l'ancienne connexion ne lui correspond plus.
#[tauri::command]
pub fn spotify_client(id: String, state: State<'_, AppState>) -> AppResult<()> {
    let id = account::clean_client_id(&id)?;
    forget_spotify(&state)?;
    let dir = data_dir(&state);
    let mut profile = account::load(&dir);
    profile.spotify_client_id = id;
    profile.spotify_name.clear();
    account::save(&dir, &profile)
}
#[tauri::command]
pub async fn spotify_link(state: State<'_, AppState>) -> AppResult<()> {
    let session = spotify_session(&state, true).await?;
    if let Err(e) = spotify::account_name(&session).await {
        forget_spotify(&state)?;
        return Err(e);
    }
    Ok(())
}
#[tauri::command]
pub fn spotify_unlink(state: State<'_, AppState>) -> AppResult<()> {
    forget_spotify(&state)?;
    let dir = data_dir(&state);
    let mut profile = account::load(&dir);
    profile.spotify_name.clear();
    account::save(&dir, &profile)
}
fn open_page(url: &str) -> AppResult<()> {
    tauri_plugin_opener::open_url(url, None::<&str>)
        .map_err(|_| "Impossible d’ouvrir le navigateur.".into())
}
#[tauri::command]
pub fn open_shop(shop: String, artist: String, title: String) -> AppResult<()> {
    open_page(crate::shops::url(&shop, &artist, &title)?.as_str())
}
#[tauri::command]
pub fn open_spotify_dashboard() -> AppResult<()> {
    open_page("https://developer.spotify.com/dashboard")
}
/// Regarde le dossier surveillé ; renvoie les titres retrouvés.
#[tauri::command]
pub async fn check_incoming(state: State<'_, AppState>) -> AppResult<Vec<String>> {
    let profile = account::load(&data_dir(&state));
    if !profile.watch
        || profile.folder.is_empty()
        || state.progress.lock().unwrap().running
        || state.writing.load(Ordering::SeqCst)
    {
        return Ok(vec![]);
    }
    let (db, seen) = (state.db.clone(), state.seen.clone());
    tauri::async_runtime::spawn_blocking(move || {
        incoming::check(
            &db,
            Path::new(&profile.folder),
            &mut seen.lock().unwrap(),
            std::time::Duration::from_secs(5),
        )
    })
    .await
    .map_err(|e| e.to_string())?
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
    let session = spotify_session(&state, force).await?;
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
    let session = spotify_session(&state, false).await?;
    let wanted = spotify::tracks(&session, &id).await?;
    state.seen.lock().unwrap().clear();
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
