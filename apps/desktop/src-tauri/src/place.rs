//! Onde a cápsula fica: posição por monitor, sempre visível. Só contas, sem janela.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Tamanhos em pontos lógicos: a cápsula sozinha e a janela com o painel aberto.
pub const CAP: (f64, f64) = (88.0, 50.0);
pub const PANEL: (f64, f64) = (320.0, 560.0);
/// Onde a cápsula fica dentro do cartão de vidro.
pub const INSIDE: (f64, f64) = (8.0, 6.0);
const TOP: f64 = 6.0;

/// Um monitor: área útil em pixels da tela e a escala.
#[derive(Clone, Debug, PartialEq)]
pub struct Screen { pub key: String, pub x: i32, pub y: i32, pub w: i32, pub h: i32, pub scale: f64, pub primary: bool }
impl Screen {
    fn px(&self, v: f64) -> i32 { (v * self.scale).round() as i32 }
    fn has(&self, x: i32, y: i32) -> bool { x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h }
}
/// O que fica guardado: a distância até o canto da área útil, em pontos lógicos, para cada monitor.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Places { pub last: Option<String>, pub at: BTreeMap<String, (f64, f64)> }

fn hold(v: i32, from: i32, room: i32, size: i32) -> i32 { v.clamp(from, from + (room - size).max(0)) }

impl Places {
    /// O último monitor usado; se ele sumiu, o principal. O registro do que sumiu fica, para quando ele voltar.
    fn screen<'a>(&self, all: &'a [Screen]) -> Option<&'a Screen> {
        let name = |k: &str| k.rsplit_once(' ').map(|(n, _)| n.to_owned());
        all.iter().find(|s| Some(&s.key) == self.last.as_ref())
            // O mesmo monitor com outra resolução continua sendo o dela.
            .or_else(|| { let n = name(self.last.as_ref()?)?; all.iter().find(|s| name(&s.key).as_ref() == Some(&n)) }).or_else(|| all.iter().find(|s| s.primary)).or(all.first())
    }
    /// Canto da cápsula e o monitor em que ela está.
    pub fn here<'a>(&self, all: &'a [Screen]) -> Option<((i32, i32), &'a Screen)> { Some((self.spot(all)?, self.screen(all)?)) }
    /// Canto da cápsula, em pixels da tela.
    pub fn spot(&self, all: &[Screen]) -> Option<(i32, i32)> {
        let s = self.screen(all)?;
        let (w, h) = (s.px(CAP.0), s.px(CAP.1));
        let (x, y) = match self.at.get(&s.key) {
            Some(&(x, y)) if x.is_finite() && y.is_finite() => (s.x.saturating_add(s.px(x)), s.y.saturating_add(s.px(y))),
            _ => (s.x + (s.w - w) / 2, s.y + s.px(TOP)),
        };
        Some((hold(x, s.x, s.w, w), hold(y, s.y, s.h, h)))
    }
    /// A pessoa soltou a cápsula aqui. Vale o monitor em que está o meio dela; fora de todos, nada muda.
    pub fn drop_at(&mut self, all: &[Screen], x: i32, y: i32) -> bool {
        let Some(s) = all.iter().find(|s| s.has(x + s.px(CAP.0) / 2, y + s.px(CAP.1) / 2)) else { return false };
        self.at.insert(s.key.clone(), (f64::from(x - s.x) / s.scale, f64::from(y - s.y) / s.scale));
        self.last = Some(s.key.clone());
        true
    }
    /// De volta ao alto e ao centro, no monitor em que ela está.
    pub fn center(&mut self, all: &[Screen]) { if let Some(k) = self.screen(all).map(|s| s.key.clone()) { self.at.remove(&k); } }

    /// Cartão de vidro: nunca mais de um quinto da altura útil nem mais largo que a tela. Devolve o canto da janela e o tamanho em pontos.
    /// `None`: não cabe com leitura, e quem chama abre a janela principal.
    pub fn glass(&self, all: &[Screen]) -> Option<((i32, i32), (f64, f64))> {
        let (s, (cx, cy)) = (self.screen(all)?, self.spot(all)?);
        let (sw, sh) = (f64::from(s.w) / s.scale, f64::from(s.h) / s.scale);
        let size = ((sw * 0.34).clamp(420.0, 620.0).min(sw - 24.0).floor(), (sh * 0.2).min(196.0).floor());
        if size.0 < 360.0 || size.1 < 132.0 { return None; }
        let (w, h) = ((size.0 * s.scale).floor() as i32, (size.1 * s.scale).floor() as i32);
        Some(((hold(cx + s.px(CAP.0) / 2 - w / 2, s.x, s.w, w), hold(cy - s.px(INSIDE.1), s.y, s.h, h)), size))
    }

    /// Janela com o painel: canto da janela e, em pontos lógicos, onde a cápsula fica dentro dela para não sair do lugar.
    /// Sem espaço embaixo, o painel abre para cima; sem espaço nos dois lados, a janela sobe o que faltar.
    pub fn panel(&self, all: &[Screen]) -> Option<((i32, i32), (f64, f64))> {
        let (s, (cx, cy)) = (self.screen(all)?, self.spot(all)?);
        let (w, h) = (s.px(PANEL.0), s.px(PANEL.1));
        let x = hold(cx - (w - s.px(CAP.0)) / 2, s.x, s.w, w);
        let up = cy + h > s.y + s.h && cy + s.px(CAP.1) - h >= s.y;
        let y = if up { cy + s.px(CAP.1) - h } else { hold(cy, s.y, s.h, h) };
        Some(((x, y), (f64::from(cx - x) / s.scale, if up { PANEL.1 - CAP.1 } else { 0.0 })))
    }
}

