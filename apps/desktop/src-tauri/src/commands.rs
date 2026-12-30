//! Lista fechada de ações. O texto da pessoa ou de um modelo nunca vira linha de comando: cada ação tem tipo, limite e programa fixo.
use crate::tile::Move;
use serde::Deserialize;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "name", content = "args", rename_all = "snake_case", deny_unknown_fields)]
pub enum Command {
    OpenSite { url: String },
    OpenApp { app: String },
    SetTimer { seconds: u64 },
    Media { action: Media },
    Volume { level: Option<u8>, step: Option<i8> },
    Mute { on: bool },
    OpenFolder { folder: Folder },
    Window { to: Move },
}
/// As pastas que todo computador tem. A página diz qual; o caminho quem sabe é o sistema.
#[derive(Debug, Deserialize, PartialEq, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum Folder { Downloads, Documents, Pictures, Music, Videos, Desktop }
#[derive(Debug, Deserialize, PartialEq, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum Media { Play, Pause, Next, Previous }

/// O que já está pronto para executar: nada aqui veio de texto livre, salvo o endereço validado.
#[derive(Debug, PartialEq)]
pub enum Action {
    Url(String),
    /// Tenta cada programa na ordem, com argumentos fixos e sem shell.
    Program(Vec<(&'static str, Vec<String>)>),
    /// Um programa do menu Iniciar, pelo nome já conferido. Quem escolhe o que abrir é a lista do Windows.
    Installed(String),
    Timer(u64),
    /// Tecla de mídia do Windows.
    Key(u8),
    /// Tocar ou pausar no Windows.
    Play(bool),
    Volume(Option<u8>, Option<i8>),
    Mute(bool),
    Folder(Folder),
    Window(Move),
}
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Os { Linux, Windows, Macos }
pub const fn os() -> Os {
    if cfg!(windows) { Os::Windows } else if cfg!(target_os = "macos") { Os::Macos } else { Os::Linux }
}
impl Os {
    pub fn id(self) -> &'static str { match self { Os::Linux => "linux", Os::Windows => "windows", Os::Macos => "macos" } }
    pub fn commands(self) -> &'static [&'static str] {
        match self {
            Os::Macos => &["open_site", "open_app", "open_folder", "set_timer", "volume"],
            Os::Linux => &["open_site", "open_app", "open_folder", "set_timer", "volume", "media"],
            Os::Windows => &["open_site", "open_app", "open_folder", "set_timer", "volume", "media", "mute", "window"],
        }
    }
}

fn p(prog: &'static str, args: &[&str]) -> (&'static str, Vec<String>) { (prog, args.iter().map(|a| a.to_string()).collect()) }

fn app(os: Os, name: &str) -> Option<Action> {
    let kind = match name.trim().to_lowercase().as_str() {
        "calculadora" => 0,
        "arquivos" | "pasta" | "pastas" | "explorador" | "finder" => 1,
        "bloco de notas" | "editor" | "editor de texto" | "notas" => 2,
        "configuracoes" | "configurações" | "ajustes" => 3,
        "paint" | "desenho" => 4,
        "captura de tela" | "ferramenta de captura" => 5,
        "relogio" | "relógio" | "alarmes" => 6,
        "navegador" | "internet" => return Some(Action::Url("https://duckduckgo.com/".into())),
        _ => return None,
    };
    Some(match (os, kind) {
        (Os::Windows, 4) => Action::Program(vec![p("mspaint.exe", &[])]),
        (Os::Windows, 5) => Action::Program(vec![p("explorer.exe", &["ms-screenclip:"])]),
        (Os::Windows, 6) => Action::Program(vec![p("explorer.exe", &["ms-clock:"])]),
        (_, 4..) => return None,
        (Os::Windows, 3) => Action::Program(vec![p("explorer.exe", &["ms-settings:"])]),
        (Os::Windows, k) => Action::Program(vec![p(["calc.exe", "explorer.exe", "notepad.exe"][k], &[])]),
        (Os::Macos, k) => Action::Program(vec![p("/usr/bin/open", &["-a", ["Calculator", "Finder", "TextEdit", "System Settings"][k]])]),
        (Os::Linux, 0) => Action::Program(vec![p("gnome-calculator", &[]), p("kcalc", &[]), p("mate-calc", &[]), p("galculator", &[])]),
        (Os::Linux, 1) => Action::Program(vec![p("nautilus", &[]), p("dolphin", &[]), p("nemo", &[]), p("thunar", &[]), p("pcmanfm", &[])]),
        (Os::Linux, 2) => Action::Program(vec![p("gnome-text-editor", &[]), p("gedit", &[]), p("kate", &[]), p("xed", &[]), p("mousepad", &[])]),
        (Os::Linux, _) => Action::Program(vec![p("gnome-control-center", &[]), p("systemsettings", &[]), p("xfce4-settings-manager", &[])]),
    })
}

/// Valida e traduz. É aqui que todo pedido da página é recusado ou aceito.
pub fn plan(os: Os, c: &Command) -> Result<Action, String> {
    match c {
        Command::OpenSite { url } => {
            let u = url::Url::parse(url).map_err(|_| "Endereço inválido.")?;
            if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none() || !u.username().is_empty() || u.password().is_some() {
                return Err("Só abro sites comuns.".into());
            }
            Ok(Action::Url(u.into()))
        }
        Command::OpenApp { app: name } => app(os, name).or_else(|| crate::programs::asked(name).filter(|_| os == Os::Windows).map(Action::Installed)).ok_or_else(|| "Este aplicativo não está na lista autorizada.".into()),
        Command::SetTimer { seconds } if (1..=86_400).contains(seconds) => Ok(Action::Timer(*seconds)),
        Command::SetTimer { .. } => Err("O temporizador vai de um segundo a um dia.".into()),
        Command::Media { action } => match os {
            Os::Linux => Ok(Action::Program(vec![p("playerctl", &[match action { Media::Play => "play", Media::Pause => "pause", Media::Next => "next", Media::Previous => "previous" }])])),
            // A tecla do Windows é uma só para tocar e pausar: "pausa" com a música parada faria tocar. Estes dois vão pelo controle de mídia.
            Os::Windows => Ok(match action { Media::Play => Action::Play(true), Media::Pause => Action::Play(false), Media::Next => Action::Key(0xB0), Media::Previous => Action::Key(0xB1) }),
            Os::Macos => Err("Controle de mídia ainda não existe no macOS.".into()),
        },
        Command::Volume { level, step } => volume(os, *level, *step),
        Command::OpenFolder { folder } => Ok(Action::Folder(*folder)),
        Command::Mute { on } if os == Os::Windows => Ok(Action::Mute(*on)),
        Command::Window { to } if os == Os::Windows => Ok(Action::Window(*to)),
        Command::Mute { .. } | Command::Window { .. } => Err("Este comando é do Windows.".into()),
    }
}
fn volume(os: Os, level: Option<u8>, step: Option<i8>) -> Result<Action, String> {
    let (level, step) = match (level, step) {
        (Some(l), None) if l <= 100 => (Some(l), 0),
        (None, Some(s)) if (-100..=100).contains(&s) && s != 0 => (None, s),
        _ => return Err("O volume vai de 0 a 100.".into()),
    };
    let size = step.unsigned_abs();
    Ok(match os {
        Os::Linux => {
            let (w, a) = match level { Some(l) => (format!("{l}%"), format!("{l}%")), None => (format!("{size}%{}", if step > 0 { '+' } else { '-' }), format!("{step:+}%")) };
            Action::Program(vec![p("wpctl", &["set-volume", "-l", "1.0", "@DEFAULT_AUDIO_SINK@", &w]), p("pactl", &["set-sink-volume", "@DEFAULT_SINK@", &a])])
        }
        Os::Macos => {
            let script = match level { Some(l) => format!("set volume output volume {l}"), None => format!("set volume output volume ((output volume of (get volume settings)) + ({step}))") };
            Action::Program(vec![p("/usr/bin/osascript", &["-e", &script])])
        }
        Os::Windows => Action::Volume(level, (step != 0).then_some(step)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pausar_nunca_vira_tocar_no_windows() {
        let of = |action| plan(Os::Windows, &Command::Media { action }).unwrap();
        assert_eq!([of(Media::Play), of(Media::Pause)], [Action::Play(true), Action::Play(false)]);
    }
    const ALL: [Os; 3] = [Os::Linux, Os::Windows, Os::Macos];
    fn parse(s: &str) -> Result<Command, serde_json::Error> { serde_json::from_str(s) }

    #[test]
    fn so_comandos_da_lista_e_com_a_forma_certa() {
        assert_eq!(parse(r#"{"name":"volume","args":{"level":30}}"#).unwrap(), Command::Volume { level: Some(30), step: None });
        assert_eq!(parse(r#"{"name":"window","args":{"to":"left"}}"#).unwrap(), Command::Window { to: Move::Left });
        assert_eq!(parse(r#"{"name":"open_folder","args":{"folder":"downloads"}}"#).unwrap(), Command::OpenFolder { folder: Folder::Downloads });
        for bad in [r#"{"name":"shell","args":{"cmd":"rm -rf /"}}"#, r#"{"name":"open_app","args":{"app":"calculadora","args":["x"]}}"#, r#"{"name":"volume","args":{"level":900}}"#, r#"{"name":"media","args":{"action":"; reboot"}}"#, r#"{"name":"open_app"}"#,
            r#"{"name":"window","args":{"to":"close"}}"#, r#"{"name":"open_folder","args":{"folder":"C:\\Windows"}}"#, r#"{"name":"open_folder","args":{"folder":"downloads","path":"/etc"}}"#] {
            assert!(parse(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn site_so_http_sem_credencial() {
        for os in ALL {
            assert_eq!(plan(os, &Command::OpenSite { url: "https://wikipedia.org".into() }), Ok(Action::Url("https://wikipedia.org/".into())));
            for bad in ["file:///etc/passwd", "javascript:alert(1)", "https://a:b@banco.com", "ms-settings:", "wikipedia.org", "smb://x/y"] {
                assert!(plan(os, &Command::OpenSite { url: bad.into() }).is_err(), "{bad}");
            }
        }
    }
    #[test]
    fn aplicativo_so_da_lista_e_nunca_por_caminho() {
        for os in ALL {
            assert!(matches!(plan(os, &Command::OpenApp { app: " Calculadora ".into() }), Ok(Action::Program(_))));
            for bad in ["/bin/sh", "cmd.exe", "powershell", "calculadora; reboot", "terminal", ""] {
                assert!(plan(os, &Command::OpenApp { app: bad.into() }).is_err(), "{bad}");
            }
        }
    }
    #[test]
    fn programas_do_windows_nao_aparecem_em_outro_sistema() {
        for a in ["paint", "Captura de tela", "relógio"] { for os in ALL { assert_eq!(plan(os, &Command::OpenApp { app: a.into() }).is_ok(), os == Os::Windows, "{a} {os:?}"); } }
    }
    #[test]
    fn programa_instalado_so_no_windows_e_so_pelo_nome() {
        for os in ALL { assert_eq!(plan(os, &Command::OpenApp { app: "WhatsApp".into() }).ok(), (os == Os::Windows).then(|| Action::Installed("whatsapp".into())), "{os:?}"); }
        assert!(matches!(plan(Os::Windows, &Command::OpenApp { app: "calculadora".into() }), Ok(Action::Program(_))), "a lista fixa vem antes");
    }
    #[test]
    fn limites_de_tempo_e_volume() {
        for os in ALL {
            for s in [0, 86_401] { assert!(plan(os, &Command::SetTimer { seconds: s }).is_err()); }
            for (l, s) in [(None, None), (Some(101), None), (Some(5), Some(5)), (None, Some(0)), (None, Some(-128))] { assert!(plan(os, &Command::Volume { level: l, step: s }).is_err(), "{l:?} {s:?}"); }
        }
        assert_eq!(plan(Os::Linux, &Command::Volume { level: None, step: Some(-10) }), Ok(Action::Program(vec![p("wpctl", &["set-volume", "-l", "1.0", "@DEFAULT_AUDIO_SINK@", "10%-"]), p("pactl", &["set-sink-volume", "@DEFAULT_SINK@", "-10%"])])));
        assert_eq!(plan(Os::Windows, &Command::Volume { level: Some(30), step: None }), Ok(Action::Volume(Some(30), None)));
    }
    #[test]
    fn cada_sistema_so_anuncia_o_que_faz() {
        for os in ALL {
            for (name, c) in [("media", Command::Media { action: Media::Next }), ("mute", Command::Mute { on: true }), ("window", Command::Window { to: Move::Left }), ("open_folder", Command::OpenFolder { folder: Folder::Downloads })] {
                assert_eq!(os.commands().contains(&name), plan(os, &c).is_ok(), "{name} {os:?}");
            }
        }
    }
}
