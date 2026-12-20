//! Optional metadata suggestions. No account, audio, persistent query log or API key.
use crate::models::{AppResult, Wanted};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashSet, VecDeque},
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

#[derive(Clone, Debug, Serialize)]
pub struct Suggestion {
    pub id: String,
    #[serde(flatten)]
    pub wanted: Wanted,
    pub detail: String,
}
struct Cache {
    next: Instant,
    items: VecDeque<(String, Instant, Vec<Suggestion>)>,
}
impl Default for Cache {
    fn default() -> Self {
        Self {
            next: Instant::now(),
            items: VecDeque::new(),
        }
    }
}
impl Cache {
    fn reserve(&mut self, now: Instant) -> AppResult<Duration> {
        let wait = self.next.saturating_duration_since(now);
        if wait > Duration::from_millis(6400) {
            return Err("Le catalogue est occupé. Réessayez dans quelques secondes.".into());
        }
        if wait.is_zero() {
            self.next = now + Duration::from_millis(3200);
        }
        Ok(wait)
    }
    fn get(&self, key: &str) -> Option<Vec<Suggestion>> {
        self.items
            .iter()
            .find(|(k, t, _)| k == key && t.elapsed() < Duration::from_secs(900))
            .map(|(_, _, s)| s.clone())
    }
}
static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();
static GENERATION: AtomicU64 = AtomicU64::new(0);
pub fn cancel() {
    GENERATION.fetch_add(1, Ordering::SeqCst);
}
fn cache() -> &'static Mutex<Cache> {
    CACHE.get_or_init(|| Mutex::new(Cache::default()))
}

