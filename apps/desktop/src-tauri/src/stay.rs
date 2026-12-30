//! Segundo plano: uma cópia só do programa e, se a pessoa escolher, continuar aberto ao fechar e abrir junto com o sistema.
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager, State};

/// Com ele, o programa abre sem mostrar a janela. Só o início automático usa.
pub const QUIET: &str = "--segundo-plano";
pub fn quiet() -> bool { std::env::args().any(|a| a == QUIET) || crate::edition::store() && auto::by_windows() }

#[derive(Default, Clone, Copy, Serialize, Deserialize)]
#[serde(default)]
struct Kept { keep: bool }
#[derive(Default)]
pub struct Stay { kept: Mutex<Kept>, /** O atalho é deste programa? Outro pode já usar o mesmo. */ pub shortcut: Mutex<bool> }
#[derive(Serialize)]
pub struct Background { keep: bool, start: bool, shortcut: bool }

fn file(app: &AppHandle) -> Option<PathBuf> { Some(app.path().app_config_dir().ok()?.join("background.json")) }
pub fn load(app: &AppHandle) {
    let kept = file(app).and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if let Ok(mut k) = app.state::<Stay>().kept.lock() { *k = kept; }
}
/// Fechar a janela esconde ou encerra? Sem escolha gravada, encerra.
pub fn keeps(app: &AppHandle) -> bool { app.state::<Stay>().kept.lock().is_ok_and(|k| k.keep) }

/// `None`: este sistema não tem a opção, e a tela não a mostra.
#[tauri::command(async)]
pub fn background(s: State<Stay>) -> Option<Background> {
    if cfg!(target_os = "macos") { return None; }
    Some(Background { keep: s.kept.lock().is_ok_and(|k| k.keep), start: auto::now(), shortcut: s.shortcut.lock().is_ok_and(|v| *v) })
}
#[tauri::command(async)]
pub fn background_keep(app: AppHandle, on: bool) -> Result<(), String> {
    let f = file(&app).ok_or("Não consegui guardar a escolha.")?;
    f.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::write(f, serde_json::to_vec(&Kept { keep: on })?)).map_err(|_| "Não consegui guardar a escolha.")?;
    if let Ok(mut k) = app.state::<Stay>().kept.lock() { k.keep = on; }
    Ok(())
}
#[tauri::command(async)]
pub fn background_start(on: bool) -> Result<(), String> { auto::choose(on).map_err(|_| "O sistema não aceitou mudar o início automático.".into()) }
#[tauri::command]
pub fn quit(app: AppHandle) { app.exit(0); }

