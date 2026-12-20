pub mod account;
pub mod archive;
mod commands;
pub mod db;
pub mod export;
pub mod feedback;
pub mod incoming;
pub mod matching;
pub mod models;
pub mod music_catalog;
pub mod organizer;
pub mod playlist;
pub mod scanner;
pub mod shops;
pub mod soulseek;
mod soulseek_setup;
pub mod spotify;
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(commands::setup)
        .invoke_handler(tauri::generate_handler![
            commands::snapshot,
            commands::scan_progress,
            commands::start_scan,
            commands::cancel_scan,
            commands::csv_preview,
            commands::import_playlist,
            commands::save_wishlist,
            commands::music_suggestions,
            commands::cancel_music_suggestions,
            commands::spotify_liked,
            commands::playlist_entries,
            commands::save_decision,
            commands::save_decisions,
            commands::reset_decision,
            commands::preview_copy,
            commands::execute_copy,
            commands::preview_archive,
            commands::extract_archive,
            commands::feedback_status,
            commands::send_feedback,
            commands::flush_feedback,
            commands::feedback_received,
            commands::feedback_close,
            commands::account_status,
            commands::account_save,
            commands::spotify_client,
            commands::spotify_link,
            commands::spotify_unlink,
            commands::open_spotify_dashboard,
            commands::open_shop,
            commands::check_incoming,
            commands::delete_playlist,
            commands::soulseek_shutdown,
            commands::spotify_playlists,
            commands::spotify_cancel,
            commands::spotify_import,
            commands::soulseek_status,
            commands::soulseek_connect,
            commands::soulseek_automatic,
            commands::soulseek_start,
            commands::soulseek_stop,
            commands::soulseek_disconnect,
            commands::soulseek_queue,
            commands::soulseek_refresh,
            commands::soulseek_cancel
        ])
        .build(tauri::generate_context!())
        .expect("Impossible de démarrer DJ Library Assistant")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                commands::stop_connector();
            }
        });
}