fn field(name: &str, value: &str) -> Option<String> {
    let tokens: Vec<String> = value
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .take(8)
        .map(|s| {
            let s = s.to_lowercase();
            match s.chars().count() {
                0..=3 => format!("{s}*"),
                4..=6 => format!("({s}* OR {s}~1)"),
                _ => format!("({s}* OR {s}~2)"),
            }
        })
        .collect();
    (!tokens.is_empty()).then(|| format!("{name}:({})", tokens.join(" AND ")))
}
fn query(artist: &str, title: &str) -> AppResult<Option<String>> {
    if artist.chars().count() > 200 || title.chars().count() > 200 {
        return Err("Les suggestions acceptent jusqu’à 200 caractères par champ. La saisie libre reste disponible.".into());
    }
    if artist.chars().filter(|c| c.is_alphanumeric()).count()
        + title.chars().filter(|c| c.is_alphanumeric()).count()
        < 3
    {
        return Ok(None);
    }
    let parts: Vec<String> = [field("artist", artist), field("recording", title)]
        .into_iter()
        .flatten()
        .collect();
    Ok((!parts.is_empty()).then(|| parts.join(" AND ")))
}
fn parse(value: &Value) -> Vec<Suggestion> {
    let mut seen = HashSet::new();
    value["recordings"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            let title = r["title"].as_str()?.trim();
            let artist: String = r["artist-credit"]
                .as_array()?
                .iter()
                .map(|a| {
                    format!(
                        "{}{}",
                        a["name"]
                            .as_str()
                            .or(a["artist"]["name"].as_str())
                            .unwrap_or_default(),
                        a["joinphrase"].as_str().unwrap_or_default()
                    )
                })
                .collect();
            let artist = artist.trim();
            if title.is_empty()
                || artist.is_empty()
                || !seen.insert((artist.to_lowercase(), title.to_lowercase()))
            {
                return None;
            }
            Some(Suggestion {
                id: r["id"].as_str()?.into(),
                wanted: Wanted {
                    artist: artist.into(),
                    title: title.into(),
                    duration: r["length"]
                        .as_u64()
                        .filter(|n| *n > 0 && *n < 86_400_000)
                        .map(|n| n as f64 / 1000.0),
                    isrc: r["isrcs"][0].as_str().unwrap_or_default().into(),
                    path: None,
                },
                detail: format!(
                    "MusicBrainz · {}",
                    r["disambiguation"].as_str().unwrap_or("Catalogue musical")
                ),
            })
        })
        .take(8)
        .collect()
}
fn parse_apple(value: &Value) -> Vec<Suggestion> {
    let mut seen = HashSet::new();
    value["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            if r["kind"].as_str() != Some("song") {
                return None;
            }
            let artist = r["artistName"].as_str()?.trim();
            let title = r["trackName"].as_str()?.trim();
            if artist.is_empty()
                || title.is_empty()
                || !seen.insert((artist.to_lowercase(), title.to_lowercase()))
            {
                return None;
            }
            Some(Suggestion {
                id: format!("itunes:{}", r["trackId"].as_u64()?),
                wanted: Wanted {
                    artist: artist.into(),
                    title: title.into(),
                    duration: r["trackTimeMillis"]
                        .as_u64()
                        .filter(|n| *n > 0 && *n < 86_400_000)
                        .map(|n| n as f64 / 1000.0),
                    isrc: String::new(),
                    path: None,
                },
                detail: format!(
                    "Apple/iTunes · {}",
                    r["collectionName"].as_str().unwrap_or("Catalogue musical")
                ),
            })
        })
        .take(8)
        .collect()
}
async fn fetch(client: &reqwest::Client, url: reqwest::Url) -> AppResult<Value> {
    let mut response = client.get(url).send().await.map_err(|_| {
        "Suggestions indisponibles : vérifiez Internet, ou continuez la saisie libre.".to_string()
    })?;
    if !response.status().is_success() {
        return Err(
            "Le catalogue ne répond pas. Vous pouvez ajouter le titre manuellement.".into(),
        );
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Réponse du catalogue interrompue.".to_string())?
    {
        if bytes.len() + chunk.len() > 2 * 1024 * 1024 {
            return Err("Réponse du catalogue trop volumineuse.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "Réponse du catalogue illisible.".into())
}
pub async fn search(artist: String, title: String) -> AppResult<Vec<Suggestion>> {
    let Some(query) = query(&artist, &title)? else {
        return Ok(vec![]);
    };
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    {
        let c = cache().lock().map_err(|e| e.to_string())?;
        if let Some(items) = c.get(&query) {
            return Ok(items);
        }
    }
    loop {
        if GENERATION.load(Ordering::SeqCst) != generation {
            return Err("Recherche remplacée par une nouvelle saisie.".into());
        }
        let wait = cache()
            .lock()
            .map_err(|e| e.to_string())?
            .reserve(Instant::now())?;
        if wait.is_zero() {
            break;
        }
        tauri::async_runtime::spawn_blocking(move || std::thread::sleep(wait))
            .await
            .map_err(|e| e.to_string())?;
    }
    let client = reqwest::Client::builder()
        .user_agent(concat!(
            "DJLibraryAssistant/",
            env!("CARGO_PKG_VERSION"),
            " ( https://github.com/Dexctor/dj-library-assistant-releases )"
        ))
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;
    let term = format!("{} {}", artist.trim(), title.trim());
    let apple_url = reqwest::Url::parse_with_params(
        "https://itunes.apple.com/search",
        &[
            ("term", term.trim()),
            ("media", "music"),
            ("entity", "song"),
            ("country", "FR"),
            ("limit", "25"),
        ],
    )
    .map_err(|e| e.to_string())?;
    let apple = fetch(&client, apple_url).await.map(|v| parse_apple(&v));
    let result = if let Ok(ref items) = apple
        && !items.is_empty()
    {
        items.clone()
    } else {
        let url = reqwest::Url::parse_with_params(
            "https://musicbrainz.org/ws/2/recording/",
            &[("query", query.as_str()), ("fmt", "json"), ("limit", "25")],
        )
        .map_err(|e| e.to_string())?;
        match fetch(&client, url).await {
            Ok(v) => parse(&v),
            Err(e) => {
                if let Ok(items) = apple {
                    items
                } else {
                    cache().lock().map_err(|e| e.to_string())?.next =
                        Instant::now() + Duration::from_secs(15);
                    return Err(e);
                }
            }
        }
    };
    let mut c = cache().lock().map_err(|e| e.to_string())?;
    if c.items.len() >= 32 {
        c.items.pop_front();
    }
    c.items.push_back((query, Instant::now(), result.clone()));
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn apple_metadata_excludes_media_urls_and_duplicates() {
        let r = json!({"kind":"song","trackId":123,"artistName":"Studio","trackName":"Original","trackTimeMillis":248000,"previewUrl":"https://invalid.test/audio","artworkUrl100":"https://invalid.test/image","collectionName":"Album"});
        let items = parse_apple(
            &json!({"results":[r.clone(),r,{"kind":"music-video"},{"kind":"song","trackId":9,"artistName":"Studio","trackName":"Original (Remix)"}]}),
        );
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].wanted.duration, Some(248.0));
        assert_eq!(items[1].wanted.title, "Original (Remix)");
        assert!(
            !serde_json::to_string(&items)
                .unwrap()
                .contains("invalid.test")
        );
    }
    #[test]
    fn prefixes_typos_and_reserved_query_characters() {
        let q = query("Daf Punk", "Get Lcky").unwrap().unwrap();
        assert!(q.contains("daf*"));
        assert!(q.contains("lcky~1"));
        assert!(q.contains("artist:"));
        assert!(q.contains("recording:"));
        assert!(
            !query("x OR (artist:*)", "a/b")
                .unwrap()
                .unwrap()
                .contains("artist:*")
        );
        assert!(query("a", "b").unwrap().is_none());
        assert!(query(&"a".repeat(201), "").is_err());
    }
    #[test]
    fn metadata_deduplicates_and_preserves_credit_and_duration() {
        let r = json!({"id":"a","title":"Titre","length":123456,"isrcs":["XX1"],"artist-credit":[{"name":"Artiste","joinphrase":" feat. "},{"artist":{"name":"Invité"}}]});
        let result = parse(&json!({"recordings":[r.clone(),r,{"title":"Incomplet"}]}));
        assert_eq!(result.len(), 1);
        assert_eq!(result[0].wanted.artist, "Artiste feat. Invité");
        assert_eq!(result[0].wanted.duration, Some(123.456));
        assert!(result[0].wanted.path.is_none());
    }
    #[test]
    fn rate_limit_cache_and_backoff() {
        let mut c = Cache::default();
        let now = Instant::now();
        c.next = now;
        assert_eq!(c.reserve(now).unwrap(), Duration::ZERO);
        assert_eq!(c.reserve(now).unwrap(), Duration::from_millis(3200));
        c.next = now + Duration::from_secs(15);
        assert!(c.reserve(now).is_err());
        c.items.push_back(("hit".into(), Instant::now(), vec![]));
        assert!(c.get("hit").is_some());
        assert!(c.get("miss").is_none());
    }
}
