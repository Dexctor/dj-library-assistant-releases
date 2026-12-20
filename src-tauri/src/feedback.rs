//! Remarques envoyées par l'utilisateur vers un dépôt GitHub privé (issues).
//!
//! Le jeton (fine-grained, « Issues : lecture/écriture » sur ce seul dépôt) est
//! injecté à la compilation via `DJLA_FEEDBACK_TOKEN` : il n'est jamais dans le code.
//! Les remarques sont d'abord enregistrées localement, puis envoyées ; celles qui
//! échouent (hors ligne) sont renvoyées au lancement suivant.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Duration;

const REPO: &str = "Dexctor/dj-library-assistant-remarques";
const TOKEN: Option<&str> = option_env!("DJLA_FEEDBACK_TOKEN");
const LABEL: &str = "remarque";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub id: u64,
    pub kind: String,
    pub message: String,
    pub created_at: String,
    pub sent: bool,
    pub issue: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub configured: bool,
    pub owner: bool,
    pub notes: Vec<Note>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Received {
    pub number: u64,
    pub title: String,
    pub body: String,
    pub created_at: String,
    pub url: String,
}

fn store(dir: &Path) -> PathBuf {
    dir.join("remarques.json")
}

/// Ta copie de l'application : présence du fichier `proprietaire.txt` dans le dossier de données.
pub fn is_owner(dir: &Path) -> bool {
    dir.join("proprietaire.txt").is_file()
}

pub fn load(dir: &Path) -> Vec<Note> {
    std::fs::read_to_string(store(dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(dir: &Path, notes: &[Note]) -> Result<(), String> {
    let tmp = dir.join("remarques.json.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(notes).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, store(dir)).map_err(|e| e.to_string())
}

pub fn status(dir: &Path) -> Status {
    let mut notes = load(dir);
    notes.reverse();
    Status {
        configured: TOKEN.is_some(),
        owner: is_owner(dir),
        notes,
    }
}

/// Enregistre localement une nouvelle remarque et renvoie son identifiant.
pub fn add(dir: &Path, kind: &str, message: &str) -> Result<u64, String> {
    let message = message.trim();
    if message.is_empty() {
        return Err("Écris ta remarque avant de l’envoyer.".into());
    }
    if message.chars().count() > 5000 {
        return Err("Remarque trop longue (5 000 caractères maximum).".into());
    }
    let mut notes = load(dir);
    let id = notes.iter().map(|n| n.id).max().unwrap_or(0) + 1;
    notes.push(Note {
        id,
        kind: kind.into(),
        message: message.into(),
        created_at: now(),
        sent: false,
        issue: None,
    });
    save(dir, &notes)?;
    Ok(id)
}

fn now() -> String {
    // Horodatage lisible sans dépendance supplémentaire : secondes Unix converties côté interface.
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default()
}

fn client() -> Result<(reqwest::Client, &'static str), String> {
    let token = TOKEN.ok_or("Envoi non configuré dans cette version.")?;
    let c = reqwest::Client::builder()
        .user_agent("dj-library-assistant")
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    Ok((c, token))
}

fn kind_label(kind: &str) -> &'static str {
    match kind {
        "bug" => "🐞 Problème",
        "idee" => "💡 Idée",
        _ => "💬 Remarque",
    }
}

/// Envoie toutes les remarques en attente. Renvoie le nombre envoyé.
pub async fn flush(dir: PathBuf, version: String) -> Result<usize, String> {
    let (client, token) = client()?;
    let mut notes = load(&dir);
    let mut author = crate::account::load(&dir).name;
    if author.is_empty() {
        author = "Sans nom".into();
    }
    let mut sent = 0;
    let mut last_error = None;
    for n in notes.iter_mut().filter(|n| !n.sent) {
        let first_line: String = n
            .message
            .lines()
            .next()
            .unwrap_or("")
            .chars()
            .take(60)
            .collect();
        let body = format!(
            "{}\n\n---\nDe : {} · Type : {} · Version {} · {}",
            n.message,
            author,
            kind_label(&n.kind),
            version,
            std::env::consts::OS
        );
        let res = client
            .post(format!("https://api.github.com/repos/{REPO}/issues"))
            .bearer_auth(token)
            .header("Accept", "application/vnd.github+json")
            .json(&serde_json::json!({
                "title": format!("{} — {}", kind_label(&n.kind), first_line),
                "body": body,
                "labels": [LABEL],
            }))
            .send()
            .await;
        match res {
            Ok(r) if r.status().is_success() => {
                let v: serde_json::Value = r.json().await.unwrap_or_default();
                n.sent = true;
                n.issue = v["number"].as_u64();
                sent += 1;
            }
            Ok(r) => last_error = Some(format!("GitHub a refusé l’envoi ({}).", r.status())),
            Err(_) => {
                last_error =
                    Some("Pas de connexion : la remarque partira au prochain lancement.".into());
                break;
            }
        }
    }
    save(&dir, &notes)?;
    match last_error {
        Some(e) if sent == 0 => Err(e),
        _ => Ok(sent),
    }
}

/// Remarques reçues (ouvertes), pour ta copie de l'application.
pub async fn received() -> Result<Vec<Received>, String> {
    let (client, token) = client()?;
    let r = client
        .get(format!(
            "https://api.github.com/repos/{REPO}/issues?state=open&labels={LABEL}&per_page=100"
        ))
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "Pas de connexion à GitHub.".to_string())?;
    if !r.status().is_success() {
        return Err(format!("GitHub a refusé la lecture ({}).", r.status()));
    }
    let items: Vec<serde_json::Value> = r.json().await.map_err(|e| e.to_string())?;
    Ok(items
        .into_iter()
        .filter(|i| i.get("pull_request").is_none())
        .map(|i| Received {
            number: i["number"].as_u64().unwrap_or(0),
            title: i["title"].as_str().unwrap_or("").into(),
            body: i["body"].as_str().unwrap_or("").into(),
            created_at: i["created_at"].as_str().unwrap_or("").into(),
            url: i["html_url"].as_str().unwrap_or("").into(),
        })
        .collect())
}

/// Marque une remarque reçue comme traitée (ferme l'issue).
pub async fn close(number: u64) -> Result<(), String> {
    let (client, token) = client()?;
    let r = client
        .patch(format!(
            "https://api.github.com/repos/{REPO}/issues/{number}"
        ))
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .json(&serde_json::json!({ "state": "closed" }))
        .send()
        .await
        .map_err(|_| "Pas de connexion à GitHub.".to_string())?;
    if r.status().is_success() {
        Ok(())
    } else {
        Err(format!("GitHub a refusé ({}).", r.status()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn notes_are_stored_locally() {
        let d = tempfile::tempdir().unwrap();
        assert!(add(d.path(), "idee", "   ").is_err());
        assert_eq!(add(d.path(), "idee", "Ajouter le BPM").unwrap(), 1);
        assert_eq!(add(d.path(), "bug", "Plante au scan").unwrap(), 2);
        let s = status(d.path());
        assert_eq!(s.notes.len(), 2);
        assert_eq!(s.notes[0].message, "Plante au scan");
        assert!(!s.notes[0].sent);
        assert!(!s.owner);
    }
}
