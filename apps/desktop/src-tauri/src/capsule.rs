//! A cápsula sobre os outros programas: aparece quando a janela principal sai da frente e some quando ela volta
//! ou, no Windows, quando outro programa está em tela cheia.
use crate::{place::{stroll, Places, Screen, CAP, INSIDE, PANEL}, status, temp};
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex, thread, time::{Duration, Instant, SystemTime}};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

/// O que fica guardado entre uma abertura e outra.
#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(default)]
struct Kept { places: Places, muted: bool }
#[derive(Default, Clone)]
pub struct Capsule { state: String, ready: bool, pub front: bool, capturing: bool, quiet: bool, #[cfg_attr(not(windows), allow(dead_code))] seen: Vec<Screen>, panel: bool, card: Option<Card>, inside: (f64, f64), dragged: Option<Instant>, moves: u64, walk: u64, kept: Kept }
/// O que a janela principal pede para mostrar em vidro. O texto só passa por aqui: não é gravado nem registrado.
#[derive(Clone, Serialize, Deserialize)]
pub struct Card { id: u64, title: String, #[serde(default)] under: Option<String>, #[serde(default)] text: Option<String>, #[serde(default)] weather: Option<serde_json::Value>, #[serde(default)] ask: Option<Ask> }
#[derive(Clone, Serialize, Deserialize)]
pub struct Ask { yes: String, no: String }
#[derive(Serialize, Clone)]
struct Glass { card: Card, at: (f64, f64) }
pub struct Ghost(Mutex<Capsule>);
impl Default for Ghost { fn default() -> Self { Self(Mutex::new(Capsule { front: true, ..Default::default() })) } }
#[derive(Serialize, Clone)]
struct Face { state: String, level: f32 }
#[derive(Serialize, Clone, Copy)]
pub struct Mic { muted: bool, capturing: bool }

/// Sem captura de verdade, a cápsula não diz que está ouvindo.
/// Em repouso com o microfone ou o som do computador desligado, ela fica em silencioso, como no Android; trabalho em andamento nunca se esconde.
fn shown(state: &str, capturing: bool, muted: bool) -> &str {
    let live = if state == "listening" && !capturing { "idle" } else { state };
    if live == "idle" && muted { "offline" } else { live }
}
fn file(app: &AppHandle) -> Option<PathBuf> { Some(app.path().app_config_dir().ok()?.join("capsule.json")) }
fn save(app: &AppHandle) {
    let Some((k, f)) = read(app, |c| c.kept.clone()).zip(file(app)) else { return };
    let _ = f.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::write(f, serde_json::to_vec(&k)?));
}
fn change<T>(app: &AppHandle, f: impl FnOnce(&mut Capsule) -> T) -> Option<T> { app.state::<Ghost>().0.lock().ok().map(|mut c| f(&mut c)) }
fn read<T>(app: &AppHandle, f: impl FnOnce(&Capsule) -> T) -> Option<T> { change(app, |c| f(c)) }
fn window(app: &AppHandle) -> Option<WebviewWindow> { app.get_webview_window("ghost") }

pub fn setup(app: &AppHandle) {
    let kept = file(app).and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    change(app, |c| c.kept = kept);
    #[cfg(windows)]
    {
        // O Windows não avisa quando outro programa entra em tela cheia nem quando um monitor some: confere uma vez por segundo.
        let app = app.clone();
        thread::spawn(move || { let _com = crate::audio::hold(); for turn in 1u64.. {
            thread::sleep(Duration::from_secs(1));
            // O som também muda por fora, no teclado ou no Windows. Com a cápsula escondida, ninguém lê.
            if turn % SOUND_EVERY == 0 && window(&app).is_some_and(|w| w.is_visible().unwrap_or(false)) { hear_mute(&app); }
            let a = app.clone();
            if app.run_on_main_thread(move || { cover(&a, |_| {}); rescue(&a); crate::stay::rest(&a); }).is_err() { break; }
        } });
    }
}

fn screens(w: &WebviewWindow) -> Vec<Screen> {
    let first = w.primary_monitor().ok().flatten().map(|m| *m.position());
    w.available_monitors().unwrap_or_default().iter().map(|m| {
        let (a, s) = (m.work_area(), m.size());
        Screen { key: format!("{} {}x{}", m.name().map_or("", |n| n), s.width, s.height), x: a.position.x, y: a.position.y, w: a.size.width as i32, h: a.size.height as i32, scale: m.scale_factor(), primary: Some(*m.position()) == first }
    }).collect()
}
/// Põe a janela no tamanho e no lugar certos e devolve onde a cápsula fica dentro dela.
fn arrange(app: &AppHandle) -> (f64, f64) {
    let Some((w, (places, panel, card))) = window(app).zip(read(app, |c| (c.kept.places.clone(), c.panel, c.card.is_some()))) else { return (0.0, 0.0) };
    let all = screens(&w);
    let glass = if card && !panel { places.glass(&all) } else { None };
    let (spot, inside) = if let Some((p, _)) = glass { (Some(p), INSIDE) } else if panel { places.panel(&all).map_or((None, (0.0, 0.0)), |(p, i)| (Some(p), i)) } else { (places.spot(&all), (0.0, 0.0)) };
    change(app, |c| { c.dragged = None; c.inside = inside; });
    let (a, b) = if let Some((_, size)) = glass { size } else if panel { PANEL } else { CAP };
    let size = LogicalSize::new(a, b);
    // A posição vem antes: em outro monitor a escala muda, e o tamanho precisa ser o de lá.
    let go = |p: Option<(i32, i32)>| if let Some((x, y)) = p { let _ = w.set_position(PhysicalPosition::new(x, y)); };
    go(spot);
    let _ = w.set_min_size(None::<LogicalSize<f64>>); let _ = w.set_max_size(Some(size)); let _ = w.set_size(size); let _ = w.set_min_size(Some(size));
    go(spot);
    inside
}

pub fn cover(app: &AppHandle, f: impl FnOnce(&mut Capsule)) {
    let Some((c, w)) = change(app, |c| { f(c); c.clone() }).zip(window(app)) else { return };
    let visible = w.is_visible();
    if c.ready && !c.front && !c.state.is_empty() && !fullscreen() {
        if !visible.unwrap_or(true) { arrange(app); let _ = w.show(); crate::stay::rest(app); listen_mute(app); glass(app); }
    } else if visible.unwrap_or(true) {
        let _ = w.hide();
        crate::stay::rest(app);
        // De volta à janela principal, a pergunta continua lá; no cartão ela não fica. Em tela cheia, volta depois.
        if change(app, |c| { let open = c.panel || c.card.is_some(); c.panel = false; if c.front { c.card = None; } open }) == Some(true) { let _ = app.emit_to("ghost", "closed", ()); }
    }
}
/// Um monitor saiu, entrou, mudou de escala ou de resolução: confere o lugar e o tamanho de novo.
#[cfg(windows)]
fn rescue(app: &AppHandle) {
    let Some(w) = window(app).filter(|w| w.is_visible().unwrap_or(false)) else { return };
    let all = screens(&w);
    // No meio da troca o Windows pode não listar nenhum: espera a próxima conferida.
    let Some((true, panel)) = change(app, |c| (changed(&mut c.seen, all), c.panel)) else { return };
    let at = arrange(app);
    if panel { let _ = app.emit_to("ghost", "inside", at); }
    glass(app);
}
/// Guarda os monitores de agora e diz se mudaram. A primeira leitura não é mudança.
#[cfg_attr(not(windows), allow(dead_code))]
fn changed(seen: &mut Vec<Screen>, now: Vec<Screen>) -> bool {
    if now.is_empty() || *seen == now { return false; }
    !std::mem::replace(seen, now).is_empty()
}
/// Só conta o movimento feito pela pessoa; o do sistema, ao perder um monitor, não troca o lugar guardado.
pub fn moved(app: &AppHandle, p: PhysicalPosition<i32>) {
    let Some(inside) = read(app, |c| c.dragged.filter(|t| t.elapsed() < Duration::from_secs(5)).map(|_| c.inside)).flatten() else { return };
    let Some(w) = window(app) else { return };
    let (all, k) = (screens(&w), w.scale_factor().unwrap_or(1.0));
    let turn = change(app, |c| {
        c.dragged = Some(Instant::now());
        c.kept.places.drop_at(&all, p.x + (inside.0 * k).round() as i32, p.y + (inside.1 * k).round() as i32);
        c.moves += 1; c.moves
    });
    let app = app.clone();
    thread::spawn(move || { thread::sleep(Duration::from_millis(500)); if read(&app, |c| c.moves) == turn { save(&app); } });
}

#[cfg(not(windows))]
fn fullscreen() -> bool { false }
/// Pergunta ao Windows, sem privilégio, se há jogo, vídeo ou apresentação em tela cheia.
#[cfg(windows)]
fn fullscreen() -> bool {
    use windows_sys::Win32::{
        Foundation::RECT,
        Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST},
        UI::{Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN}, WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowRect, GWL_STYLE, WS_CAPTION}},
    };
    unsafe {
        let mut q = 0;
        if SHQueryUserNotificationState(&mut q) == 0 && [QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN].contains(&q) { return true; }
        let h = GetForegroundWindow();
        if h.is_null() { return false; }
        let mut r: RECT = std::mem::zeroed();
        let mut m: MONITORINFO = std::mem::zeroed();
        m.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetWindowRect(h, &mut r) == 0 || GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut m) == 0 { return false; }
        let mut b = [0u16; 128];
        let n = GetClassNameW(h, b.as_mut_ptr(), b.len() as i32).max(0) as usize;
        let t = |r: RECT| (r.left, r.top, r.right, r.bottom);
        crate::place::covers(t(r), t(m.rcMonitor), GetWindowLongW(h, GWL_STYLE) as u32 & WS_CAPTION == WS_CAPTION, &String::from_utf16_lossy(&b[..n]))
    }
}

