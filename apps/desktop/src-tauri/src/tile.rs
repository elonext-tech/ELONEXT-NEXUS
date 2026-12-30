//! Organizar janelas pelo menu perto do relógio. Lista fechada: mover, dividir, maximizar e desfazer. Nada fecha, e nada lê o conteúdo de outro programa.
#![cfg_attr(not(windows), allow(dead_code))]

/// Lado esquerdo, topo, largura e altura, em pixels da tela.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area { pub x: i32, pub y: i32, pub w: i32, pub h: i32 }
impl Area {
    pub fn half(self, right: bool) -> Area { let w = self.w / 2; if right { Area { x: self.x + w, w: self.w - w, ..self } } else { Area { w, ..self } } }
    fn shared(self, o: Area) -> i64 {
        let side = |a: i32, n: i32, b: i32, m: i32| i64::from(((a + n).min(b + m) - a.max(b)).max(0));
        side(self.x, self.w, o.x, o.w) * side(self.y, self.h, o.y, o.h)
    }
    /// O mesmo lugar em outra área útil, na mesma proporção e sempre inteiro dentro dela.
    fn onto(self, from: Area, to: Area) -> Area {
        let k = |v: i32, a: i32, b: i32| (i64::from(v) * i64::from(b) / i64::from(a.max(1))) as i32;
        let (w, h) = (k(self.w, from.w, to.w).clamp(1, to.w), k(self.h, from.h, to.h).clamp(1, to.h));
        Area { x: (to.x + k(self.x - from.x, from.w, to.w)).clamp(to.x, to.x + to.w - w), y: (to.y + k(self.y - from.y, from.h, to.h)).clamp(to.y, to.y + to.h - h), w, h }
    }
}
/// O monitor em que está a maior parte da janela.
pub fn home(all: &[Area], at: Area) -> Option<usize> { (0..all.len()).rev().max_by_key(|&i| all[i].shared(at)) }
/// Onde a janela fica no monitor seguinte. `None`: só há um.
pub fn next(all: &[Area], at: Area) -> Option<Area> {
    let i = home(all, at).filter(|_| all.len() > 1)?;
    Some(at.onto(all[i], all[(i + 1) % all.len()]))
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Move { Left, Right, Pair, Full, Min, Next, Undo }
/// O que aparece no menu, na ordem.
pub const MENU: [(&str, &str, Move); 7] = [
    ("w-left", "Metade esquerda", Move::Left), ("w-right", "Metade direita", Move::Right), ("w-pair", "As duas últimas lado a lado", Move::Pair),
    ("w-full", "Maximizar", Move::Full), ("w-min", "Minimizar", Move::Min), ("w-next", "Passar para o outro monitor", Move::Next), ("w-undo", "Voltar como estava", Move::Undo),
];
pub fn named(id: &str) -> Option<Move> { MENU.iter().find(|m| m.0 == id).map(|m| m.2) }

#[cfg(windows)]
pub use win::{appeared, run, seen, Seen};
#[cfg(not(windows))]
pub use other::{appeared, run, seen, Seen};
/// Aqui não há como ver as janelas dos outros programas: vale o sistema ter aceitado o pedido.
#[cfg(not(windows))]
mod other {
    pub struct Seen;
    pub fn seen() -> Seen { Seen }
    pub fn appeared(_: &Seen) -> bool { true }
    pub fn run(_: super::Move, _: &[isize]) -> Result<&'static str, &'static str> { Err("Este comando é do Windows.") }
}
#[cfg(windows)]
mod win {
    use super::{home, next, Area, Move};
    use std::{mem::{size_of, zeroed}, ptr::null_mut, sync::Mutex, thread::sleep, time::Duration};
    use windows_sys::{core::BOOL, Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::{Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS}, Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO}},
        UI::WindowsAndMessaging::{EnumWindows, GetForegroundWindow, GetWindowLongW, GetWindowPlacement, GetWindowRect, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, IsZoomed, SetWindowPlacement, SetWindowPos, ShowWindowAsync, GWL_EXSTYLE, GWL_STYLE, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOZORDER, SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE, WINDOWPLACEMENT, WPF_ASYNCWINDOWPLACEMENT, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_THICKFRAME},
    }};

    /// Como estavam as janelas do último movimento. O número do programa evita mexer em outra que herdou o mesmo identificador.
    static BEFORE: Mutex<Vec<(isize, u32, Place)>> = Mutex::new(Vec::new());
    #[derive(Clone, Copy)]
    struct Place(WINDOWPLACEMENT);
    unsafe impl Send for Place {}

    fn area(r: RECT) -> Area { Area { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top } }
    fn owner(h: HWND) -> u32 { let mut p = 0; unsafe { GetWindowThreadProcessId(h, &mut p) }; p }
    /// O retângulo que a pessoa vê e o que o Windows usa, que inclui bordas invisíveis.
    fn rects(h: HWND) -> Option<(Area, Area)> {
        unsafe {
            let (mut all, mut seen): (RECT, RECT) = (zeroed(), zeroed());
            if GetWindowRect(h, &mut all) == 0 { return None; }
            if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS as u32, (&raw mut seen).cast(), size_of::<RECT>() as u32) != 0 { seen = all; }
            Some((area(seen), area(all)))
        }
    }
    fn screens() -> Vec<Area> {
        unsafe extern "system" fn add(m: HMONITOR, _: HDC, _: *mut RECT, to: LPARAM) -> BOOL {
            unsafe {
                let mut i: MONITORINFO = zeroed();
                i.cbSize = size_of::<MONITORINFO>() as u32;
                if GetMonitorInfoW(m, &mut i) != 0 { (*(to as *mut Vec<Area>)).push(area(i.rcWork)); }
            }
            1
        }
        let mut v: Vec<Area> = vec![];
        unsafe { EnumDisplayMonitors(null_mut(), std::ptr::null(), Some(add), (&raw mut v) as LPARAM); }
        v.sort_by_key(|a| (a.x, a.y));
        v
    }
    /// Janelas comuns, da mais recente para a mais antiga: visíveis, com título e que a pessoa também poderia redimensionar.
    fn usable(h: HWND) -> bool {
        unsafe {
            let (style, extra, mut hidden) = (GetWindowLongW(h, GWL_STYLE) as u32, GetWindowLongW(h, GWL_EXSTYLE) as u32, 0u32);
            DwmGetWindowAttribute(h, DWMWA_CLOAKED as u32, (&raw mut hidden).cast(), 4);
            IsWindowVisible(h) != 0 && IsIconic(h) == 0 && hidden == 0 && style & WS_THICKFRAME != 0 && extra & (WS_EX_TOOLWINDOW | WS_EX_TOPMOST) == 0 && GetWindowTextLengthW(h) > 0
        }
    }
    fn recent(skip: &[isize]) -> Vec<HWND> {
        unsafe extern "system" fn add(h: HWND, to: LPARAM) -> BOOL { if usable(h) { unsafe { (*(to as *mut Vec<HWND>)).push(h); } } 1 }
        let mut v: Vec<HWND> = vec![];
        unsafe { EnumWindows(Some(add), (&raw mut v) as LPARAM); }
        v.retain(|h| !skip.contains(&(*h as isize)));
        v
    }
    /// Espera um pouco o outro programa atender. Se ele travou, segue: o ELONEXT não trava junto.
    fn until(ms: u64, f: impl Fn() -> bool) -> bool { for _ in 0..ms / 15 { if f() { return true; } sleep(Duration::from_millis(15)); } f() }
    fn put(h: HWND, to: Area) -> bool {
        unsafe {
            // Maximizada, as bordas invisíveis saem da tela e a conta seria outra: primeiro volta ao tamanho solto.
            if IsZoomed(h) != 0 { ShowWindowAsync(h, SW_RESTORE); until(600, || IsZoomed(h) == 0); }
            let Some((seen, all)) = rects(h) else { return false };
            let (l, t, r, b) = (seen.x - all.x, seen.y - all.y, all.x + all.w - seen.x - seen.w, all.y + all.h - seen.y - seen.h);
            SetWindowPos(h, null_mut(), to.x - l, to.y - t, to.w + l + r, to.h + t + b, SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS) != 0
        }
    }
    fn act(m: Move, windows: &[HWND], all: &[Area]) -> Result<&'static str, &'static str> {
        const NO: &str = "O Windows não deixou mover esta janela.";
        let mut before = BEFORE.lock().map_err(|_| NO)?;
        if m == Move::Undo {
            let old = std::mem::take(&mut *before);
            if old.is_empty() { return Err("Não há o que desfazer."); }
            let mut ok = true;
            for (h, who, mut p) in old {
                let h = h as HWND;
                if owner(h) != who { continue; } // a janela já fechou
                p.0.flags |= WPF_ASYNCWINDOWPLACEMENT;
                ok &= unsafe { SetWindowPlacement(h, &p.0) } != 0;
            }
            return if ok { Ok("Voltou como estava.") } else { Err(NO) };
        }
        let need = if m == Move::Pair { 2 } else { 1 };
        let Some(chosen) = windows.get(..need) else { return Err(if need == 2 { "Abra duas janelas para dividir a tela." } else { "Não há janela aberta para organizar." }) };
        let at = rects(chosen[0]).ok_or(NO)?.0;
        let here = *home(all, at).and_then(|i| all.get(i)).ok_or(NO)?;
        let there = next(all, at);
        if m == Move::Next && there.is_none() { return Err("Só há um monitor ligado."); }
        *before = chosen.iter().filter_map(|&h| unsafe {
            let mut p: WINDOWPLACEMENT = zeroed();
            p.length = size_of::<WINDOWPLACEMENT>() as u32;
            (GetWindowPlacement(h, &mut p) != 0).then(|| (h as isize, owner(h), Place(p)))
        }).collect();
        let h = chosen[0];
        let (left, right) = (here.half(false), here.half(true));
        // O programa pode ter tamanho mínimo; o canto, não: é ele que mostra se a janela foi mesmo para lá.
        let there_now = |h: HWND, to: Area| until(1500, || rects(h).is_some_and(|(a, _)| (a.x - to.x).abs() <= 16 && (a.y - to.y).abs() <= 16));
        let (ok, done) = match (m, there) {
            (Move::Right, _) => (put(h, right) && there_now(h, right), "Janela na metade direita."),
            (Move::Pair, _) => { let a = put(h, left) && there_now(h, left); (put(chosen[1], right) && there_now(chosen[1], right) && a, "As duas janelas estão lado a lado.") }
            (Move::Full, _) => (unsafe { ShowWindowAsync(h, SW_MAXIMIZE); until(1500, || IsZoomed(h) != 0) }, "Janela maximizada."),
            (Move::Min, _) => (unsafe { ShowWindowAsync(h, SW_MINIMIZE); until(1500, || IsIconic(h) != 0) }, "Janela minimizada."),
            (Move::Next, Some(to)) => {
                let big = unsafe { IsZoomed(h) } != 0;
                // Duas vezes: ao mudar de escala, o próprio programa troca de tamanho no caminho.
                let ok = put(h, to) && { sleep(Duration::from_millis(120)); put(h, to) } && there_now(h, to);
                if big { unsafe { ShowWindowAsync(h, SW_MAXIMIZE); } }
                (ok, "Janela no outro monitor.")
            }
            _ => (put(h, left) && there_now(h, left), "Janela na metade esquerda."),
        };
        if ok { Ok(done) } else { Err(NO) }
    }
    /// `skip`: janelas que ficam de fora, como a cápsula. Espera outros programas: chame fora da linha que cuida das janelas.
    pub fn run(m: Move, skip: &[isize]) -> Result<&'static str, &'static str> { act(m, &recent(skip), &screens()) }

    /// As janelas que já existiam e a que estava na frente.
    pub struct Seen(Vec<isize>, isize);
    fn front() -> isize { unsafe { GetForegroundWindow() as isize } }
    pub fn seen() -> Seen { Seen(recent(&[]).into_iter().map(|h| h as isize).collect(), front()) }
    /// Surgiu uma janela nova, ou outra de outro programa veio para a frente?
    pub fn appeared(before: &Seen) -> bool {
        let us = std::process::id();
        until(6000, || {
            let now = front();
            now != 0 && now != before.1 && owner(now as HWND) != us || recent(&[]).iter().any(|&h| !before.0.contains(&(h as isize)) && owner(h) != us)
        })
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use windows_sys::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, DispatchMessageW, PeekMessageW, MSG, PM_REMOVE, WS_OVERLAPPEDWINDOW, WS_VISIBLE};
        fn settle() { for _ in 0..20 { unsafe { let mut m: MSG = zeroed(); while PeekMessageW(&mut m, null_mut(), 0, 0, PM_REMOVE) != 0 { DispatchMessageW(&m); } } sleep(Duration::from_millis(20)); } }
        /// O pedido corre à parte, como no programa, enquanto esta linha atende as janelas.
        fn ask(m: Move, windows: &[HWND], all: &[Area]) -> Result<&'static str, &'static str> {
            let (w, all): (Vec<isize>, _) = (windows.iter().map(|h| *h as isize).collect(), all.to_vec());
            let t = std::thread::spawn(move || act(m, &w.iter().map(|h| *h as HWND).collect::<Vec<_>>(), &all));
            while !t.is_finished() { settle(); }
            settle();
            t.join().unwrap()
        }
        fn window(name: &str) -> HWND {
            let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
            unsafe { CreateWindowExW(0, w("STATIC").as_ptr(), w(name).as_ptr(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 60, 60, 500, 400, null_mut(), null_mut(), null_mut(), std::ptr::null()) }
        }
        fn near(h: HWND, to: Area) { let a = rects(h).unwrap().0; assert!([a.x - to.x, a.y - to.y, a.w - to.w, a.h - to.h].iter().all(|d| d.abs() <= 2), "{a:?} deveria ser {to:?}"); }
        /// Janelas de verdade, no Windows de verdade.
        #[test]
        fn divide_a_tela_e_desfaz() {
            let (a, b) = (window("elonext teste A"), window("elonext teste B"));
            assert!(!a.is_null() && !b.is_null());
            settle();
            assert!(usable(a) && recent(&[a as isize]).contains(&b) && !recent(&[a as isize]).contains(&a));
            let (all, was) = (screens(), rects(a).unwrap().0);
            let here = all[home(&all, was).unwrap()];
            ask(Move::Pair, &[a, b], &all).unwrap();
            near(a, here.half(false)); near(b, here.half(true));
            ask(Move::Undo, &[], &all).unwrap();
            near(a, was);
            assert!(ask(Move::Undo, &[], &all).is_err(), "só desfaz uma vez");
            ask(Move::Full, &[a], &all).unwrap();
            assert!(unsafe { IsZoomed(a) } != 0);
            ask(Move::Right, &[a], &all).unwrap();
            assert!(unsafe { IsZoomed(a) } == 0);
            near(a, here.half(true));
            ask(Move::Min, &[a], &all).unwrap();
            assert!(unsafe { IsIconic(a) } != 0 && !usable(a), "minimizada não entra na próxima escolha");
            ask(Move::Undo, &[], &all).unwrap();
            near(a, here.half(true));
            assert!(ask(Move::Pair, &[a], &all).is_err() && ask(Move::Left, &[], &all).is_err());
            if all.len() == 1 { assert!(ask(Move::Next, &[a], &all).is_err()); }
            unsafe { DestroyWindow(a); DestroyWindow(b); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const A: Area = Area { x: 0, y: 0, w: 1920, h: 1040 };
    const B: Area = Area { x: -1367, y: -200, w: 1367, h: 728 };
    #[test]
    fn metades_cobrem_a_tela_sem_sobra() {
        for a in [A, B] { let (l, r) = (a.half(false), a.half(true)); assert_eq!((l.x, l.w + r.w, l.x + l.w), (a.x, a.w, r.x)); assert_eq!((l.h, r.h), (a.h, a.h)); }
    }
    #[test]
    fn outro_monitor_cabe_inteira_e_da_a_volta() {
        let all = [B, A];
        for at in [A.half(true), A, Area { x: 1800, y: 1000, w: 600, h: 500 }, Area { x: -300, y: -300, w: 5000, h: 5000 }] {
            let n = next(&all, at).unwrap();
            let on = all[home(&all, n).unwrap()];
            assert_ne!(home(&all, n), home(&all, at));
            assert!(n.x >= on.x && n.y >= on.y && n.x + n.w <= on.x + on.w && n.y + n.h <= on.y + on.h, "{n:?}");
        }
        assert_eq!(next(&all, A), Some(B));
        assert_eq!((next(&[A], A), next(&[], A)), (None, None));
    }
    #[test]
    fn fora_de_todos_os_monitores_usa_o_primeiro() { assert_eq!(home(&[B, A], Area { x: 9000, y: 9000, w: 10, h: 10 }), Some(0)); }
    #[test]
    fn menu_so_tem_o_que_esta_na_lista() {
        for (id, _, m) in MENU { assert_eq!(named(id), Some(m)); }
        for bad in ["", "open", "quit", "w-shut", "w-left "] { assert_eq!(named(bad), None); }
    }
}
