fn main() {
    println!("cargo:rerun-if-env-changed=NEXUS_SERVER");
    // Declarar os comandos faz o Tauri negar todos, salvo os listados em capabilities/main.json.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "platform_info", "load_token", "save_token", "run_command", "folders", "pick_folder", "forget_folder", "search_files", "open_file", "ghost", "ghost_ready", "ghost_open",
    ])))
    .expect("configuração do Tauri");
}
