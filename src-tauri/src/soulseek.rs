//! Optional local slskd HTTP adapter. No Soulseek protocol or slskd code is embedded.
use crate::{db, models::*, organizer, playlist, scanner};
use reqwest::{
    Client, Method, Url,
    header::{HeaderMap, HeaderValue},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

const MAX_FILE: u64 = 1024 * 1024 * 1024;
const MAX_RESPONSE: usize = 8 * 1024 * 1024;

#[derive(Clone)]
pub struct Session {
    client: Client,
    base: Url,
    root: PathBuf,
}
#[derive(Default)]
pub struct Service {
    session: Option<Session>,
    pub cancel: Arc<AtomicBool>,
    pub progress: SearchProgress,
    results: Vec<RemoteFile>,
    pub downloads: Vec<Download>,
    queueing: bool,
}
pub type Shared = Arc<Mutex<Service>>;
#[derive(Clone, Default, Serialize, Deserialize)]
pub struct SearchProgress {
    pub running: bool,
    pub total: usize,
    pub processed: usize,
    pub current: String,
    pub error: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct RemoteFile {
    pub token: String,
    pub entry_id: i64,
    pub artist: String,
    pub title: String,
    pub username: String,
    pub filename: String,
    pub size: u64,
    pub duration: Option<u64>,
    pub bitrate: Option<u64>,
    pub free_slot: bool,
    pub queue: u64,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Download {
    pub token: String,
    pub entry_id: i64,
    pub artist: String,
    pub title: String,
    pub username: String,
    pub filename: String,
    pub size: u64,
    pub bytes: u64,
    pub state: String,
    pub error: Option<String>,
    pub imported: bool,
    pub folder: String,
    pub transfer_id: Option<String>,
    pub batch_id: String,
    pub endpoint: String,
}
#[derive(Clone, Serialize)]
pub struct Status {
    pub configured: bool,
    pub queueing: bool,
    pub progress: SearchProgress,
    pub results: Vec<RemoteFile>,
    pub downloads: Vec<Download>,
}
pub fn status(shared: &Shared) -> Status {
    let s = shared.lock().unwrap();
    Status {
        configured: s.session.is_some(),
        queueing: s.queueing,
        progress: s.progress.clone(),
        results: s.results.clone(),
        downloads: s.downloads.clone(),
    }
}

pub fn local_url(input: &str) -> AppResult<Url> {
    let mut url = Url::parse(input).map_err(|_| "Adresse slskd invalide.".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !local
        || url.scheme() != "http"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Utilisez uniquement une adresse HTTP locale (127.0.0.1, localhost ou [::1]), sans identifiants ni paramètres.".into());
    }
    if url.host_str() == Some("localhost") {
        url.set_host(Some("127.0.0.1")).map_err(|e| e.to_string())?;
    }
    let path = format!("{}/api/v0/", url.path().trim_end_matches('/'));
    url.set_path(&path);
    Ok(url)
}
pub fn remote_name(input: &str) -> AppResult<String> {
    if input.len() > 1024
        || input.starts_with(['/', '\\'])
        || input.contains(':')
        || input.chars().any(|c| c.is_control())
    {
        return Err("Chemin distant dangereux.".into());
    }
    let parts: Vec<_> = input.split(['/', '\\']).collect();
    if parts
        .iter()
        .any(|p| p.is_empty() || *p == "." || *p == ".." || organizer::safe_component(p) != *p)
    {
        return Err("Nom de fichier incompatible avec Windows.".into());
    }
    let name = parts.last().ok_or("Fichier sans nom")?;
    if !scanner::supported(Path::new(name)) {
        return Err("Format audio non pris en charge.".into());
    }
    Ok((*name).into())
}

impl Session {
    pub fn new(address: &str, key: &str, root: &Path) -> AppResult<Self> {
        let base = local_url(address)?;
        if key.trim().len() < 16 || key.len() > 255 {
            return Err("La clé API slskd doit contenir 16 à 255 caractères.".into());
        }
        let mut headers = HeaderMap::new();
        let mut value = HeaderValue::from_str(key).map_err(|_| "Clé API invalide".to_string())?;
        value.set_sensitive(true);
        headers.insert("X-API-Key", value);
        let client = Client::builder()
            .default_headers(headers)
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|_| "Impossible de préparer la connexion locale.".to_string())?;
        let root = db::canonical(root)?;
        if !root.is_dir() {
            return Err("Choisissez le dossier downloads de slskd.".into());
        }
        Ok(Self { client, base, root })
    }
    async fn request(&self, method: Method, path: &str, body: Option<Value>) -> AppResult<Value> {
        let url = self
            .base
            .join(path)
            .map_err(|_| "Chemin API invalide".to_string())?;
        if url.origin() != self.base.origin() {
            return Err("Destination API refusée.".into());
        }
        let mut request = self.client.request(method, url);
        if let Some(value) = body {
            request = request.json(&value);
        }
        let mut response = request.send().await.map_err(|_| {
            "slskd ne répond pas. Vérifiez qu’il est démarré et que l’adresse est correcte."
                .to_string()
        })?;
        let code = response.status();
        if !code.is_success() {
            return Err(match code.as_u16() {
                401 | 403 => "slskd refuse la clé API ou ses permissions.",
                429 => "slskd limite les requêtes. Patientez avant de réessayer.",
                409 => {
                    "slskd n’est pas connecté au réseau Soulseek ou l’opération est déjà en cours."
                }
                _ => "La requête slskd a échoué.",
            }
            .to_string()
                + &format!(" (HTTP {})", code.as_u16()));
        }
        if response
            .content_length()
            .is_some_and(|n| n > MAX_RESPONSE as u64)
        {
            return Err("Réponse slskd trop volumineuse.".into());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| "Réponse slskd interrompue".to_string())?
        {
            if bytes.len() + chunk.len() > MAX_RESPONSE {
                return Err("Réponse slskd trop volumineuse.".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        if bytes.is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_slice(&bytes).map_err(|_| {
            "Réponse slskd inattendue. Vérifiez sa version (0.26.2 ou compatible).".into()
        })
    }
}
pub async fn connect(shared: &Shared, address: &str, key: &str, root: &Path) -> AppResult<Value> {
    let active_operation = {
        let state = shared.lock().unwrap();
        state.progress.running || state.queueing
    };
    if active_operation {
        return Err(
            "Arrêtez les recherches et attendez la mise en file avant de changer de connexion."
                .into(),
        );
    }
    let s = Session::new(address, key, root)?;
    let server = s.request(Method::GET, "server", None).await?;
    if !server.get("isLoggedIn").is_some_and(Value::is_boolean) {
        return Err("Le service ne présente pas l’API slskd attendue.".into());
    }
    let mut state = shared.lock().unwrap();
    if state.downloads.iter().any(|d| {
        !terminal(&d.state)
            && (d.endpoint != s.base.as_str() || !Path::new(&d.folder).starts_with(&s.root))
    }) {
        return Err("Des transferts attendent leur instance slskd et leur dossier d’origine. Terminez-les avant de changer de destination.".into());
    }
    state.session = Some(s);
    state.results.clear();
    state.progress = SearchProgress::default();
    Ok(server)
}
fn session(shared: &Shared) -> AppResult<Session> {
    shared
        .lock()
        .unwrap()
        .session
        .clone()
        .ok_or("Connectez d’abord slskd.".into())
}
pub fn disconnect(shared: &Shared) -> AppResult<()> {
    let mut state = shared.lock().unwrap();
    if state.progress.running || state.queueing {
        return Err("Attendez l’arrêt de la recherche et la fin de la mise en file.".into());
    }
    state.session = None;
    Ok(())
}

fn parse_results(entry: &Entry, data: &Value) -> Vec<RemoteFile> {
    let mut files = vec![];
    let mut seen = HashSet::new();
    for response in data.as_array().into_iter().flatten() {
        let Some(username) = response
            .get("username")
            .and_then(Value::as_str)
            .filter(|u| !u.is_empty() && u.len() <= 500 && !u.chars().any(|c| c.is_control()))
        else {
            continue;
        };
        for f in response
            .get("files")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let name = f
                .get("filename")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let size = f.get("size").and_then(Value::as_u64).unwrap_or_default();
            if size == 0
                || size > MAX_FILE
                || remote_name(name).is_err()
                || !seen.insert((username.to_owned(), name.to_owned()))
            {
                continue;
            }
            files.push(RemoteFile {
                token: organizer::unique_token(),
                entry_id: entry.id,
                artist: entry.wanted.artist.clone(),
                title: entry.wanted.title.clone(),
                username: username.into(),
                filename: name.into(),
                size,
                duration: f.get("length").and_then(Value::as_u64),
                bitrate: f
                    .get("bitRate")
                    .or_else(|| f.get("bitrate"))
                    .and_then(Value::as_u64),
                free_slot: response
                    .get("hasFreeUploadSlot")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
                queue: response
                    .get("queueLength")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            });
            if files.len() >= 30 {
                return files;
            }
        }
    }
    files
}

pub fn missing_entries(path: &Path, id: i64, ids: &[i64]) -> AppResult<Vec<Entry>> {
    if ids.is_empty() || ids.len() > 500 {
        return Err("Sélectionnez entre 1 et 500 titres à rechercher.".into());
    }
    let entries = playlist::entries(&db::open(path)?, id)?;
    let mut result = vec![];
    for requested in ids {
        let e=entries.iter().find(|e|e.id==*requested&&e.status=="missing").ok_or("Un titre n’est plus manquant ou n’appartient pas à cette playlist. Actualisez la liste.")?;
        if !result.iter().any(|x: &Entry| x.id == e.id) {
            result.push(e.clone());
        }
    }
    Ok(result)
}
pub fn start(shared: Shared, entries: Vec<Entry>) -> AppResult<()> {
    let s = session(&shared)?;
    {
        let mut state = shared.lock().unwrap();
        if state.progress.running {
            return Err("Une recherche est déjà en cours.".into());
        }
        state.cancel.store(false, Ordering::Relaxed);
        state.progress = SearchProgress {
            running: true,
            total: entries.len(),
            ..Default::default()
        };
        state.results.clear();
    }
    tauri::async_runtime::spawn(async move {
        let cancel = shared.lock().unwrap().cancel.clone();
        for entry in entries {
            if cancel.load(Ordering::Relaxed) {
                break;
            }
            shared.lock().unwrap().progress.current =
                format!("{} — {}", entry.wanted.artist, entry.wanted.title);
            let result = search_one(&s, &entry, &cancel).await;
            let mut state = shared.lock().unwrap();
            state.progress.processed += 1;
            match result {
                Ok(files) => state.results.extend(files),
                Err(error) => {
                    state.progress.error = Some(error);
                    break;
                }
            }
        }
        shared.lock().unwrap().progress.running = false;
    });
    Ok(())
}
async fn search_one(s: &Session, entry: &Entry, cancel: &AtomicBool) -> AppResult<Vec<RemoteFile>> {
    let query = format!("{} {}", entry.wanted.artist, entry.wanted.title)
        .trim()
        .to_owned();
    if query.len() < 2 || query.len() > 300 {
        return Err("Le titre recherché doit contenir entre 2 et 300 caractères.".into());
    }
    let created=s.request(Method::POST,"searches",Some(json!({"searchText":query,"searchTimeout":8,"responseLimit":30,"fileLimit":300,"filterResponses":true}))).await?;
    let id = created
        .get("id")
        .and_then(Value::as_str)
        .filter(|id| valid_id(id))
        .ok_or("Identifiant de recherche slskd invalide.")?;
    let mut result = Ok(vec![]);
    for _ in 0..20 {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        tokio_delay().await;
        let search = s
            .request(Method::GET, &format!("searches/{id}"), None)
            .await;
        match search {
            Ok(search) => {
                if search.get("isComplete").and_then(Value::as_bool) == Some(true) {
                    break;
                }
            }
            Err(e) => {
                result = Err(e);
                break;
            }
        }
    }
    let _ = s
        .request(Method::PUT, &format!("searches/{id}"), None)
        .await;
    if result.is_ok() && !cancel.load(Ordering::Relaxed) {
        result = s
            .request(Method::GET, &format!("searches/{id}/responses"), None)
            .await
            .map(|v| parse_results(entry, &v));
    }
    let _ = s
        .request(Method::DELETE, &format!("searches/{id}"), None)
        .await;
    result
}
async fn tokio_delay() {
    tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_secs(1)))
        .await
        .ok();
}
fn valid_id(id: &str) -> bool {
    id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

/// SQLite peut réutiliser un identifiant après une suppression : le titre doit aussi être le même.
fn same_wish(d: &Download, f: &RemoteFile) -> bool {
    d.entry_id == f.entry_id && d.artist == f.artist && d.title == f.title
}
fn terminal(state: &str) -> bool {
    matches!(state, "complete" | "failed" | "cancelled")
}
fn uuid() -> AppResult<String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|_| "Impossible de créer l’identifiant du lot".to_string())?;
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    let h = b.iter().map(|b| format!("{b:02x}")).collect::<String>();
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..]
    ))
}
pub fn load(db_path: &Path) -> AppResult<Service> {
    let c = db::open(db_path)?;
    let mut s = c
        .prepare("SELECT payload FROM soulseek_downloads ORDER BY rowid DESC LIMIT 1000")
        .map_err(|e| e.to_string())?;
    let mut downloads = vec![];
    for row in s
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?
    {
        let value = row.map_err(|e| e.to_string())?;
        let mut download: Download = serde_json::from_str(&value)
            .map_err(|_| "Historique Soulseek illisible".to_string())?;
        if download.state == "preparing" {
            download.state = "queued".into();
        }
        downloads.push(download);
    }
    downloads.reverse();
    Ok(Service {
        downloads,
        ..Default::default()
    })
}
fn persist(path: &Path, item: &Download) -> AppResult<()> {
    let c = db::open(path)?;
    c.execute("INSERT INTO soulseek_downloads(token,payload) VALUES(?1,?2) ON CONFLICT(token) DO UPDATE SET payload=excluded.payload",rusqlite::params![item.token,serde_json::to_string(item).map_err(|e|e.to_string())?]).map_err(|e|e.to_string())?;
    Ok(())
}
fn update_task(shared: &Shared, path: &Path, task: Download) -> AppResult<()> {
    persist(path, &task)?;
    let mut s = shared.lock().unwrap();
    if let Some(current) = s.downloads.iter_mut().find(|d| d.token == task.token) {
        *current = task;
    }
    Ok(())
}