/// Início automático só da conta desta pessoa, sem privilégio. A verdade está no sistema, não em um arquivo nosso.
#[cfg(windows)]
mod auto {
    use std::{io, ptr};
    use windows_sys::Win32::{Foundation::ERROR_FILE_NOT_FOUND, System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ}};
    /// O desinstalador apaga o valor com o nome do produto.
    pub const NAME: &str = crate::edition::NAME;
    const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    /// Onde o Gerenciador de Tarefas anota o que a pessoa desligou por lá.
    const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    /// Dentro da Loja o registro é só do pacote e o Windows não o lê ao entrar: lá a tarefa vem do manifesto, com este nome.
    const TASK: &str = "ELONEXT";
    /// Os serviços do pacote não podem ser chamados da linha das janelas: cada pedido corre à parte.
    fn aside<T: Send + 'static>(f: impl FnOnce() -> windows::core::Result<T> + Send + 'static) -> io::Result<T> {
        std::thread::spawn(f).join().map_err(|_| io::Error::from(io::ErrorKind::Other))?.map_err(|e| io::Error::from_raw_os_error(e.code().0))
    }
    fn task() -> windows::core::Result<windows::ApplicationModel::StartupTask> { windows::ApplicationModel::StartupTask::GetAsync(&TASK.into())?.join() }
    /// Quem abriu foi o início automático da Loja, que não passa parâmetro?
    pub fn by_windows() -> bool {
        use windows::ApplicationModel::{Activation::ActivationKind, AppInstance};
        aside(|| AppInstance::GetActivatedEventArgs()?.Kind()).is_ok_and(|k| k == ActivationKind::StartupTask)
    }
    pub fn now() -> bool {
        use windows::ApplicationModel::StartupTaskState as S;
        if !crate::edition::store() { return on(NAME); }
        aside(|| task()?.State()).is_ok_and(|s| s == S::Enabled || s == S::EnabledByPolicy)
    }
    pub fn choose(to: bool) -> io::Result<()> {
        if !crate::edition::store() { return set(NAME, to); }
        aside(move || { let t = task()?; if to { t.RequestEnableAsync()?.join()?; } else { t.Disable()?; } Ok(()) })?;
        // Quem desligou pelo Windows só religa por lá: o pedido volta sem efeito, e a tela precisa saber.
        if now() == to { Ok(()) } else { Err(io::ErrorKind::PermissionDenied.into()) }
    }
    fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
    pub fn on(name: &str) -> bool {
        let (run, approved, name) = (wide(RUN), wide(APPROVED), wide(name));
        let (mut mark, mut size) = ([0u8; 32], 32u32);
        unsafe {
            if RegGetValueW(HKEY_CURRENT_USER, run.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, ptr::null_mut(), ptr::null_mut(), ptr::null_mut()) != 0 { return false; }
            RegGetValueW(HKEY_CURRENT_USER, approved.as_ptr(), name.as_ptr(), RRF_RT_REG_BINARY, ptr::null_mut(), mark.as_mut_ptr().cast(), &mut size) != 0 || mark[0] & 1 == 0
        }
    }
    pub fn set(name: &str, on: bool) -> io::Result<()> {
        let (run, approved, name) = (wide(RUN), wide(APPROVED), wide(name));
        let ok = |e: u32| if e == 0 || (!on && e == ERROR_FILE_NOT_FOUND) { Ok(()) } else { Err(io::Error::from_raw_os_error(e as i32)) };
        unsafe {
            RegDeleteKeyValueW(HKEY_CURRENT_USER, approved.as_ptr(), name.as_ptr());
            if !on { return ok(RegDeleteKeyValueW(HKEY_CURRENT_USER, run.as_ptr(), name.as_ptr())); }
            let line = wide(&format!("\"{}\" {}", std::env::current_exe()?.display(), super::QUIET));
            ok(RegSetKeyValueW(HKEY_CURRENT_USER, run.as_ptr(), name.as_ptr(), REG_SZ, line.as_ptr().cast(), (line.len() * 2) as u32))
        }
    }
}
#[cfg(target_os = "linux")]
mod auto {
    pub fn now() -> bool { on(NAME) }
    pub fn choose(to: bool) -> io::Result<()> { set(NAME, to) }
    pub fn by_windows() -> bool { false }
    use std::{env, fs, io, path::PathBuf};
    pub const NAME: &str = crate::edition::ID;
    fn file(name: &str) -> Option<PathBuf> {
        let base = env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute()).or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".config")))?;
        Some(base.join("autostart").join(format!("{name}.desktop")))
    }
    pub fn on(name: &str) -> bool { file(name).and_then(|f| fs::read_to_string(f).ok()).is_some_and(|s| !s.lines().any(|l| matches!(l.trim(), "Hidden=true" | "X-GNOME-Autostart-enabled=false"))) }
    pub fn set(name: &str, on: bool) -> io::Result<()> {
        let f = file(name).ok_or(io::ErrorKind::NotFound)?;
        if !on { return match fs::remove_file(f) { Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()), r => r }; }
        if let Some(d) = f.parent() { fs::create_dir_all(d)?; }
        // Aspas, crase, cifrão e barra têm sentido próprio neste arquivo; `%` começa um código.
        let exe: String = env::current_exe()?.to_string_lossy().chars().flat_map(|c| match c { '"' | '`' | '$' | '\\' => vec!['\\', '\\', c], '%' => vec!['%', '%'], c => vec![c] }).collect();
        fs::write(f, format!("[Desktop Entry]\nType=Application\nName={}\nExec=\"{exe}\" {}\n", crate::edition::NAME, super::QUIET))
    }
}
#[cfg(target_os = "macos")]
mod auto {
    pub fn now() -> bool { false }
    pub fn by_windows() -> bool { false }
    pub fn choose(_: bool) -> std::io::Result<()> { Err(std::io::ErrorKind::Unsupported.into()) }
}

