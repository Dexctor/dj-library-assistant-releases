//! Import direct des playlists Spotify (OAuth PKCE, lecture seule, sans secret).
//!
//! Le Client ID (public) vient du profil, sinon de `spotify-client-id.txt` (compilation).
//! Le jeton d'accès reste en mémoire ; celui de renouvellement est confié au
//! Gestionnaire d'identification Windows par `account.rs`.

use crate::models::{AppResult, Wanted};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use reqwest::Url;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

const API: &str = "https://api.spotify.com/v1";
const SCOPES: &str = "playlist-read-private playlist-read-collaborative user-library-read";
const PORT: u16 = 8765;
const LOGIN_TIMEOUT: Duration = Duration::from_secs(180);

#[derive(Clone)]
pub struct Session {
    token: String,
    expires: Instant,
    /// Permet de rester connecté au prochain lancement.
    pub refresh: Option<String>,
}
impl Session {
    pub fn valid(&self) -> bool {
        Instant::now() < self.expires
    }
}
#[derive(Debug, Serialize)]
pub struct SpotifyPlaylist {
    pub id: String,
    pub name: String,
    pub count: u64,
    pub readable: bool,
}

pub fn client_id(own: &str) -> Option<String> {
    [own, include_str!("../spotify-client-id.txt").trim()]
        .into_iter()
        .find(|id| !id.is_empty())
        .map(String::from)
}
fn random() -> AppResult<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}
fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}
fn http() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent("dj-library-assistant")
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

