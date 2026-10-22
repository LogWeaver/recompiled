mod catalog;
mod download;
mod hashing;
mod install;
mod launch;
mod paths;
mod progress;
mod rom;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(download::Cancellations::default())
        .invoke_handler(tauri::generate_handler![
            launch::app_info,
            catalog::fetch_catalog,
            catalog::cached_catalog,
            launch::launch_game,
            launch::open_folder,
            download::download_build,
            download::cancel_download,
            download::delete_download,
            install::get_install_state,
            install::list_installed,
            install::install_build,
            install::uninstall_game,
            rom::fingerprint_file,
            rom::place_game_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