/// Onde a cápsula está no passeio, de 0 a 1: vai até o lado mais longe do mesmo monitor e volta ao ponto de partida.
pub fn stroll(from: (i32, i32), s: &Screen, t: f64) -> (i32, i32) {
    let (w, h, t) = (s.px(CAP.0), s.px(CAP.1), t.clamp(0.0, 1.0));
    let (left, right) = (s.x, s.x + (s.w - w).max(0));
    let far = if right - from.0 >= from.0 - left { right } else { left };
    let go = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * t).cos();
    let x = from.0 + (f64::from(far - from.0) * go).round() as i32;
    let y = from.1 + (s.scale * 6.0 * (4.0 * std::f64::consts::PI * t).sin()).round() as i32;
    (hold(x, s.x, s.w, w), hold(y, s.y, s.h, h))
}

/// Uma janela cobre o monitor inteiro? Janela maximizada tem barra de título e não conta.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn covers(window: (i32, i32, i32, i32), monitor: (i32, i32, i32, i32), title_bar: bool, class: &str) -> bool {
    const SHELL: [&str; 4] = ["Progman", "WorkerW", "Shell_TrayWnd", "XamlExplorerHostIslandWindow"];
    !title_bar && !SHELL.contains(&class) && window.0 <= monitor.0 && window.1 <= monitor.1 && window.2 >= monitor.2 && window.3 >= monitor.3
}