/// A primeira cópia fica com isto e atende às seguintes.
pub struct Door(imp::Door);
/// `None`: já há uma aberta, que foi chamada para a frente. Esta deve sair.
pub fn first(quiet: bool) -> Option<Door> { imp::first(crate::edition::ID, !quiet).map(Door) }
/// Traz a janela para a frente cada vez que alguém tenta abrir outra cópia.
pub fn answer(door: Door, app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || while imp::wait(&door.0) { let a = app.clone(); if app.run_on_main_thread(move || crate::front(&a)).is_err() { break; } });
}
#[cfg(windows)]
mod imp {
    use std::ptr;
    use windows_sys::Win32::{Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0}, System::Threading::{CreateEventW, SetEvent, WaitForSingleObject, INFINITE}, UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY}};
    /// Um evento com nome, só desta sessão: serve de trava e de campainha, e o Windows o apaga quando o programa termina.
    pub struct Door(HANDLE);
    unsafe impl Send for Door {}
    impl Drop for Door { fn drop(&mut self) { if !self.0.is_null() { unsafe { CloseHandle(self.0); } } } }
    pub fn first(name: &str, call: bool) -> Option<Door> {
        let name: Vec<u16> = format!("Local\\{name}").encode_utf16().chain([0]).collect();
        unsafe {
            let h = CreateEventW(ptr::null(), 0, 0, name.as_ptr());
            let taken = GetLastError() == ERROR_ALREADY_EXISTS;
            let door = Door(h); // sem o evento, o programa abre do mesmo jeito
            if h.is_null() || !taken { return Some(door); }
            // Quem acabou de ser aberto pela pessoa cede a vez de ficar na frente.
            if call { AllowSetForegroundWindow(ASFW_ANY); SetEvent(h); }
            None
        }
    }
    pub fn wait(d: &Door) -> bool { !d.0.is_null() && unsafe { WaitForSingleObject(d.0, INFINITE) } == WAIT_OBJECT_0 }
}
#[cfg(target_os = "linux")]
mod imp {
    use std::{io::{ErrorKind, Read, Write}, os::{linux::net::SocketAddrExt, unix::net::{SocketAddr, UnixListener, UnixStream}}, time::Duration};
    /// Endereço abstrato: não deixa arquivo para trás se o programa cair.
    pub struct Door(Option<UnixListener>);
    pub fn first(name: &str, call: bool) -> Option<Door> {
        let Ok(at) = SocketAddr::from_abstract_name(format!("{name}.{}", unsafe { libc::getuid() })) else { return Some(Door(None)) };
        match UnixListener::bind_addr(&at) {
            Ok(l) => Some(Door(Some(l))),
            Err(e) if e.kind() == ErrorKind::AddrInUse => {
                let Ok(mut s) = UnixStream::connect_addr(&at) else { return Some(Door(None)) };
                if call { let _ = s.write_all(&[1]); }
                None
            }
            Err(_) => Some(Door(None)),
        }
    }
    pub fn wait(d: &Door) -> bool {
        let Some(l) = &d.0 else { return false };
        loop {
            let Ok((mut s, _)) = l.accept() else { return false };
            let (_, mut b) = (s.set_read_timeout(Some(Duration::from_secs(1))), [0]);
            if matches!(s.read(&mut b), Ok(1)) { return true; }
        }
    }
}
#[cfg(target_os = "macos")]
mod imp { // o próprio sistema não abre outra cópia
    pub struct Door;
    pub fn first(_: &str, _: bool) -> Option<Door> { Some(Door) }
    pub fn wait(_: &Door) -> bool { false }
}

