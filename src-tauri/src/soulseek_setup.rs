//! User-triggered provisioning of the separate, unmodified slskd release.
use crate::{models::AppResult, soulseek};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    io::Write,
    net::TcpStream,
    path::{Path, PathBuf},
    time::Duration,
};

pub const ADDRESS: &str = "http://127.0.0.1:5030";

fn keyfile(base: &Path) -> PathBuf {
    base.join("DJLibraryAssistant-slskd/automatique/cle-api.txt")
}
/// Vrai si le connecteur installé par l'application répond sur ce PC.
pub fn running(base: &Path) -> bool {
    keyfile(base).is_file()
        && TcpStream::connect_timeout(&([127, 0, 0, 1], 5030).into(), Duration::from_millis(300))
            .is_ok()
}
/// Arrête le connecteur installé par l'application. Un slskd configuré à la main n'est pas touché :
/// il refuse le mot de passe, propre à notre installation.
pub async fn stop(base: &Path, address: &str) -> AppResult<()> {
    let Ok(key) = std::fs::read_to_string(keyfile(base)) else {
        return Ok(());
    };
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(1))
        .timeout(Duration::from_secs(3))
        .build()
        .map_err(|e| e.to_string())?;
    // slskd n'accepte l'arrêt qu'avec une session : la clé API ne suffit pas.
    let Ok(response) = client
        .post(format!("{address}/api/v0/session"))
        .json(&json!({"username":"djassistant","password":key.trim()}))
        .send()
        .await
    else {
        return Ok(()); // Déjà arrêté.
    };
    let session: serde_json::Value = response.json().await.unwrap_or_default();
    let token = session["token"]
        .as_str()
        .ok_or("Le connecteur Soulseek refuse l’arrêt automatique.")?;
    client
        .delete(format!("{address}/api/v0/application"))
        .bearer_auth(token)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| "Le connecteur Soulseek n’a pas pu être arrêté.".to_string())?;
    for _ in 0..20 {
        if client.get(address).send().await.is_err() {
            return Ok(());
        }
        tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(250)))
            .await
            .ok();
    }
    Err("Le connecteur Soulseek met trop de temps à s’arrêter.".into())
}

