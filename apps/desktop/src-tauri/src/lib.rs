//! Lado nativo do ELONEXT para computador. A janela usa a mesma interface da web e só alcança os comandos daqui.
mod audio;
mod capsule;
mod commands;
mod edition;
mod files;
mod media;
mod place;
mod programs;
mod signature;
mod status;
mod stay;
mod temp;
mod tile;
mod update;
mod voice;

use commands::{plan, Action, Command, Folder};
use serde::Serialize;
use std::{fs, path::PathBuf, process, sync::Mutex, thread, time::Duration};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

/// O endereço da central entra na compilação; a página não consegue trocar.
const SERVER: &str = match option_env!("NEXUS_SERVER") { Some(s) => s, None => "http://localhost:8787" };
struct Folders(Mutex<Vec<PathBuf>>);

#[derive(Serialize)]
struct Info { version: String, os: &'static str, server: &'static str, commands: &'static [&'static str] }
#[derive(Serialize)]
struct Found { name: String, path: PathBuf }

#[tauri::command]
fn platform_info(app: AppHandle) -> Info { Info { version: app.package_info().version.to_string(), os: commands::os().id(), server: SERVER, commands: commands::os().commands() } }

fn vault() -> Result<keyring::Entry, String> { keyring::Entry::new(edition::ID, "dispositivo").map_err(|_| "O cofre do sistema não está disponível.".into()) }
#[tauri::command(async)]
fn load_token() -> Result<Option<String>, String> {
    match vault()?.get_password() { Ok(t) => Ok(Some(t)), Err(keyring::Error::NoEntry) => Ok(None), Err(_) => Err("O cofre do sistema não está disponível.".into()) }
}
/// Sem cofre, não grava em arquivo: devolve erro e o acesso vale só até fechar.
#[tauri::command(async)]
fn save_token(token: Option<String>) -> Result<(), String> {
    let v = vault()?;
    match token { Some(t) => v.set_password(&t), None => match v.delete_credential() { Err(keyring::Error::NoEntry) => Ok(()), r => r } }.map_err(|_| "O cofre do sistema não aceitou guardar o acesso.".into())
}

#[tauri::command(async)]
fn run_command(app: AppHandle, command: Command) -> Result<String, String> {
    match plan(commands::os(), &command)? {
        #[cfg(windows)]
        Action::Url(u) if update::asked(&u, SERVER) => update::run(&app),
        Action::Url(u) => app.opener().open_url(u, None::<&str>).map(|_| "Abri no navegador.".into()).map_err(|_| "Não consegui abrir o navegador.".into()),
        Action::Timer(s) => {
            thread::spawn(move || { thread::sleep(Duration::from_secs(s)); let _ = app.notification().builder().title(edition::NAME).body("O tempo acabou.").show(); });
            Ok("Temporizador iniciado. Mantenha o ELONEXT aberto.".into())
        }
        Action::Program(options) => {
            let (app, before) = (matches!(command, Command::OpenApp { .. }), tile::seen());
            for (program, args) in options {
                match process::Command::new(program).args(&args).stdin(process::Stdio::null()).stdout(process::Stdio::null()).stderr(process::Stdio::null()).spawn() {
                    Ok(mut c) if !app => { if c.wait().is_ok_and(|s| s.success()) { return Ok("Feito.".into()); } }
                    Ok(mut c) => { thread::spawn(move || c.wait()); return Ok(opened(&before)); }
                    Err(_) => continue,
                }
            }
            Err("Não encontrei um programa para isso neste computador.".into())
        }
        Action::Installed(name) => { let before = tile::seen(); programs::open(&name).map(|()| opened(&before)) }
        Action::Key(k) => press(k),
        Action::Play(on) => media::play(on),
        Action::Volume(level, step) => audio::set_volume(level, step),
        Action::Mute(on) => { let r = audio::set_mute(on); capsule::listen_mute(&app); r }
        Action::Folder(f) => {
            let (d, before) = (app.path(), tile::seen());
            let p = match f { Folder::Downloads => d.download_dir(), Folder::Documents => d.document_dir(), Folder::Pictures => d.picture_dir(), Folder::Music => d.audio_dir(), Folder::Videos => d.video_dir(), Folder::Desktop => d.desktop_dir() };
            let p = p.ok().filter(|p| p.is_dir()).ok_or("Esta pasta não existe neste computador.")?;
            app.opener().open_path(p.to_string_lossy(), None::<&str>).map_err(|_| "Não consegui abrir a pasta.")?;
            Ok(opened(&before))
        }
        // O pedido vem da própria janela do ELONEXT: vale para a última janela usada antes dela.
        Action::Window(m) => tile::run(m, &[handle(&app, "ghost"), handle(&app, "main")]).map(Into::into).map_err(Into::into),
    }
}
/// Lembrete da pessoa na área de avisos. O texto entra como texto, curto, e não abre nada.
#[tauri::command]
fn remind(app: AppHandle, text: String) -> Result<(), String> {
    app.notification().builder().title(format!("{}: lembrete", edition::NAME)).body(tidy(&text)).show().map_err(|_| "O sistema não mostrou o aviso.".into())
}
fn tidy(text: &str) -> String { text.chars().map(|c| if c.is_control() { ' ' } else { c }).take(200).collect() }
/// Só diz que abriu depois de ver a janela.
fn opened(before: &tile::Seen) -> String { if tile::appeared(before) { "Abri." } else { "Pedi ao sistema para abrir, mas ainda não vi a janela." }.into() }
#[cfg(windows)]
fn handle(app: &AppHandle, label: &str) -> isize { app.get_webview_window(label).and_then(|w| w.hwnd().ok()).map_or(0, |h| h.0 as isize) }
#[cfg(not(windows))]
fn handle(_: &AppHandle, _: &str) -> isize { 0 }
/// O Windows não conta se algum programa atendeu à tecla de mídia; por isso a resposta não diz "feito".
#[cfg(windows)]
fn press(key: u8) -> Result<String, String> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP};
    unsafe { keybd_event(key, 0, 0, 0); keybd_event(key, 0, KEYEVENTF_KEYUP, 0); }
    Ok("Enviei o pedido ao programa que está tocando.".into())
}
#[cfg(not(windows))]
fn press(_: u8) -> Result<String, String> { Err("Este comando é do Windows.".into()) }

