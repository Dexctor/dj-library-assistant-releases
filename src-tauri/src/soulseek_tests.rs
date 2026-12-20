use super::*;
use std::{
    io::{Read, Write},
    net::TcpListener,
};

struct MockApi {
    address: String,
    stop: Arc<AtomicBool>,
    requests: Arc<Mutex<Vec<String>>>,
    thread: Option<std::thread::JoinHandle<()>>,
}
impl Drop for MockApi {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}
fn mock(root: PathBuf, sample: Vec<u8>) -> MockApi {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let stop = Arc::new(AtomicBool::new(false));
    let shutdown = stop.clone();
    let requests = Arc::new(Mutex::new(Vec::new()));
    let history = requests.clone();
    let thread = std::thread::spawn(move || {
        let mut transfers = vec![];
        while !shutdown.load(Ordering::Relaxed) {
            let Ok((mut stream, _)) = listener.accept() else {
                std::thread::sleep(Duration::from_millis(10));
                continue;
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(2)))
                .unwrap();
            let mut bytes = vec![];
            let mut buffer = [0; 4096];
            let mut end = 0;
            let mut length = 0;
            while let Ok(n) = stream.read(&mut buffer) {
                if n == 0 {
                    break;
                }
                bytes.extend_from_slice(&buffer[..n]);
                if let Some(i) = bytes.windows(4).position(|w| w == b"\r\n\r\n") {
                    end = i + 4;
                    let headers = String::from_utf8_lossy(&bytes[..i]);
                    length = headers
                        .lines()
                        .find_map(|s| {
                            s.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .and_then(|n| n.trim().parse::<usize>().ok())
                        })
                        .unwrap_or(0);
                }
                if end > 0 && bytes.len() >= end + length {
                    break;
                }
            }
            if end == 0 {
                continue;
            }
            let headers = String::from_utf8_lossy(&bytes[..end]);
            let route = headers
                .lines()
                .next()
                .unwrap()
                .split_whitespace()
                .take(2)
                .collect::<Vec<_>>()
                .join(" ");
            history.lock().unwrap().push(route.clone());
            let input: Value =
                serde_json::from_slice(&bytes[end..end + length]).unwrap_or(Value::Null);
            let mut code = 200;
            let value = if !headers
                .to_ascii_lowercase()
                .contains("x-api-key: local-contract-test-api-key")
            {
                code = 401;
                json!({})
            } else if route == "GET /api/v0/server" {
                json!({"isConnected":true,"isLoggedIn":true,"username":"synthetic-peer"})
            } else if route == "POST /api/v0/searches" {
                assert_eq!(input["searchText"], "Studio Original");
                json!({"id":"11111111-1111-4111-8111-111111111111"})
            } else if route.ends_with("/responses") {
                json!([{"username":"synthetic-peer","hasFreeUploadSlot":true,"queueLength":0,"files":[{"filename":"Music\\Studio - Original.wav","size":sample.len(),"length":1,"bitRate":705}]}])
            } else if route.starts_with("GET /api/v0/searches/") {
                json!({"isComplete":true})
            } else if route.starts_with("PUT /api/v0/searches/")
                || route.starts_with("DELETE /api/v0/searches/")
            {
                Value::Null
            } else if route == "POST /api/v0/transfers/downloads/batches" {
                assert_eq!(input["username"], "synthetic-peer");
                assert_eq!(
                    input["files"][0]["filename"],
                    "Music\\Studio - Original.wav"
                );
                let folder = root.join(input["options"]["destination"].as_str().unwrap());
                assert!(folder.is_dir());
                std::fs::write(folder.join("Studio - Original.wav"), &sample).unwrap();
                let id = "22222222-2222-4222-8222-222222222222";
                transfers.push(json!({"id":id,"batchId":input["id"],"filename":"Music\\Studio - Original.wav","bytesTransferred":sample.len(),"state":"Completed, Succeeded"}));
                json!({"batch":{"transfers":[{"id":id}]},"failures":[]})
            } else if route.starts_with("GET /api/v0/transfers/downloads") {
                json!([{"username":"synthetic-peer","directories":[{"directory":"Music","files":transfers}]}])
            } else {
                code = 404;
                Value::Null
            };
            let payload = serde_json::to_vec(&value).unwrap();
            let header = format!(
                "HTTP/1.1 {code} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                payload.len()
            );
            let _ = stream.write_all(header.as_bytes());
            let _ = stream.write_all(&payload);
        }
    });
    MockApi {
        address,
        stop,
        requests,
        thread: Some(thread),
    }
}
fn audio(path: &Path) {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 44100,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut w = hound::WavWriter::create(path, spec).unwrap();
    for _ in 0..44100 {
        w.write_sample(0i16).unwrap();
    }
    w.finalize().unwrap();
}