pub async fn automatic(
    service: &soulseek::Shared,
    base: &Path,
    username: String,
    password: String,
) -> AppResult<serde_json::Value> {
    let root = base.join("DJLibraryAssistant-slskd");
    let data = root.join("automatique");
    let downloads = root.join("downloads");
    std::fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&downloads).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(data.join("incomplets")).map_err(|e| e.to_string())?;
    let keyfile = data.join("cle-api.txt");
    if let Ok(key) = std::fs::read_to_string(&keyfile)
        && let Ok(server) = soulseek::connect(service, ADDRESS, key.trim(), &downloads).await
    {
        let logged = server["isLoggedIn"].as_bool() == Some(true);
        if logged || username.trim().is_empty() || password.is_empty() {
            return Ok(json!({"server":server,"downloadRoot":downloads}));
        }
        // Compte refusé la dernière fois : le connecteur doit redémarrer avec les nouveaux identifiants.
        soulseek::disconnect(service)?;
        stop(base, ADDRESS).await?;
    }
    if username.trim().is_empty() || password.is_empty() {
        return Err("Renseignez votre identifiant et votre mot de passe Soulseek pour démarrer le connecteur.".into());
    }
    let binary = root.join("0.26.2").join("slskd.exe");
    if !binary.is_file() {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(180))
            .build()
            .map_err(|e| e.to_string())?;
        let mut response = client
            .get("https://github.com/slskd/slskd/releases/download/0.26.2/slskd-0.26.2-win-x64.zip")
            .send()
            .await
            .map_err(|_| "Impossible de télécharger slskd depuis GitHub.".to_string())?
            .error_for_status()
            .map_err(|_| "Publication slskd indisponible sur GitHub.".to_string())?;
        let mut archive = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
            if archive.len() + chunk.len() > 64 * 1024 * 1024 {
                return Err("Archive slskd trop volumineuse.".into());
            }
            archive.extend_from_slice(&chunk);
        }
        let digest = format!("{:x}", Sha256::digest(&archive));
        if digest != "ffe186ecbedce15bf19b6a690c6213c669f34acc793ef53aa92390a5cd9c48f0" {
            return Err(
                "L’empreinte officielle slskd ne correspond pas. Installation arrêtée.".into(),
            );
        }
        let destination = root.join("0.26.2");
        let install = destination.clone();
        tauri::async_runtime::spawn_blocking(move || -> AppResult<()> {
            let stage = install
                .with_file_name(format!("installation-{}", crate::organizer::unique_token()));
            std::fs::create_dir(&stage).map_err(|e| e.to_string())?;
            let mut zip =
                zip::ZipArchive::new(std::io::Cursor::new(archive)).map_err(|e| e.to_string())?;
            let mut total = 0u64;
            for i in 0..zip.len() {
                let mut file = zip.by_index(i).map_err(|e| e.to_string())?;
                let relative = file.enclosed_name().ok_or("Chemin slskd invalide")?;
                if file.is_symlink() || relative.to_string_lossy().contains(':') {
                    return Err("Archive slskd non sûre.".into());
                }
                total = total.checked_add(file.size()).ok_or("Archive excessive")?;
                if total > 300 * 1024 * 1024 {
                    return Err("Archive slskd excessive.".into());
                }
                let path = stage.join(relative);
                if file.is_dir() {
                    std::fs::create_dir_all(path).map_err(|e| e.to_string())?;
                } else {
                    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
                    let mut out = std::fs::OpenOptions::new()
                        .create_new(true)
                        .write(true)
                        .open(path)
                        .map_err(|e| e.to_string())?;
                    std::io::copy(&mut file, &mut out).map_err(|e| e.to_string())?;
                    out.flush().map_err(|e| e.to_string())?;
                }
            }
            if !stage.join("slskd.exe").is_file() {
                return Err("Exécutable slskd absent de la publication.".into());
            }
            std::fs::rename(stage, install)
                .map_err(|e| format!("Installation slskd incomplète : {e}"))?;
            Ok(())
        })
        .await
        .map_err(|e| e.to_string())??;
    }
    let mut random = [0u8; 32];
    getrandom::fill(&mut random).map_err(|e| e.to_string())?;
    let key = random
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let quoted = |p: &Path| format!("'{}'", p.to_string_lossy().replace('\'', "''"));
    let config = format!(
        "flags:\n  no_version_check: true\nweb:\n  port: 5030\n  ip_address: 127.0.0.1\n  https:\n    disabled: true\n  authentication:\n    username: djassistant\n    password: '{key}'\n    api_keys:\n      djassistant:\n        key: '{key}'\n        role: administrator\n        cidr: 127.0.0.1/32\ndirectories:\n  downloads: {}\n  incomplete: {}\n",
        quoted(&downloads),
        quoted(&data.join("incomplets"))
    );
    let configfile = data.join("slskd.yml");
    std::fs::write(&configfile, config).map_err(|e| e.to_string())?;
    std::fs::write(&keyfile, &key).map_err(|e| e.to_string())?;
    let mut child = std::process::Command::new(&binary);
    child
        .args([
            "--app-dir",
            data.to_str().ok_or("Chemin invalide")?,
            "--config",
            configfile.to_str().ok_or("Chemin invalide")?,
        ])
        .env("SLSKD_SLSK_USERNAME", username.trim())
        .env("SLSKD_SLSK_PASSWORD", password)
        .current_dir(binary.parent().unwrap())
        .stdin(std::process::Stdio::null())
        .stdout(
            std::fs::File::create(data.join("demarrage.log"))
                .map_err(|e| format!("Impossible de créer le journal de démarrage : {e}"))?,
        )
        .stderr(
            std::fs::File::create(data.join("demarrage-erreur.log"))
                .map_err(|e| format!("Impossible de créer le journal d’erreur : {e}"))?,
        );
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        child.creation_flags(0x08000000);
    }
    let mut child = child
        .spawn()
        .map_err(|_| "Impossible de démarrer slskd.".to_string())?;
    for _ in 0..45 {
        if let Some(exit) = child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!(
                "slskd s’est arrêté (code {:?}). Le diagnostic est enregistré dans {} et demarrage-erreur.log.",
                exit.code(),
                data.join("demarrage.log").display()
            ));
        }
        if let Ok(server) = soulseek::connect(service, ADDRESS, &key, &downloads).await {
            return Ok(json!({"server":server,"downloadRoot":downloads}));
        }
        tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_secs(1)))
            .await
            .ok();
    }
    Err("Le démarrage prend trop de temps. Réessayez dans quelques instants ; consultez les journaux slskd si nécessaire.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stop_opens_a_session_then_shuts_down() {
        use std::io::Read;
        let directory = tempfile::tempdir().unwrap();
        let base = directory.path();
        let run = |address: &str| tauri::async_runtime::block_on(stop(base, address));
        // Sans installation, il n'y a rien à arrêter.
        assert!(run("http://127.0.0.1:1").is_ok());
        std::fs::create_dir_all(keyfile(base).parent().unwrap()).unwrap();
        std::fs::write(keyfile(base), "secret").unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let mut seen = vec![];
            for body in [r#"{"token":"jeton"}"#, ""] {
                let (mut s, _) = listener.accept().unwrap();
                s.set_read_timeout(Some(Duration::from_millis(300)))
                    .unwrap();
                let (mut request, mut buffer) = (vec![], [0u8; 2048]);
                while let Ok(n) = s.read(&mut buffer) {
                    if n == 0 {
                        break;
                    }
                    request.extend_from_slice(&buffer[..n]);
                }
                write!(
                    s,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
                seen.push(String::from_utf8_lossy(&request).to_lowercase());
            }
            seen
        });
        run(&address).unwrap();
        let seen = server.join().unwrap();
        assert!(seen[0].starts_with("post /api/v0/session"));
        assert!(seen[0].contains(r#""password":"secret""#));
        assert!(seen[1].starts_with("delete /api/v0/application"));
        assert!(seen[1].contains("authorization: bearer jeton"));
    }
    #[test]
    fn creates_incomplete_directory_before_starting_slskd() {
        let directory = tempfile::tempdir().unwrap();
        let service = std::sync::Arc::new(std::sync::Mutex::new(soulseek::Service::default()));
        let _ = tauri::async_runtime::block_on(automatic(
            &service,
            directory.path(),
            String::new(),
            String::new(),
        ));
        assert!(
            directory
                .path()
                .join("DJLibraryAssistant-slskd/automatique/incomplets")
                .is_dir(),
            "slskd requires every configured directory to exist before startup"
        );
    }
    #[test]
    fn no_installation_or_credential_file_without_account() {
        let directory = tempfile::tempdir().unwrap();
        let service = std::sync::Arc::new(std::sync::Mutex::new(soulseek::Service::default()));
        let result = tauri::async_runtime::block_on(automatic(
            &service,
            directory.path(),
            String::new(),
            String::new(),
        ));
        assert!(result.is_err());
        assert!(
            !directory
                .path()
                .join("DJLibraryAssistant-slskd/0.26.2/slskd.exe")
                .exists()
        );
        assert!(
            !directory
                .path()
                .join("DJLibraryAssistant-slskd/automatique/slskd.yml")
                .exists()
        );
        assert!(!soulseek::status(&service).configured);
    }
}