/// Analyse la requête du navigateur. None = autre requête (favicon…), à ignorer.
fn parse_callback(request: &str, state: &str) -> Option<AppResult<String>> {
    let target = request.lines().next()?.strip_prefix("GET ")?;
    let target = target.split(' ').next()?;
    let url = Url::parse("http://127.0.0.1").ok()?.join(target).ok()?;
    if url.path() != "/callback" {
        return None;
    }
    let get = |k: &str| {
        url.query_pairs()
            .find(|(n, _)| n == k)
            .map(|(_, v)| v.into_owned())
    };
    // Un « state » différent ne vient pas de notre demande de connexion.
    if get("state").as_deref() != Some(state) {
        return None;
    }
    Some(get("code").ok_or_else(|| "Connexion à Spotify refusée.".into()))
}
fn answer(stream: &mut TcpStream, ok: bool) {
    let text = if ok {
        "Connexion réussie. Vous pouvez fermer cet onglet et revenir dans DJ Library Assistant."
    } else {
        "Rien à afficher ici. Revenez dans DJ Library Assistant."
    };
    let body = format!(
        "<!doctype html><meta charset=utf-8><title>DJ Library Assistant</title><body style=\"font:18px sans-serif;background:#101113;color:#e7e8ea;padding:60px\">{text}"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}
fn wait_code(
    listener: TcpListener,
    state: &str,
    attempt: u64,
    current: &AtomicU64,
) -> AppResult<String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + LOGIN_TIMEOUT;
    while Instant::now() < deadline {
        if current.load(Ordering::SeqCst) != attempt {
            return Err("Connexion à Spotify annulée.".into());
        }
        let Ok((mut stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
        let mut buffer = [0u8; 8192];
        let n = stream.read(&mut buffer).unwrap_or(0);
        let result = parse_callback(&String::from_utf8_lossy(&buffer[..n]), state);
        answer(&mut stream, matches!(result, Some(Ok(_))));
        if let Some(result) = result {
            return result;
        }
    }
    Err("Connexion à Spotify expirée. Réessayez.".into())
}

/// Ouvre Spotify dans le navigateur et attend l'accord de l'utilisateur.
pub async fn login(
    client: &str,
    force: bool,
    attempt: u64,
    current: Arc<AtomicU64>,
) -> AppResult<Session> {
    // Avec PKCE, Spotify accepte n'importe quel port local si 8765 est occupé.
    let listener = TcpListener::bind(("127.0.0.1", PORT))
        .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
        .map_err(|e| format!("Connexion locale impossible : {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}/callback");
    let (verifier, state) = (random()?, random()?);
    let url = Url::parse_with_params(
        "https://accounts.spotify.com/authorize",
        [
            ("client_id", client),
            ("response_type", "code"),
            ("redirect_uri", &redirect),
            ("scope", SCOPES),
            ("state", &state),
            ("code_challenge_method", "S256"),
            ("code_challenge", &challenge(&verifier)),
            ("show_dialog", if force { "true" } else { "false" }),
        ],
    )
    .map_err(|e| e.to_string())?;
    tauri_plugin_opener::open_url(url.as_str(), None::<&str>)
        .map_err(|_| "Impossible d’ouvrir le navigateur.".to_string())?;
    let code = tauri::async_runtime::spawn_blocking(move || {
        wait_code(listener, &state, attempt, &current)
    })
    .await
    .map_err(|e| e.to_string())??;

    request_token(&[
        ("grant_type", "authorization_code"),
        ("code", &code),
        ("redirect_uri", &redirect),
        ("client_id", client),
        ("code_verifier", &verifier),
    ])
    .await?
    .ok_or_else(|| "Spotify a refusé la connexion. Vérifiez le Client ID.".into())
}
/// Reprend une connexion mémorisée. None = autorisation retirée ou périmée.
pub async fn resume(client: &str, refresh: &str) -> AppResult<Option<Session>> {
    let session = request_token(&[
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh),
        ("client_id", client),
    ])
    .await?;
    Ok(session.map(|mut s| {
        // Spotify ne renvoie pas toujours un nouveau jeton : l'ancien reste alors valable.
        s.refresh.get_or_insert_with(|| refresh.into());
        s
    }))
}
async fn request_token(params: &[(&str, &str)]) -> AppResult<Option<Session>> {
    let form = Url::parse_with_params("http://localhost", params).map_err(|e| e.to_string())?;
    let r = http()?
        .post("https://accounts.spotify.com/api/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form.query().unwrap_or_default().to_owned())
        .send()
        .await
        .map_err(|_| "Pas de connexion à Spotify.".to_string())?;
    if matches!(r.status().as_u16(), 400 | 401) {
        return Ok(None);
    }
    if !r.status().is_success() {
        return Err(format!(
            "Spotify ne répond pas correctement ({}).",
            r.status()
        ));
    }
    let v: Value = r
        .json()
        .await
        .map_err(|_| "Réponse Spotify illisible.".to_string())?;
    parse_token(&v).map(Some)
}
fn parse_token(v: &Value) -> AppResult<Session> {
    Ok(Session {
        token: v["access_token"]
            .as_str()
            .ok_or("Réponse Spotify incomplète.")?
            .into(),
        expires: Instant::now()
            + Duration::from_secs(v["expires_in"].as_u64().unwrap_or(3600).saturating_sub(60)),
        refresh: v["refresh_token"].as_str().map(String::from),
    })
}

async fn get(client: &reqwest::Client, session: &Session, path: &str) -> AppResult<Value> {
    let r = client
        .get(format!("{API}{path}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| "Pas de connexion à Spotify.".to_string())?;
    match r.status().as_u16() {
        200 => r.json().await.map_err(|_| "Réponse Spotify illisible.".into()),
        401 => Err("La connexion à Spotify a expiré. Reconnectez-vous.".into()),
        403 => Err("Spotify refuse l’accès. Ce compte doit être autorisé pour l’application, et la playlist doit lui appartenir.".into()),
        404 => Err("Spotify ne donne pas accès à cette playlist.".into()),
        429 => Err("Trop de demandes à Spotify. Réessayez dans quelques minutes.".into()),
        s => Err(format!("Erreur Spotify ({s}).")),
    }
}
/// Nom affiché du compte connecté.
pub async fn account_name(session: &Session) -> AppResult<String> {
    let me = get(&http()?, session, "/me").await?;
    Ok(me["display_name"]
        .as_str()
        .or(me["id"].as_str())
        .unwrap_or("Compte Spotify")
        .into())
}
fn parse_playlist(p: &Value, me: &str) -> Option<SpotifyPlaylist> {
    Some(SpotifyPlaylist {
        id: p["id"].as_str()?.into(),
        name: p["name"].as_str().unwrap_or("Sans nom").into(),
        count: p["items"]["total"]
            .as_u64()
            .or(p["tracks"]["total"].as_u64())
            .unwrap_or(0),
        readable: p["owner"]["id"].as_str() == Some(me)
            || p["collaborative"].as_bool() == Some(true),
    })
}
pub async fn playlists(session: &Session) -> AppResult<Vec<SpotifyPlaylist>> {
    let client = http()?;
    let me = get(&client, session, "/me").await?;
    let me = me["id"].as_str().unwrap_or_default();
    let mut result = vec![];
    for offset in (0..10_000).step_by(50) {
        let page = get(
            &client,
            session,
            &format!("/me/playlists?limit=50&offset={offset}"),
        )
        .await?;
        result.extend(
            page["items"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|p| parse_playlist(p, me)),
        );
        if page["next"].is_null() {
            break;
        }
    }
    Ok(result)
}
/// Un morceau de playlist ; None pour les podcasts et titres retirés de Spotify.
fn parse_item(entry: &Value) -> Option<Wanted> {
    let t = if entry["item"].is_object() {
        &entry["item"]
    } else {
        &entry["track"]
    };
    if t["type"].as_str() == Some("episode") {
        return None;
    }
    let title = t["name"].as_str().filter(|s| !s.trim().is_empty())?;
    let artists: Vec<&str> = t["artists"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| a["name"].as_str())
        .collect();
    // « A feat. B » : la comparaison se fait sur l'artiste principal.
    let artist = match artists.split_first() {
        Some((first, [])) => (*first).to_owned(),
        Some((first, rest)) => format!("{first} feat. {}", rest.join(", ")),
        None => String::new(),
    };
    Some(Wanted {
        artist,
        title: title.into(),
        duration: t["duration_ms"]
            .as_f64()
            .filter(|d| *d > 0.0)
            .map(|d| d / 1000.0),
        isrc: t["external_ids"]["isrc"]
            .as_str()
            .unwrap_or_default()
            .into(),
        path: None,
    })
}
pub async fn tracks(session: &Session, id: &str) -> AppResult<Vec<Wanted>> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Playlist Spotify invalide.".into());
    }
    let client = http()?;
    let mut result = vec![];
    for offset in (0..100_000).step_by(100) {
        let page = get(
            &client,
            session,
            &format!("/playlists/{id}/items?limit=100&offset={offset}"),
        )
        .await?;
        result.extend(
            page["items"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(parse_item),
        );
        if page["next"].is_null() {
            break;
        }
    }
    if result.is_empty() {
        return Err("Cette playlist ne contient aucun morceau lisible.".into());
    }
    Ok(result)
}
#[derive(Debug, Serialize)]
pub struct LikedPage {
    pub items: Vec<Wanted>,
    pub total: u64,
    pub next_offset: Option<usize>,
}
fn parse_liked(page: &Value, offset: usize) -> LikedPage {
    LikedPage {
        items: page["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(parse_item)
            .collect(),
        total: page["total"].as_u64().unwrap_or_default(),
        next_offset: page["next"].as_str().map(|_| offset + 50),
    }
}
pub async fn liked(session: &Session, offset: usize) -> AppResult<LikedPage> {
    if offset > 100_000 {
        return Err("Trop de titres Spotify.".into());
    }
    let page = get(
        &http()?,
        session,
        &format!("/me/tracks?limit=50&offset={offset}"),
    )
    .await?;
    Ok(parse_liked(&page, offset))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn saved_tracks_pagination_and_unavailable_items() {
        let page = parse_liked(
            &json!({"total":51,"next":"https://api.spotify.com/v1/me/tracks?offset=50","items":[{"track":{"name":"Original","artists":[{"name":"Studio"}],"duration_ms":1000}},{"track":null}]}),
            0,
        );
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.total, 51);
        assert_eq!(page.next_offset, Some(50));
        assert_eq!(page.items[0].duration, Some(1.0));
        assert!(page.items[0].path.is_none());
        assert_eq!(
            parse_liked(&json!({"next":null,"items":[]}), 50).next_offset,
            None
        );
    }
    #[test]
    fn own_client_id_and_remembered_connection() {
        assert_eq!(client_id("abc").as_deref(), Some("abc"));
        let s = parse_token(&json!({"access_token":"a","expires_in":3600,"refresh_token":"r"}))
            .unwrap();
        assert!(s.valid());
        assert_eq!(s.refresh.as_deref(), Some("r"));
        assert!(parse_token(&json!({"error":"x"})).is_err());
    }
    #[test]
    fn pkce_matches_rfc7636() {
        assert_eq!(
            challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
        assert_eq!(random().unwrap().len(), 43);
    }
    #[test]
    fn callback_requires_matching_state() {
        let r = |p: &str| format!("GET {p} HTTP/1.1\r\nHost: x\r\n\r\n");
        assert_eq!(
            parse_callback(&r("/callback?code=a%2Fb&state=s"), "s"),
            Some(Ok("a/b".into()))
        );
        assert!(parse_callback(&r("/callback?code=a&state=autre"), "s").is_none());
        assert!(parse_callback(&r("/favicon.ico"), "s").is_none());
        assert!(
            parse_callback(&r("/callback?error=access_denied&state=s"), "s")
                .unwrap()
                .is_err()
        );
    }
    #[test]
    fn local_callback_and_cancel() {
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let addr = l.local_addr().unwrap();
        let h = std::thread::spawn(move || wait_code(l, "s", 1, &AtomicU64::new(1)));
        let mut s = TcpStream::connect(addr).unwrap();
        s.write_all(b"GET /callback?code=abc&state=s HTTP/1.1\r\n\r\n")
            .unwrap();
        let mut page = String::new();
        s.read_to_string(&mut page).unwrap();
        assert!(page.contains("Connexion réussie"));
        assert_eq!(h.join().unwrap().unwrap(), "abc");
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        assert!(wait_code(l, "s", 1, &AtomicU64::new(2)).is_err());
    }
    #[test]
    fn items_become_wanted_tracks() {
        let w = parse_item(&json!({"item":{"type":"track","name":"Halo","artists":[{"name":"A"},{"name":"B"}],"duration_ms":261640,"external_ids":{"isrc":"X1"}}})).unwrap();
        assert_eq!(
            (w.artist.as_str(), w.duration, w.isrc.as_str()),
            ("A feat. B", Some(261.64), "X1")
        );
        assert!(parse_item(&json!({"item":null,"track":null})).is_none());
        assert!(parse_item(&json!({"item":{"type":"episode","name":"Podcast"}})).is_none());
        assert!(parse_item(&json!({"track":{"name":"Ancien","artists":[]}})).is_some());
    }
    #[test]
    fn only_own_or_collaborative_playlists_are_readable() {
        let p = |owner: &str, c: bool| json!({"id":"1","name":"n","owner":{"id":owner},"collaborative":c,"items":{"total":3}});
        assert!(parse_playlist(&p("moi", false), "moi").unwrap().readable);
        assert!(parse_playlist(&p("x", true), "moi").unwrap().readable);
        let other = parse_playlist(&p("x", false), "moi").unwrap();
        assert!(!other.readable && other.count == 3);
    }
}
