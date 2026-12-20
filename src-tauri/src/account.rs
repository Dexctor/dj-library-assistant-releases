//! Profil local (prénom, dossier surveillé, comptes liés). Aucun serveur : tout reste sur ce PC.
//!
//! Le jeton Spotify n'est pas dans ce fichier mais dans le Gestionnaire d'identification Windows.
use crate::models::AppResult;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub name: String,
    pub watch: bool,
    pub folder: String,
    pub spotify_client_id: String,
    pub spotify_name: String,
}
#[derive(Debug, Clone, Serialize)]
pub struct Account {
    pub profile: Profile,
    pub spotify_ready: bool,
    pub spotify_linked: bool,
    pub soulseek_running: bool,
}

pub fn load(dir: &Path) -> Profile {
    std::fs::read_to_string(dir.join("profil.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}
pub fn save(dir: &Path, profile: &Profile) -> AppResult<()> {
    let tmp = dir.join("profil.json.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(profile).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("profil.json")).map_err(|e| e.to_string())
}
pub fn clean_name(name: &str) -> AppResult<String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 60 || name.chars().any(char::is_control) {
        return Err("Choisissez un nom de 1 à 60 caractères.".into());
    }
    Ok(name.into())
}
/// Le Client ID d'une application Spotify : 32 caractères hexadécimaux (ce n'est pas un secret).
pub fn clean_client_id(id: &str) -> AppResult<String> {
    let id = id.trim();
    if id.len() != 32 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Ce Client ID n’a pas le bon format : il contient 32 caractères (chiffres et lettres de a à f).".into());
    }
    Ok(id.to_ascii_lowercase())
}

fn credential() -> AppResult<keyring::Entry> {
    keyring::Entry::new("DJ Library Assistant", "spotify").map_err(|e| e.to_string())
}
pub fn spotify_token() -> Option<String> {
    credential().ok()?.get_password().ok()
}
pub fn store_spotify_token(token: &str) -> AppResult<()> {
    credential()?
        .set_password(token)
        .map_err(|_| "Windows n’a pas pu mémoriser la connexion Spotify.".into())
}
pub fn forget_spotify_token() -> AppResult<()> {
    match credential()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Windows n’a pas pu oublier la connexion Spotify.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn profile_roundtrip_and_validation() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(load(d.path()), Profile::default());
        let p = Profile {
            name: clean_name("  DJ Été ").unwrap(),
            watch: true,
            ..Default::default()
        };
        save(d.path(), &p).unwrap();
        assert_eq!(load(d.path()), p);
        assert_eq!(p.name, "DJ Été");
        assert!(clean_name("  ").is_err());
        assert!(clean_name("a\nb").is_err());
        assert!(clean_client_id("trop court").is_err());
        assert!(clean_client_id(" 0123456789ABCDEF0123456789abcdef ").is_ok());
        // Un fichier abîmé ne doit pas empêcher l'application de démarrer.
        std::fs::write(d.path().join("profil.json"), "{").unwrap();
        assert_eq!(load(d.path()), Profile::default());
    }
}