pub fn queue(
    shared: Shared,
    db_path: PathBuf,
    tokens: &[String],
    confirmed: bool,
) -> AppResult<usize> {
    let session = session(&shared)?;
    let files = validate_choices(&shared, tokens, confirmed)?;
    let mut tasks = vec![];
    {
        let mut s = shared.lock().unwrap();
        if s.queueing {
            return Err("Un lot est déjà en cours de préparation.".into());
        }
        if files.iter().any(|f| {
            s.downloads
                .iter()
                .any(|d| same_wish(d, f) && !matches!(d.state.as_str(), "failed" | "cancelled"))
        }) {
            return Err("Un téléchargement existe déjà pour ce titre.".into());
        }
        for f in files {
            let folder = session
                .root
                .join(format!("DJ-Assistant-{}", organizer::unique_token()));
            std::fs::create_dir(&folder)
                .map_err(|e| format!("Impossible de créer un dossier neuf : {e}"))?;
            let canonical = db::canonical(&folder)?;
            if !canonical.starts_with(&session.root) {
                return Err("Dossier de téléchargement hors de la destination autorisée.".into());
            }
            let task = Download {
                token: f.token,
                entry_id: f.entry_id,
                artist: f.artist,
                title: f.title,
                username: f.username,
                filename: f.filename,
                size: f.size,
                bytes: 0,
                state: "preparing".into(),
                error: None,
                imported: false,
                folder: canonical.to_string_lossy().into(),
                transfer_id: None,
                batch_id: uuid()?,
                endpoint: session.base.to_string(),
            };
            persist(&db_path, &task)?;
            s.downloads.push(task.clone());
            tasks.push(task);
        }
        s.queueing = true;
    }
    let count = tasks.len();
    tauri::async_runtime::spawn(async move {
        for mut task in tasks {
            if shared
                .lock()
                .unwrap()
                .downloads
                .iter()
                .any(|d| d.token == task.token && d.state == "cancelled")
            {
                continue;
            }
            let folder = Path::new(&task.folder)
                .file_name()
                .unwrap()
                .to_string_lossy();
            let result=session.request(Method::POST,"transfers/downloads/batches",Some(json!({"id":task.batch_id,"username":task.username,"files":[{"filename":task.filename,"size":task.size}],"options":{"destination":folder,"externalId":format!("dj-assistant:{}",task.entry_id)}}))).await;
            match result {
                Ok(value) => {
                    if value
                        .get("failures")
                        .and_then(Value::as_array)
                        .is_some_and(|a| !a.is_empty())
                    {
                        task.state = "failed".into();
                        task.error=Some("slskd a refusé la mise en file (fichier déjà en cours ou indisponible).".into());
                    } else {
                        task.transfer_id = value
                            .pointer("/batch/transfers/0/id")
                            .and_then(Value::as_str)
                            .filter(|id| valid_id(id))
                            .map(String::from);
                        task.state = "queued".into();
                    }
                }
                Err(error) => {
                    task.state = "uncertain".into();
                    task.error = Some(format!(
                        "Mise en file non confirmée : {error} Actualisez le suivi avant de réessayer."
                    ));
                }
            }
            let _ = update_task(&shared, &db_path, task);
        }
        shared.lock().unwrap().queueing = false;
    });
    Ok(count)
}