/// Ícone perto do relógio: um clique abre, e o menu também encerra.
#[cfg(windows)]
pub fn tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::{menu::{MenuBuilder, SubmenuBuilder}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
    let sort = crate::tile::MENU.iter().fold(SubmenuBuilder::new(app, "Organizar janelas"), |s, (id, name, _)| s.text(*id, *name)).build()?;
    let menu = MenuBuilder::new(app).text("open", "Abrir o ELONEXT").item(&sort).text("voice", "Voz do Windows").text("update", "Procurar atualização").separator().text("quit", "Sair").build()?;
    let mut t = TrayIconBuilder::new().tooltip(crate::edition::NAME).menu(&menu).show_menu_on_left_click(false);
    if let Some(i) = app.default_window_icon() { t = t.icon(i.clone()); }
    t.on_menu_event(|a, e| match e.id().as_ref() { "open" => crate::front(a), "quit" => a.exit(0), "voice" => { let a = a.clone(); std::thread::spawn(move || crate::voice::ask(&a)); } "update" => { let a = a.clone(); std::thread::spawn(move || crate::update::run(&a)); } id => if let Some(m) = crate::tile::named(id) { organize(a, m); } })
        .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { crate::front(t.app_handle()); })
        .build(app)?;
    Ok(())
}

/// O menu some ao ser tocado: quando não dá certo, quem conta é um aviso do sistema.
#[cfg(windows)]
fn organize(app: &AppHandle, m: crate::tile::Move) {
    use tauri_plugin_notification::NotificationExt;
    let (app, capsule) = (app.clone(), crate::handle(app, "ghost"));
    std::thread::spawn(move || if let Err(why) = crate::tile::run(m, &[capsule]) { let _ = app.notification().builder().title(crate::edition::NAME).body(why).show(); });
}

/// O WebView2 não percebe sozinho que a janela sumiu e continuaria desenhando: avisa, e a página para as animações.
#[cfg(windows)]
pub fn rest(app: &AppHandle) {
    static LAST: Mutex<[Option<bool>; 2]> = Mutex::new([None; 2]);
    let Ok(mut last) = LAST.lock() else { return };
    for (i, label) in ["main", "ghost"].iter().enumerate() {
        let Some(w) = app.get_webview_window(label) else { continue };
        let seen = w.is_visible().unwrap_or(true) && !w.is_minimized().unwrap_or(false);
        if last[i] == Some(seen) { continue; }
        let v: &tauri::Webview = w.as_ref();
        if (if seen { v.show() } else { v.hide() }).is_ok() { last[i] = Some(seen); }
    }
}
#[cfg(not(windows))]
pub fn rest(_: &AppHandle) {}

#[cfg(all(test, not(target_os = "macos")))]
mod tests {
    use super::*;
    #[test]
    fn segunda_copia_chama_a_primeira_e_sai() {
        let name = format!("tech.elonext.teste.{}", std::process::id());
        let door = imp::first(&name, true).expect("a primeira abre");
        assert!(imp::first(&name, false).is_none(), "a segunda sai, sem chamar");
        assert!(imp::first(&name, true).is_none(), "a terceira sai e chama");
        assert!(imp::wait(&door), "a primeira foi chamada");
        drop(door);
        assert!(imp::first(&name, true).is_some(), "depois de fechar, abre de novo");
    }
    /// Usa o lugar de verdade do sistema, com um nome que não é o do programa.
    #[test]
    fn inicio_automatico_liga_e_desliga() {
        let name = format!("elonext-teste-{}", std::process::id());
        assert!(!auto::on(&name));
        auto::set(&name, false).expect("desligar o que não existe não é erro");
        auto::set(&name, true).unwrap();
        assert!(auto::on(&name));
        auto::set(&name, false).unwrap();
        assert!(!auto::on(&name));
    }
    #[test]
    fn sem_escolha_fechar_encerra() { assert!(!serde_json::from_str::<Kept>("{}").unwrap().keep); }
}