fn face(app: &AppHandle, level: f32) {
    if let Some(state) = read(app, |c| shown(&c.state, c.capturing, c.kept.muted || c.quiet).to_owned()) { let _ = app.emit_to("ghost", "ghost", Face { state, level }); }
}
/// De quantos em quantos segundos a cápsula à vista confere o som.
#[cfg(windows)]
const SOUND_EVERY: u64 = 3;
/// Guarda o que o sistema disse e avisa se mudou. Sem saída de som não há silêncio a mostrar.
fn heard(c: &mut Capsule, now: Option<bool>) -> bool { let now = now == Some(true); std::mem::replace(&mut c.quiet, now) != now }
fn hear_mute(app: &AppHandle) { let now = crate::audio::muted(); if change(app, |c| heard(c, now)) == Some(true) { face(app, 0.0); } }
/// Lê fora da linha das janelas, na hora em que a cápsula aparece ou um pedido muda o som.
pub fn listen_mute(app: &AppHandle) { if cfg!(windows) { let app = app.clone(); thread::spawn(move || hear_mute(&app)); } }
fn mic(app: &AppHandle) -> Mic {
    let m = read(app, |c| Mic { muted: c.kept.muted, capturing: c.capturing }).unwrap_or(Mic { muted: true, capturing: false });
    let _ = app.emit_to("ghost", "mic", m);
    m
}
/// A voz do Windows abre o microfone por fora da página: a cápsula conta do mesmo jeito, e desligar também vale para ela.
pub fn capture(app: &AppHandle, on: bool) { change(app, |c| c.capturing = on); face(app, 0.0); mic(app); }
/// Sem saber, vale desligado.
pub fn muted(app: &AppHandle) -> bool { read(app, |c| c.kept.muted).unwrap_or(true) }
fn mute(app: &AppHandle, on: bool) -> Mic {
    change(app, |c| c.kept.muted = on);
    save(app);
    if let Some(w) = app.get_webview_window("main") { let _ = w.eval(if on { "window.__elonextMic?.(true)" } else { "window.__elonextMic?.(false)" }); }
    face(app, 0.0);
    mic(app)
}