pub fn completed_file(root: &Path, task: &Download) -> AppResult<PathBuf> {
    let folder = Path::new(&task.folder);
    let name = remote_name(&task.filename)?;
    if !folder.starts_with(root) {
        return Err("Dossier de transfert hors du dossier autorisé.".into());
    }
    for component in folder
        .strip_prefix(root)
        .map_err(|e| e.to_string())?
        .components()
    {
        if !matches!(component, std::path::Component::Normal(_)) {
            return Err("Chemin de transfert invalide.".into());
        }
    }
    let folder_meta = std::fs::symlink_metadata(folder).map_err(|_| {
        "Le fichier terminé n’est pas encore disponible dans le dossier configuré.".to_string()
    })?;
    if organizer::is_reparse(&folder_meta) || !folder_meta.is_dir() {
        return Err("Le dossier de transfert est un lien ou n’est pas un dossier.".into());
    }
    let path = folder.join(name);
    let meta = std::fs::symlink_metadata(&path).map_err(|_| {
        "Le fichier terminé n’est pas encore disponible dans le dossier configuré.".to_string()
    })?;
    if organizer::is_reparse(&meta) || !meta.is_file() || meta.len() != task.size {
        return Err(
            "Le fichier téléchargé est un lien, est incomplet ou sa taille est incohérente.".into(),
        );
    }
    let path = db::canonical(&path)?;
    if !path.starts_with(root) {
        return Err("Fichier hors de la destination autorisée.".into());
    }
    Ok(path)
}
fn import_completed(db_path: &Path, root: &Path, task: &Download) -> AppResult<()> {
    let path = completed_file(root, task)?;
    let t = scanner::read_track(&path)?;
    if t.error.is_some() {
        return Err("Le fichier reçu n’est pas un audio lisible par l’application.".into());
    }
    let c = db::open(db_path)?;
    db::upsert(&c, &t)?;
    let id: i64 = c
        .query_row("SELECT id FROM files WHERE path=?1", [&t.path], |r| {
            r.get(0)
        })
        .map_err(|e| e.to_string())?;
    let same: bool = c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM entries WHERE id=?1 AND artist=?2 AND title=?3)",
            rusqlite::params![task.entry_id, task.artist, task.title],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if same {
        playlist::decide(&c, task.entry_id, Some(id))?;
    }
    db::log(
        &c,
        "soulseek",
        &format!("Fichier reçu et ajouté : {}", path.display()),
    )
}
pub async fn refresh(shared: &Shared, db_path: &Path) -> AppResult<Status> {
    let session = session(shared)?;
    let tasks = shared.lock().unwrap().downloads.clone();
    if tasks
        .iter()
        .all(|d| terminal(&d.state) || d.state == "preparing")
    {
        return Ok(status(shared));
    }
    let all = session
        .request(Method::GET, "transfers/downloads?includeRemoved=true", None)
        .await?;
    let mut remote = vec![];
    for user in all.as_array().into_iter().flatten() {
        for dir in user
            .get("directories")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            for f in dir
                .get("files")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                remote.push((
                    user.get("username")
                        .and_then(Value::as_str)
                        .unwrap_or_default(),
                    f,
                ));
            }
        }
    }
    for mut task in tasks {
        if terminal(&task.state) || task.state == "preparing" {
            continue;
        }
        let record = remote.iter().find(|(u, f)| {
            *u == task.username
                && f.get("filename").and_then(Value::as_str) == Some(&task.filename)
                && ((task.transfer_id.as_deref().is_some()
                    && f.get("id").and_then(Value::as_str) == task.transfer_id.as_deref())
                    || f.get("batchId").and_then(Value::as_str) == Some(&task.batch_id))
        });
        if let Some((_, f)) = record {
            task.transfer_id = f
                .get("id")
                .and_then(Value::as_str)
                .filter(|id| valid_id(id))
                .map(String::from);
            task.bytes = f
                .get("bytesTransferred")
                .and_then(Value::as_u64)
                .unwrap_or(0)
                .min(task.size);
            let state = f
                .get("state")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_ascii_lowercase();
            task.error = None;
            if state.contains("succeeded") && state.contains("completed") {
                match import_completed(db_path, &session.root, &task) {
                    Ok(()) => {
                        task.imported = true;
                        task.state = "complete".into();
                    }
                    Err(error) => {
                        task.state = "finalizing".into();
                        task.error = Some(error);
                    }
                }
            } else if state.contains("cancelled") {
                task.state = "cancelled".into();
            } else if state.contains("errored")
                || state.contains("rejected")
                || state.contains("timedout")
                || state.contains("aborted")
                || state.contains("failed")
            {
                task.state = "failed".into();
                task.error=Some("Le transfert a échoué chez le pair. Consultez slskd pour le détail ou sélectionnez un autre résultat.".into());
            } else {
                task.state = if state.contains("inprogress") {
                    "downloading"
                } else {
                    "queued"
                }
                .into();
            }
            update_task(shared, db_path, task)?;
        }
    }
    Ok(status(shared))
}
pub async fn cancel_download(shared: &Shared, db_path: &Path, token: &str) -> AppResult<()> {
    let session = session(shared)?;
    let mut task = shared
        .lock()
        .unwrap()
        .downloads
        .iter()
        .find(|d| d.token == token)
        .cloned()
        .ok_or("Transfert inconnu")?;
    if terminal(&task.state) {
        return Err("Ce transfert est déjà terminé.".into());
    }
    if let Some(id) = &task.transfer_id {
        let mut url = session.base.clone();
        {
            let mut p = url
                .path_segments_mut()
                .map_err(|_| "Adresse API invalide")?;
            p.pop_if_empty()
                .push("transfers")
                .push("downloads")
                .push(&task.username)
                .push(id);
        }
        let relative = url
            .as_str()
            .strip_prefix(session.base.as_str())
            .ok_or("Adresse hors du service")?;
        session.request(Method::DELETE, relative, None).await?;
    } else {
        return Err("Actualisez le suivi pour retrouver l’identifiant du transfert avant de l’annuler. Vous pouvez aussi l’arrêter dans slskd.".into());
    }
    task.state = "cancelled".into();
    task.error = None;
    update_task(shared, db_path, task)
}