fn list(f: &State<Folders>) -> Vec<PathBuf> { f.0.lock().map(|v| v.clone()).unwrap_or_default() }
fn keep(app: &AppHandle, f: &State<Folders>, change: impl FnOnce(&mut Vec<PathBuf>)) -> Result<Vec<PathBuf>, String> {
    let mut v = f.0.lock().map_err(|_| "Tente de novo.")?;
    change(&mut v);
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).and_then(|_| fs::write(dir.join("folders.json"), serde_json::to_vec(&*v)?)).map_err(|_| "Não consegui guardar a escolha.")?;
    Ok(v.clone())
}
#[tauri::command]
fn folders(f: State<Folders>) -> Vec<PathBuf> { list(&f) }
/// A autorização vem do seletor do sistema, nunca de um caminho enviado pela página.
#[tauri::command(async)]
fn pick_folder(app: AppHandle, f: State<Folders>) -> Result<Vec<PathBuf>, String> {
    let Some(p) = app.dialog().file().blocking_pick_folder().and_then(|p| p.into_path().ok()) else { return Ok(list(&f)) };
    let p = p.canonicalize().map_err(|_| "A pasta não existe.")?;
    if p.parent().is_none() { return Err("Escolha uma pasta, não o disco inteiro.".into()); }
    keep(&app, &f, |v| if !v.contains(&p) { v.push(p) })
}
#[tauri::command]
fn forget_folder(app: AppHandle, f: State<Folders>, path: PathBuf) -> Result<Vec<PathBuf>, String> { keep(&app, &f, |v| v.retain(|x| *x != path)) }
#[tauri::command(async)]
fn search_files(f: State<Folders>, query: String) -> Vec<Found> {
    files::search(&list(&f), &query).into_iter().map(|p| Found { name: p.file_name().unwrap_or_default().to_string_lossy().into_owned(), path: p }).collect()
}
#[tauri::command(async)]
fn open_file(app: AppHandle, f: State<Folders>, path: PathBuf) -> Result<(), String> {
    let p = files::check_open(&list(&f), &path)?;
    app.opener().open_path(p.to_string_lossy(), None::<&str>).map_err(|_| "Não consegui abrir o arquivo.".into())
}

fn front(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.show(); stay::rest(app); let _ = w.set_focus(); } }

pub fn run() {
    let quiet = stay::quiet();
    let Some(door) = stay::first(quiet) else { return };
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(|app, _, e| {
            if e.state() == ShortcutState::Pressed { front(app); }
        }).build())
        .manage(capsule::Ghost::default())
        .manage(capsule::Preview::default())
        .manage(stay::Stay::default())
        .manage(voice::Voice::default())
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("microfone").js_init_script(include_str!("mic.js")).build())
        .on_window_event(|w, e| if w.label() == "ghost" {
            if let WindowEvent::Moved(p) = e { capsule::moved(w.app_handle(), *p); }
        } else { match e {
            WindowEvent::Focused(f) => { let f = *f; capsule::cover(w.app_handle(), |c| c.front = f); if f { stay::rest(w.app_handle()); } }
            WindowEvent::Resized(_) => stay::rest(w.app_handle()),
            WindowEvent::CloseRequested { api, .. } if stay::keeps(w.app_handle()) => {
                api.prevent_close();
                let _ = w.hide();
                capsule::cover(w.app_handle(), |c| c.front = false);
                stay::rest(w.app_handle());
            }
            WindowEvent::Destroyed => w.app_handle().exit(0),   // sem a janela principal, a cápsula não fica sozinha
            _ => {}
        } })
        .setup(move |app| {
            let saved = app.path().app_config_dir().ok().and_then(|d| fs::read(d.join("folders.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
            capsule::setup(app.handle());
            app.manage(Folders(Mutex::new(saved)));
            // Outro programa pode já usar o atalho: o aplicativo abre do mesmo jeito.
            let ours = app.global_shortcut().register("CmdOrCtrl+Shift+E").is_ok();
            if let Ok(mut s) = app.state::<stay::Stay>().shortcut.lock() { *s = ours; }
            stay::load(app.handle());
            voice::load(app.handle());
            stay::answer(door, app.handle());
            #[cfg(windows)]
            if let Err(e) = stay::tray(app.handle()) { eprintln!("ícone da bandeja indisponível: {e}"); }
            if quiet { capsule::cover(app.handle(), |c| c.front = false); } else { front(app.handle()); }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![platform_info, load_token, save_token, run_command, folders, pick_folder, forget_folder, search_files, open_file, capsule::ghost, capsule::ghost_ready, capsule::ghost_open, capsule::ghost_drag, capsule::ghost_center, capsule::ghost_stroll, capsule::ghost_panel, capsule::ghost_card, capsule::ghost_answer, capsule::ghost_mute, capsule::mic_state, capsule::mic_blocked, capsule::system_status, capsule::temp_preview, capsule::temp_clean, stay::background, stay::background_keep, stay::background_start, stay::quit, voice::voice_ways, voice::voice_hear, voice::voice_stop, voice::voice_say, voice::voice_hush, remind])
        .run(tauri::generate_context!())
        .expect("falha ao abrir o ELONEXT");
}