#[tauri::command]
pub fn ghost(app: AppHandle, state: String, level: f32) { cover(&app, |c| c.state = state); face(&app, level); }
#[tauri::command]
pub fn ghost_ready(app: AppHandle) { cover(&app, |c| c.ready = true); face(&app, 0.0); mic(&app); }
#[tauri::command]
pub fn ghost_open(app: AppHandle) { crate::front(&app); }
#[tauri::command]
pub fn ghost_drag(app: AppHandle) { change(&app, |c| c.dragged = Some(Instant::now())); if let Some(w) = window(&app) { let _ = w.start_dragging(); } }
#[tauri::command]
pub fn ghost_center(app: AppHandle) -> (f64, f64) {
    if let Some(w) = window(&app) { let all = screens(&w); change(&app, |c| c.kept.places.center(&all)); }
    save(&app);
    arrange(&app)
}
const STROLL: Duration = Duration::from_secs(8);
/// Passeio pedido no painel: uma ida e volta pelo mesmo monitor, sem tomar o foco nem mudar o lugar guardado.
/// Para na hora se a pessoa mexer nela, se algo começar ou se ela se esconder. Falso: agora não dá.
#[tauri::command]
pub fn ghost_stroll(app: AppHandle) -> bool {
    let Some((w, kept)) = window(&app).zip(read(&app, |c| c.kept.places.clone())) else { return false };
    let all = screens(&w);
    let Some((from, s)) = kept.here(&all).map(|(p, s)| (p, s.clone())) else { return false };
    if !cfg!(windows) || read(&app, resting) != Some(true) { return false; }
    let mine = change(&app, |c| { c.walk += 1; c.walk });
    thread::spawn(move || {
        let start = Instant::now();
        loop {
            let t = start.elapsed().as_secs_f64() / STROLL.as_secs_f64();
            if read(&app, |c| resting(c) && Some(c.walk) == mine) != Some(true) || !w.is_visible().unwrap_or(false) { break; }
            let (x, y) = stroll(from, &s, t);
            if w.set_position(PhysicalPosition::new(x, y)).is_err() || t >= 1.0 { return; }
            thread::sleep(Duration::from_millis(33));
        }
        // Interrompido: quem arrastou ou abriu o painel já decidiu o lugar; nos outros casos ela volta ao seu.
        if read(&app, |c| c.dragged.is_none() && !c.panel && c.card.is_none() && Some(c.walk) == mine) == Some(true) { let a = app.clone(); let _ = app.run_on_main_thread(move || { arrange(&a); }); }
    });
    true
}
/// Em repouso, à vista, com o painel fechado e sem ninguém arrastando.
fn resting(c: &Capsule) -> bool { !c.front && !c.panel && c.card.is_none() && !c.capturing && c.state == "idle" && c.dragged.is_none_or(|t| t.elapsed() > Duration::from_secs(5)) }
/// Desenha o cartão que estiver guardado. Se não couber com leitura, a pergunta fica só na janela principal e a cápsula segue mostrando que algo espera um sim.
fn glass(app: &AppHandle) {
    let Some((w, (Some(card), places))) = window(app).zip(read(app, |c| (c.card.clone(), c.kept.places.clone()))) else { return };
    if !w.is_visible().unwrap_or(false) { return; }
    if places.glass(&screens(&w)).is_none() { change(app, |c| c.card = None); arrange(app); let _ = app.emit_to("ghost", "closed", ()); return; }
    change(app, |c| c.panel = false);
    let at = arrange(app);
    let _ = app.emit_to("ghost", "card", Glass { card, at });
}
/// Da janela principal. Com ela na frente, resposta não vira cartão; a pergunta espera ela sair da frente.
#[tauri::command]
pub fn ghost_card(app: AppHandle, card: Option<Card>) {
    let had = change(&app, |c| { let had = c.card.is_some(); c.card = card.filter(|k| !c.front || k.ask.is_some()); (had, c.card.is_some()) });
    match had { Some((_, true)) => glass(&app), Some((true, false)) => { let _ = app.emit_to("ghost", "closed", ()); arrange(&app); } _ => {} }
}
/// Do cartão. Vale uma vez, só para a pergunta que está na tela; `None` é só fechar.
#[tauri::command]
pub fn ghost_answer(app: AppHandle, id: u64, yes: Option<bool>) {
    let took = change(&app, |c| taken(c, id)).flatten();
    arrange(&app);
    if let Some((yes, w)) = took.filter(|k| k.ask.is_some()).and(yes).zip(app.get_webview_window("main")) { let _ = w.eval(format!("window.__elonextAnswer?.({id},{yes})")); }
}
fn taken(c: &mut Capsule, id: u64) -> Option<Card> { c.card.take_if(|k| k.id == id) }
/// Abre ou fecha o painel e diz onde a cápsula fica dentro da janela.
#[tauri::command]
pub fn ghost_panel(app: AppHandle, open: bool) -> (f64, f64) { change(&app, |c| c.panel = open); arrange(&app) }
#[tauri::command]
pub fn ghost_mute(app: AppHandle, on: bool) -> Mic { mute(&app, on) }
/// A janela principal conta se há captura de verdade e recebe de volta se o microfone está desligado.
#[tauri::command]
pub fn mic_state(app: AppHandle, capturing: bool) -> bool { change(&app, |c| c.capturing = capturing); face(&app, 0.0); mic(&app).muted }
/// Pediram para falar com o microfone desligado. Dá para ligar daqui, mesmo sem a cápsula.
#[tauri::command(async)]
pub fn mic_blocked(app: AppHandle) {
    static ASKING: Mutex<()> = Mutex::new(());
    let Ok(_one) = ASKING.try_lock() else { return };
    if read(&app, |c| c.kept.muted) != Some(true) { return; }
    let mut d = app.dialog().message("Para falar com o ELONEXT, ligue o microfone e toque em Falar de novo.").title("Microfone desligado").buttons(MessageDialogButtons::OkCancelCustom("Ligar microfone".into(), "Deixar desligado".into()));
    if let Some(w) = app.get_webview_window("main") { d = d.parent(&w); }
    if d.blocking_show() { mute(&app, false); }
}

