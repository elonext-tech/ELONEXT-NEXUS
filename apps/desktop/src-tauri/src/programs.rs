//! Abrir os programas instalados. A lista vem do menu Iniciar do Windows: o pedido só escolhe um nome dela,
//! e o que abre é o identificador que o Windows deu. Nada do pedido vira caminho, argumento ou linha de comando.
#[derive(Debug, PartialEq, Clone)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct Program { pub name: String, pub id: String }
#[derive(Debug, PartialEq)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Pick<'a> { One(&'a Program), Many(Vec<&'a str>), None }

/// Sem acento, minúsculo e só com letras e números: "Visual Studio Code" e "visual studio code" são o mesmo nome.
fn plain(s: &str) -> String {
    let s: String = s.to_lowercase().chars().map(|c| match c {
        'á' | 'à' | 'â' | 'ã' | 'ä' => 'a', 'é' | 'è' | 'ê' | 'ë' => 'e', 'í' | 'ì' | 'î' | 'ï' => 'i', 'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o', 'ú' | 'ù' | 'û' | 'ü' => 'u', 'ç' => 'c', 'ñ' => 'n',
        c if c.is_alphanumeric() || c == '+' => c, _ => ' ',
    }).collect();
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}
/// Terminais e o editor do registro ficam fora: abrir um deles por voz não é um pedido comum.
fn closed(plain: &str) -> bool {
    plain.split(' ').any(|w| matches!(w, "cmd" | "powershell" | "pwsh" | "terminal" | "regedit" | "bash" | "wsl" | "wscript" | "cscript"))
        || ["prompt de comando", "command prompt", "editor do registro", "registry editor"].iter().any(|b| plain.contains(b))
}
/// O pedido parece um nome de programa? Caminho, arquivo e símbolo não são.
pub fn asked(name: &str) -> Option<String> {
    let name = name.trim();
    let fine = (2..=60).contains(&name.chars().count()) && name.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '+' | '-' | '&'));
    Some(plain(name)).filter(|p| fine && !p.is_empty() && !closed(p))
}
/// Um item do menu Iniciar que é mesmo um programa: páginas da internet, manuais e desinstaladores também moram lá.
#[cfg_attr(not(windows), allow(dead_code))]
fn listed(p: &Program) -> bool {
    let (name, id) = (plain(&p.name), p.id.to_lowercase());
    !name.is_empty() && !id.is_empty() && !id.contains("://") && !id.chars().any(char::is_control)
        && ![".url", ".txt", ".htm", ".html", ".chm", ".pdf", ".rtf", ".md", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".msc"].iter().any(|e| id.ends_with(e))
        && !name.split(' ').any(|w| w.starts_with("desinstal") || w.starts_with("uninstall")) && !closed(&name) && !closed(&plain(&id))
}
/// O nome inteiro vence. Depois, as palavras pedidas dentro do nome, desde que só um programa as tenha.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn pick<'a>(all: &'a [Program], want: &str) -> Pick<'a> {
    let ok: Vec<_> = all.iter().filter(|p| listed(p)).collect();
    let whole: Vec<_> = ok.iter().filter(|p| plain(&p.name) == want).collect();
    if let Some(p) = whole.first() { return Pick::One(p); }
    let mut some: Vec<_> = ok.into_iter().filter(|p| format!(" {} ", plain(&p.name)).contains(&format!(" {want} "))).collect();
    some.sort_by_key(|p| (plain(&p.name), p.id.clone()));
    some.dedup_by_key(|p| plain(&p.name));
    match some.len() { 0 => Pick::None, 1 => Pick::One(some[0]), _ => Pick::Many(some.iter().take(3).map(|p| p.name.as_str()).collect()) }
}

#[cfg(windows)]
pub fn open(want: &str) -> Result<(), String> {
    let _com = crate::audio::hold();
    let all = installed().map_err(|_| "O Windows não mostrou a lista de programas.")?;
    match pick(&all, want) {
        Pick::One(p) => launch(&p.id),
        Pick::Many(n) => Err(format!("Achei mais de um: {}. Diga o nome completo.", n.join(", "))),
        Pick::None => Err("Não achei esse programa neste computador.".into()),
    }
}
#[cfg(not(windows))]
pub fn open(_: &str) -> Result<(), String> { Err("Este comando é do Windows.".into()) }