#[test]
fn missing_search_validation_batch_and_verified_import_use_real_http_and_files() {
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let dir = tempfile::tempdir().unwrap();
    let database = dir.path().join("library.sqlite3");
    let mut c = db::open(&database).unwrap();
    db::migrate(&c).unwrap();
    let report = playlist::import(
        &mut c,
        "test:synthetic",
        "Test",
        &[Wanted {
            artist: "Studio".into(),
            title: "Original".into(),
            ..Default::default()
        }],
    )
    .unwrap();
    let entry = playlist::entries(&c, report.playlist_id).unwrap().remove(0);
    let sample = dir.path().join("source.wav");
    audio(&sample);
    let root = dir.path().join("downloads");
    std::fs::create_dir(&root).unwrap();
    let api = mock(root.clone(), std::fs::read(sample).unwrap());
    let service = Arc::new(Mutex::new(load(&database).unwrap()));
    tauri::async_runtime::block_on(connect(
        &service,
        &api.address,
        "local-contract-test-api-key",
        &root,
    ))
    .unwrap();
    assert!(
        api.requests
            .lock()
            .unwrap()
            .iter()
            .all(|p| !p.contains("searches") && !p.contains("transfers"))
    );
    let entries = missing_entries(&database, report.playlist_id, &[entry.id]).unwrap();
    start(service.clone(), entries).unwrap();
    for _ in 0..100 {
        if !status(&service).progress.running {
            break;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    let s = status(&service);
    assert!(!s.progress.running);
    assert_eq!(s.results.len(), 1);
    let token = s.results[0].token.clone();
    assert!(
        queue(
            service.clone(),
            database.clone(),
            std::slice::from_ref(&token),
            false
        )
        .is_err()
    );
    assert!(
        api.requests
            .lock()
            .unwrap()
            .iter()
            .all(|p| !p.contains("batches"))
    );
    assert!(
        queue(
            service.clone(),
            database.clone(),
            &["forged-token".into()],
            true
        )
        .is_err()
    );
    assert_eq!(
        queue(
            service.clone(),
            database.clone(),
            std::slice::from_ref(&token),
            true
        )
        .unwrap(),
        1
    );
    for _ in 0..100 {
        if !status(&service).queueing {
            break;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    let refreshed = tauri::async_runtime::block_on(refresh(&service, &database));
    assert!(
        refreshed.is_ok(),
        "refresh failed: {:?}; requests: {:?}; states: {:?}",
        refreshed.err(),
        api.requests.lock().unwrap(),
        status(&service)
            .downloads
            .iter()
            .map(|d| (&d.state, &d.error))
            .collect::<Vec<_>>()
    );
    let s = status(&service);
    assert_eq!(s.downloads.len(), 1);
    assert!(s.downloads[0].imported);
    assert_eq!(s.downloads[0].state, "complete");
    assert_eq!(db::tracks(&c).unwrap().len(), 1);
    let entries = playlist::entries(&c, report.playlist_id).unwrap();
    assert!(entries[0].manual);
    assert_eq!(entries[0].status, "reliable");
    let restored = load(&database).unwrap();
    assert_eq!(restored.downloads.len(), 1);
    assert!(restored.downloads[0].imported);
    assert!(restored.session.is_none());
    let payload: String = c
        .query_row("SELECT payload FROM soulseek_downloads", [], |r| r.get(0))
        .unwrap();
    assert!(!payload.contains("local-contract-test-api-key"));
    assert!(
        queue(
            service.clone(),
            database.clone(),
            std::slice::from_ref(&token),
            true
        )
        .is_err()
    );
    assert!(missing_entries(&database, report.playlist_id, &[entry.id]).is_err());
}

#[test]
fn incomplete_files_and_outside_destinations_are_never_imported() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("downloads");
    std::fs::create_dir(&root).unwrap();
    let folder = root.join("new");
    std::fs::create_dir(&folder).unwrap();
    std::fs::write(folder.join("son.wav"), b"x").unwrap();
    let mut task = Download {
        token: "test".into(),
        entry_id: 1,
        artist: String::new(),
        title: String::new(),
        username: "peer".into(),
        filename: "folder\\son.wav".into(),
        size: 2,
        bytes: 0,
        state: "finalizing".into(),
        error: None,
        imported: false,
        folder: folder.to_string_lossy().into(),
        transfer_id: None,
        batch_id: uuid().unwrap(),
        endpoint: "http://127.0.0.1:5030/api/v0/".into(),
    };
    assert!(completed_file(&db::canonical(&root).unwrap(), &task).is_err());
    task.folder = dir.path().to_string_lossy().into();
    assert!(completed_file(&db::canonical(&root).unwrap(), &task).is_err());
}

#[test]
fn migration_preserves_existing_library() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("old.sqlite");
    let c = db::open(&p).unwrap();
    c.execute_batch(include_str!("../migrations/001_initial.sql"))
        .unwrap();
    db::upsert(
        &c,
        &Track {
            path: "C:\\test.wav".into(),
            title: "Existing".into(),
            ..Default::default()
        },
    )
    .unwrap();
    db::migrate(&c).unwrap();
    assert_eq!(db::tracks(&c).unwrap()[0].title, "Existing");
    assert!(load(&p).unwrap().downloads.is_empty());
}