#[tauri::command(async)]
pub fn system_status(app: AppHandle) -> status::Status { status::read(&app.path().home_dir().unwrap_or_else(|_| PathBuf::from("/"))) }

/// A última prévia. Vale uma vez e por dez minutos.
#[derive(Default)]
pub struct Preview(Mutex<Option<(u64, Instant, PathBuf, Vec<temp::Unit>)>>);
#[derive(Serialize)]
pub struct Line { name: String, files: usize, bytes: u64 }
#[derive(Serialize)]
pub struct Plan { id: u64, items: Vec<Line>, files: usize, bytes: u64, kept: usize }
#[derive(Serialize)]
pub struct Cleaned { files: usize, bytes: u64, kept: usize }

/// A pasta temporária da pessoa, pelo caminho fixo do Windows e não pela variável de ambiente, que pode apontar para qualquer lugar.
fn temp_root(app: &AppHandle) -> Result<PathBuf, String> {
    if !cfg!(windows) { return Err("A limpeza só existe no Windows por enquanto.".into()); }
    app.path().local_data_dir().map(|d| d.join("Temp")).map_err(|_| "Não encontrei a pasta temporária.".into())
}
#[tauri::command(async)]
pub fn temp_preview(app: AppHandle, p: State<Preview>) -> Result<Plan, String> {
    let root = temp_root(&app)?;
    let (units, kept) = temp::preview(&root, SystemTime::now(), &temp::free)?;
    let mut last = p.0.lock().map_err(|_| "Tente de novo.")?;
    let id = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    let items: Vec<Line> = units.iter().map(|u| Line { name: u.name.clone(), files: u.files(), bytes: u.bytes() }).collect();
    let plan = Plan { id, files: items.iter().map(|l| l.files).sum(), bytes: items.iter().map(|l| l.bytes).sum(), items, kept };
    *last = Some((id, Instant::now(), root, units));
    Ok(plan)
}
/// Só apaga o que estava na prévia, e só depois do sim em uma janela do sistema. `None`: a pessoa desistiu.
#[tauri::command(async)]
pub fn temp_clean(app: AppHandle, p: State<Preview>, id: u64) -> Result<Option<Cleaned>, String> {
    let last = p.0.lock().map_err(|_| "Tente de novo.")?.take();
    let Some((_, _, root, units)) = last.filter(|l| l.0 == id && l.1.elapsed() < Duration::from_secs(600)) else { return Err("A prévia venceu. Veja de novo o que sai.".into()) };
    let (files, bytes) = (units.iter().map(temp::Unit::files).sum::<usize>(), units.iter().map(temp::Unit::bytes).sum::<u64>());
    let what = if files == 1 { "1 arquivo".to_owned() } else { format!("{files} arquivos") };
    let size = format!("{:.1} MB", bytes as f64 / 1_048_576.0).replace('.', ",");
    let mut d = app.dialog().message(format!("Apagar {what} da pasta temporária ({size})? Não dá para desfazer.")).title("Limpar temporários").buttons(MessageDialogButtons::OkCancelCustom("Apagar".into(), "Cancelar".into()));
    if let Some(w) = window(&app) { d = d.parent(&w); }
    if !d.blocking_show() { return Ok(None); }
    let r = temp::clean(&root, units, SystemTime::now(), &temp::free, &temp::remove);
    Ok(Some(Cleaned { files: r.files, bytes: r.bytes, kept: r.kept }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nunca_diz_ouvindo_sem_captura() {
        assert_eq!(shown("listening", false, false), "idle");
        assert_eq!(shown("listening", true, false), "listening");
        assert_eq!(shown("thinking", false, false), "thinking");
    }
    #[test]
    fn so_passeia_em_repouso() {
        let c = Capsule { state: "idle".into(), ..Default::default() };
        assert!(resting(&c));
        for busy in [Capsule { state: "listening".into(), ..c.clone() }, Capsule { capturing: true, ..c.clone() }, Capsule { panel: true, ..c.clone() }, Capsule { front: true, ..c.clone() }, Capsule { dragged: Some(Instant::now()), ..c.clone() }] { assert!(!resting(&busy)); }
    }
    #[test]
    fn o_cartao_responde_uma_vez_e_so_pela_pergunta_da_tela() {
        let card = Card { id: 7, title: "Enviar para Contato A".into(), under: None, text: Some("Texto de teste".into()), weather: None, ask: Some(Ask { yes: "Enviar".into(), no: "Cancelar".into() }) };
        let mut c = Capsule { state: "idle".into(), card: Some(card), ..Default::default() };
        assert!(!resting(&c), "não passeia com pergunta aberta");
        assert!(taken(&mut c, 6).is_none() && c.card.is_some(), "toque atrasado de outra pergunta");
        assert!(taken(&mut c, 7).is_some());
        assert!(taken(&mut c, 7).is_none(), "segundo toque não envia de novo");
    }
    #[test]
    fn microfone_desligado_so_troca_o_repouso() {
        assert_eq!(shown("idle", false, true), "offline");
        assert_eq!(shown("listening", false, true), "offline");
        for s in ["thinking", "executing", "speaking", "confirm", "done", "error", ""] { assert_eq!(shown(s, false, true), s); }
    }
    #[test]
    fn so_rearruma_quando_os_monitores_mudam() {
        let s = |key: &str, scale: f64| Screen { key: key.into(), x: 0, y: 0, w: 1920, h: 1040, scale, primary: true };
        let mut seen = vec![];
        assert!(!changed(&mut seen, vec![s("A", 1.0), s("B", 1.0)]), "primeira leitura");
        assert!(!changed(&mut seen, vec![s("A", 1.0), s("B", 1.0)]));
        assert!(!changed(&mut seen, vec![]), "no meio da troca");
        assert!(changed(&mut seen, vec![s("A", 1.0)]), "o monitor saiu");
        assert!(changed(&mut seen, vec![s("A", 1.5)]), "a escala mudou");
        assert!(!changed(&mut seen, vec![s("A", 1.5)]));
    }
    #[test]
    fn som_religado_por_fora_tira_do_silencioso() {
        let mut c = Capsule { state: "idle".into(), ..Default::default() };
        let face = |c: &Capsule| shown(&c.state, c.capturing, c.kept.muted || c.quiet).to_owned();
        assert!(heard(&mut c, Some(true)));
        assert_eq!(face(&c), "offline");
        assert!(!heard(&mut c, Some(true)), "sem mudança, sem aviso");
        assert!(heard(&mut c, Some(false)));
        assert_eq!(face(&c), "idle");
        assert!(heard(&mut c, Some(true)) && heard(&mut c, None), "a saída de som foi retirada");
        assert_eq!(face(&c), "idle");
    }
    #[test]
    fn registro_antigo_ou_incompleto_abre() {
        let k: Kept = serde_json::from_str("{}").unwrap();
        assert!(!k.muted && k.places == Places::default());
    }
}
