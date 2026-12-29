//! Lado nativo do ELONEXT para computador. A janela usa a mesma interface da web e só alcança os comandos daqui.
mod commands;
mod files;

use commands::{plan, Action, Command};
use serde::Serialize;
use std::{fs, path::PathBuf, process, sync::Mutex, thread, time::Duration};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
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

fn vault() -> Result<keyring::Entry, String> { keyring::Entry::new("tech.elonext.nexus", "dispositivo").map_err(|_| "O cofre do sistema não está disponível.".into()) }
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
        Action::Url(u) => app.opener().open_url(u, None::<&str>).map(|_| "Abri no navegador.".into()).map_err(|_| "Não consegui abrir o navegador.".into()),
        Action::Timer(s) => {
            thread::spawn(move || { thread::sleep(Duration::from_secs(s)); let _ = app.notification().builder().title("ELONEXT").body("O tempo acabou.").show(); });
            Ok("Temporizador iniciado. Mantenha o ELONEXT aberto.".into())
        }
        Action::Program(options) => {
            let wait = !matches!(command, Command::OpenApp { .. });
            for (program, args) in options {
                match process::Command::new(program).args(&args).stdin(process::Stdio::null()).stdout(process::Stdio::null()).stderr(process::Stdio::null()).spawn() {
                    Ok(mut c) if wait => { if c.wait().is_ok_and(|s| s.success()) { return Ok("Feito.".into()); } }
                    Ok(mut c) => { thread::spawn(move || c.wait()); return Ok("Abri.".into()); }
                    Err(_) => continue,
                }
            }
            Err("Não encontrei um programa para isso neste computador.".into())
        }
        Action::Keys(keys) => press(&keys),
    }
}
#[cfg(windows)]
fn press(keys: &[(u16, u8)]) -> Result<String, String> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP};
    for &(k, n) in keys { for _ in 0..n { unsafe { keybd_event(k as u8, 0, 0, 0); keybd_event(k as u8, 0, KEYEVENTF_KEYUP, 0); } } }
    Ok("Feito.".into())
}
#[cfg(not(windows))]
fn press(_: &[(u16, u8)]) -> Result<String, String> { Err("Este comando é do Windows.".into()) }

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

/// A cápsula sobre os outros programas: aparece quando a janela principal sai da frente e some quando ela volta.
#[derive(Default)]
struct Ghost(Mutex<Capsule>);
#[derive(Default, Clone)]
struct Capsule { state: String, ready: bool, front: bool }
#[derive(Serialize, Clone)]
struct Face { state: String, level: f32 }

fn cover(app: &AppHandle, change: impl FnOnce(&mut Capsule)) -> Option<Capsule> {
    let g = app.state::<Ghost>();
    let c = { let mut c = g.0.lock().ok()?; change(&mut c); c.clone() };
    let w = app.get_webview_window("ghost")?;
    if c.ready && !c.front && !c.state.is_empty() {
        if !w.is_visible().unwrap_or(true) {
            // No alto e no centro da tela em que o programa está, longe da bandeja e do relógio.
            if let Ok(Some(m)) = w.primary_monitor() { let (p, s, k) = (m.position(), m.size(), m.scale_factor()); let _ = w.set_position(tauri::PhysicalPosition::new(p.x + (s.width as i32 - (88.0 * k) as i32) / 2, p.y + (6.0 * k) as i32)); }
            let _ = w.show();
        }
    } else { let _ = w.hide(); }
    Some(c)
}
#[tauri::command]
fn ghost(app: AppHandle, state: String, level: f32) { cover(&app, |c| c.state = state.clone()); let _ = app.emit_to("ghost", "ghost", Face { state, level }); }
#[tauri::command]
fn ghost_ready(app: AppHandle) { if let Some(c) = cover(&app, |c| c.ready = true) { let _ = app.emit_to("ghost", "ghost", Face { state: c.state, level: 0.0 }); } }
#[tauri::command]
fn ghost_open(app: AppHandle) { front(&app); }
fn front(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); } }

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(|app, _, e| {
            if e.state() == ShortcutState::Pressed { front(app); }
        }).build())
        .manage(Ghost(Mutex::new(Capsule { front: true, ..Default::default() })))
        .on_window_event(|w, e| if w.label() == "main" { match e {
            WindowEvent::Focused(f) => { let f = *f; cover(w.app_handle(), |c| c.front = f); }
            WindowEvent::Destroyed => w.app_handle().exit(0),   // sem a janela principal, a cápsula não fica sozinha
            _ => {}
        } })
        .setup(|app| {
            let saved = app.path().app_config_dir().ok().and_then(|d| fs::read(d.join("folders.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
            app.manage(Folders(Mutex::new(saved)));
            // Outro programa pode já usar o atalho: o aplicativo abre do mesmo jeito.
            if let Err(e) = app.global_shortcut().register("CmdOrCtrl+Shift+E") { eprintln!("atalho indisponível: {e}"); }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![platform_info, load_token, save_token, run_command, folders, pick_folder, forget_folder, search_files, open_file, ghost, ghost_ready, ghost_open])
        .run(tauri::generate_context!())
        .expect("falha ao abrir o ELONEXT");
}
