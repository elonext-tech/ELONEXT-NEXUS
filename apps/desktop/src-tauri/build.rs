fn main() {
    println!("cargo:rerun-if-env-changed=NEXUS_SERVER");
    println!("cargo:rerun-if-env-changed=ELONEXT_CANAL");
    // Declarar os comandos faz o Tauri negar todos, salvo os listados em capabilities/main.json.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "platform_info", "load_token", "save_token", "run_command", "folders", "pick_folder", "forget_folder", "search_files", "open_file", "ghost", "ghost_ready", "ghost_open",
        "ghost_drag", "ghost_center", "ghost_stroll", "ghost_panel", "ghost_card", "ghost_answer", "ghost_mute", "mic_state", "mic_blocked", "system_status", "temp_preview", "temp_clean", "background", "background_keep", "background_start", "quit", "voice_ways", "voice_hear", "voice_stop", "voice_say", "voice_hush", "remind",
    ])))
    .expect("configuração do Tauri");
}