pub fn validate_choices(
    shared: &Shared,
    tokens: &[String],
    confirmed: bool,
) -> AppResult<Vec<RemoteFile>> {
    if !confirmed {
        return Err("Confirmez explicitement le lot avant tout téléchargement.".into());
    }
    if tokens.is_empty() || tokens.len() > 100 {
        return Err("Un lot doit contenir de 1 à 100 fichiers.".into());
    }
    let state = shared.lock().unwrap();
    if state.progress.running {
        return Err("Attendez la fin de la recherche avant de valider le lot.".into());
    }
    let mut entries = HashSet::new();
    let mut unique = HashSet::new();
    let mut files = vec![];
    for token in tokens {
        if !unique.insert(token) {
            return Err("Un fichier a été sélectionné deux fois.".into());
        }
        let file = state
            .results
            .iter()
            .find(|f| &f.token == token)
            .ok_or("Résultat absent ou périmé. Refaites la recherche.")?;
        if !entries.insert(file.entry_id) {
            return Err("Choisissez un seul fichier par titre.".into());
        }
        if state
            .downloads
            .iter()
            .any(|d| same_wish(d, file) && !matches!(d.state.as_str(), "failed" | "cancelled"))
        {
            return Err("Un téléchargement existe déjà pour ce titre.".into());
        }
        files.push(file.clone());
    }
    Ok(files)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_literal_loopback_without_credentials_is_allowed() {
        for address in [
            "https://127.0.0.1:5030",
            "http://example.com",
            "http://127.0.0.1.example.com",
            "http://user:pass@127.0.0.1:5030",
            "http://127.0.0.1:5030?key=secret",
        ] {
            assert!(local_url(address).is_err(), "{address}");
        }
        assert!(local_url("http://localhost:5030").is_ok());
        assert!(local_url("http://[::1]:5030").is_ok());
    }
    #[test]
    fn remote_audio_names_reject_traversal_and_executables() {
        for name in [
            "../bad.wav",
            "a\\..\\bad.mp3",
            "C:\\bad.mp3",
            "a:ads.wav",
            "a\\CON.wav",
            "a\\b.mp3.exe",
            "a\nb.wav",
        ] {
            assert!(remote_name(name).is_err(), "{name}");
        }
        assert_eq!(
            remote_name("@@share\\Été\\01 - Son.flac").unwrap(),
            "01 - Son.flac"
        );
    }
    #[test]
    fn result_parser_filters_locked_malicious_and_duplicate_files() {
        let e = Entry {
            id: 5,
            position: 0,
            wanted: Wanted {
                title: "Synthèse".into(),
                ..Default::default()
            },
            track_id: None,
            manual: false,
            status: "missing".into(),
            reasons: vec![],
            candidates: vec![],
        };
        let v = json!([{"username":"peer","files":[{"filename":"a\\son.wav","size":32},{"filename":"a\\son.wav","size":32},{"filename":"a\\run.exe","size":32},{"filename":"..\\x.mp3","size":32}],"lockedFiles":[{"filename":"secret.wav","size":100}]}]);
        assert_eq!(parse_results(&e, &v).len(), 1);
    }
    #[test]
    fn no_queue_without_confirmation_or_original_result() {
        let s = Arc::new(Mutex::new(Service::default()));
        assert!(validate_choices(&s, &["unknown".into()], false).is_err());
        assert!(validate_choices(&s, &["unknown".into()], true).is_err());
    }
}

#[cfg(test)]
#[path = "soulseek_tests.rs"]
mod integration_tests;