#[cfg(test)]
mod tests {
    use super::*;
    fn screens() -> Vec<Screen> {
        vec![Screen { key: "A".into(), x: 0, y: 0, w: 1920, h: 1040, scale: 1.0, primary: true }, Screen { key: "B".into(), x: -2560, y: -200, w: 2560, h: 1400, scale: 2.0, primary: false }]
    }
    #[test]
    fn comeca_no_alto_e_no_centro_do_principal() {
        assert_eq!(Places::default().spot(&screens()), Some((916, 6)));
        assert_eq!(Places::default().spot(&[]), None);
    }
    #[test]
    fn lembra_por_monitor_e_volta_quando_ele_some() {
        let (all, mut p) = (screens(), Places::default());
        assert!(p.drop_at(&all, 100, 500));
        assert!(p.drop_at(&all, -2000, 300));
        assert_eq!(p.spot(&all), Some((-2000, 300)));
        assert_eq!(p.spot(&all[..1]), Some((100, 500)), "sem o monitor B, o lugar guardado no A");
        assert_eq!(p.spot(&all), Some((-2000, 300)), "o monitor B voltou");
        let kept: Places = serde_json::from_str(&serde_json::to_string(&p).unwrap()).unwrap();
        assert_eq!(kept, p);
    }
    #[test]
    fn nunca_fica_fora_da_tela() {
        let (mut all, mut p) = (screens(), Places::default());
        assert!(p.drop_at(&all, 1870, 1010));
        assert_eq!(p.spot(&all), Some((1832, 990)));
        all[0].w = 800; all[0].h = 600;
        assert_eq!(p.spot(&all), Some((712, 550)), "a resolução diminuiu");
        assert!(!p.drop_at(&all, 9000, 9000));
        p.at.insert("A".into(), (1e300, -1e300));
        assert_eq!(p.spot(&all), Some((712, 0)), "registro estragado");
    }
    #[test]
    fn escala_ou_resolucao_nova_mantem_o_monitor_e_cabe() {
        let (mut all, mut p) = (screens(), Places::default());
        all[1].key = r"\\.\DISPLAY2 2560x1440".into();
        assert!(p.drop_at(&all, -176, 1100));
        all[1].scale = 1.0;
        assert_eq!(p.spot(&all), Some((-2560 + 1192, 450)), "mesma distância do canto, em pontos");
        all[1].scale = 3.0;
        assert_eq!(p.spot(&all), Some((-264, 1050)), "não sai da tela");
        (all[1].key, all[1].w, all[1].h, all[1].scale) = (r"\\.\DISPLAY2 1920x1080".into(), 1920, 1040, 1.0);
        let (x, _) = p.spot(&all).unwrap();
        assert!((-2560..-640).contains(&x), "continua no segundo monitor: {x}");
    }
    #[test]
    fn passeio_volta_ao_lugar_e_nao_sai_do_monitor() {
        for (s, from) in [(&screens()[0], (916, 6)), (&screens()[0], (1832, 990)), (&screens()[1], (-2000, 300))] {
            assert_eq!((stroll(from, s, 0.0), stroll(from, s, 1.0)), (from, from));
            let far = stroll(from, s, 0.5).0;
            assert!(far == s.x || far == s.x + s.w - s.px(CAP.0), "chega a uma ponta: {far}");
            for i in 0..=100 { let (x, y) = stroll(from, s, f64::from(i) / 100.0); assert!(x >= s.x && y >= s.y && x + s.px(CAP.0) <= s.x + s.w && y + s.px(CAP.1) <= s.y + s.h); }
        }
    }
    #[test]
    fn centro_so_apaga_o_monitor_atual() {
        let (all, mut p) = (screens(), Places::default());
        p.drop_at(&all, 100, 500); p.drop_at(&all, -2000, 300); p.center(&all);
        assert_eq!(p.spot(&all), Some((-2560 + (2560 - 176) / 2, -188)));
        assert_eq!(p.spot(&all[..1]), Some((100, 500)));
    }
    #[test]
    fn painel_cabe_e_a_capsula_nao_sai_do_lugar() {
        let all = screens();
        for (x, y) in [(916, 6), (0, 0), (1832, 990), (1832, 0), (0, 700), (-2000, -100), (-176, 1100)] {
            let mut p = Places::default(); assert!(p.drop_at(&all, x, y));
            let ((wx, wy), (ox, oy)) = p.panel(&all).unwrap(); let s = p.screen(&all).unwrap();
            assert_eq!((wx + s.px(ox), wy + s.px(oy)), p.spot(&all).unwrap());
            assert!(wx >= s.x && wy >= s.y && wx + s.px(PANEL.0) <= s.x + s.w && wy + s.px(PANEL.1) <= s.y + s.h, "{x} {y}");
        }
    }
    #[test]
    fn cartao_nunca_passa_de_um_quinto_da_altura() {
        for (w, h, scale) in [(1920, 1040, 1.0), (1366, 728, 1.0), (2560, 1400, 2.0), (3840, 2080, 1.5), (5120, 1400, 1.0), (1920, 1032, 1.25)] {
            let all = [Screen { key: "A".into(), x: -300, y: 40, w, h, scale, primary: true }];
            for (x, y) in [(500, 46), (-300, 40), (w - 400, h - 60)] {
                let mut p = Places::default(); assert!(p.drop_at(&all, x, y));
                let ((wx, wy), (a, b)) = p.glass(&all).unwrap();
                let (pw, ph) = ((a * scale) as i32, (b * scale) as i32);
                assert!(ph * 5 <= h, "{w}x{h}: {ph}"); assert!((360.0..=620.0).contains(&a));
                assert!(wx >= -300 && wy >= 40 && wx + pw <= w - 300 && wy + ph <= h + 40, "{w}x{h}");
            }
        }
        let low = [Screen { key: "A".into(), x: 0, y: 0, w: 1366, h: 728, scale: 1.5, primary: true }];
        assert_eq!(Places::default().glass(&low), None, "sem leitura, sem cartão");
    }
    #[test]
    fn painel_no_meio_de_tela_baixa_sobe_para_caber() {
        let all = [Screen { key: "A".into(), x: 0, y: 0, w: 1366, h: 728, scale: 1.0, primary: true }];
        let mut p = Places::default(); p.drop_at(&all, 600, 400);
        assert_eq!(p.panel(&all), Some(((484, 168), (116.0, 0.0))));
        assert_eq!(p.spot(&all), Some((600, 400)), "ao fechar, volta");
    }
    #[test]
    fn tela_cheia_nao_confunde_maximizada_nem_area_de_trabalho() {
        let m = (0, 0, 1920, 1080);
        assert!(covers(m, m, false, "Jogo"));
        assert!(covers((-1, -1, 1921, 1081), m, false, "Chrome_WidgetWin_1"));
        assert!(!covers((-8, -8, 1928, 1088), m, true, "Chrome_WidgetWin_1"), "maximizada");
        assert!(!covers((0, 0, 1920, 1040), m, false, "Jogo"));
        assert!(!covers(m, m, false, "WorkerW") && !covers(m, m, false, "Progman"));
    }
}