#[cfg(windows)]
fn installed() -> windows::core::Result<Vec<Program>> {
    use windows::{core::PWSTR, Win32::{System::Com::CoTaskMemFree, UI::Shell::{BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, SHGetKnownFolderItem, KF_FLAG_DEFAULT, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING}}};
    unsafe fn text(i: &IShellItem, kind: SIGDN) -> Option<String> {
        let p: PWSTR = i.GetDisplayName(kind).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s
    }
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        let mut all = Vec::new();
        while all.len() < 5000 {
            let mut one = [None];
            let _ = items.Next(&mut one, None);
            let [Some(i)] = one else { break };
            if let Some((name, id)) = text(&i, SIGDN_NORMALDISPLAY).zip(text(&i, SIGDN_PARENTRELATIVEPARSING)) { all.push(Program { name, id }); }
        }
        Ok(all)
    }
}
#[cfg(windows)]
fn launch(id: &str) -> Result<(), String> {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, item) = (wide("open"), wide(&format!("shell:AppsFolder\\{id}")));
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), item.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    if r as usize > 32 { Ok(()) } else { Err("O Windows não abriu este programa.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn list() -> Vec<Program> {
        [("Google Chrome", "Chrome"), ("Word", "Microsoft.Office.WINWORD.EXE.15"), ("Calendário", "microsoft.windowscommunicationsapps!cal"), ("Visual Studio Code", "Microsoft.VisualStudioCode"), ("Visual Studio 2022", "VisualStudio.17"),
            ("Desinstalar Jogo", "C:\\Jogo\\unins000.exe"), ("Site do Jogo", "https://jogo.exemplo/"), ("Manual do Jogo", "C:\\Jogo\\manual.pdf"), ("Windows PowerShell", "{1AC1}\\WindowsPowerShell\\v1.0\\powershell.exe"), ("Console Azul", "{1AC1}\\cmd.exe")]
            .map(|(name, id)| Program { name: name.into(), id: id.into() }).into()
    }
    fn found(s: &str) -> Option<String> { match pick(&list(), &asked(s)?) { Pick::One(p) => Some(p.name.clone()), _ => None } }
    #[test]
    fn acha_pelo_nome_ou_pela_palavra() {
        for (s, n) in [("Google Chrome", "Google Chrome"), ("chrome", "Google Chrome"), ("WORD", "Word"), ("calendario", "Calendário"), ("visual studio code", "Visual Studio Code")] { assert_eq!(found(s).as_deref(), Some(n), "{s}"); }
    }
    #[test]
    fn dois_parecidos_viram_pergunta_e_ausente_e_dito() {
        let all = list();
        assert_eq!(pick(&all, "visual studio"), Pick::Many(vec!["Visual Studio 2022", "Visual Studio Code"]));
        for s in ["whatsapp", "chrom", "wor"] { assert_eq!(pick(&all, s), Pick::None, "{s}"); }
    }
    #[test]
    fn terminal_site_manual_e_desinstalador_nao_abrem() {
        for s in ["Desinstalar Jogo", "Site do Jogo", "Manual do Jogo", "Windows PowerShell", "Console Azul"] { assert_eq!(found(s), None, "{s}"); }
    }
    #[test]
    fn so_nome_entra_nunca_caminho_nem_argumento() {
        for s in ["", "a", "/bin/sh", "cmd.exe", "C:\\Windows\\notepad", "word /c calc", "word; reboot", "word\nx", "%TEMP%", "shell:startup", "Prompt de Comando", "editor do registro", "\"word\""] { assert_eq!(asked(s), None, "{s}"); }
        assert_eq!(asked(" Notepad++ ").as_deref(), Some("notepad++"));
    }
    /// A lista de verdade desta máquina, sem abrir nada.
    #[cfg(windows)]
    #[test]
    fn o_windows_mostra_os_programas() {
        let _com = crate::audio::hold();
        match installed() { Ok(all) => { eprintln!("{} itens no menu Iniciar", all.len()); assert!(all.iter().all(|p| !p.id.is_empty())); } Err(e) => eprintln!("sem menu Iniciar nesta máquina, não testado: {e}") }
        assert!(open("programa que nao existe aqui").is_err());
    }
}
