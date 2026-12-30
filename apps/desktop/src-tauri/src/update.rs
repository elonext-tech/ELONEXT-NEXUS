//! Atualização pedida pela pessoa: só da central, por https, com o tamanho, a soma e o editor conferidos antes de abrir o instalador.
//! O arquivo é registrado no Windows como baixado da internet: o SmartScreen e o Defender olham para ele como olhariam no navegador.
#![cfg_attr(not(windows), allow(dead_code))]
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};

/// O instalador tem poucos megabytes; mais do que isto não é ele.
const MAX: u64 = 200 << 20;
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Offer { pub id: String, platform: String, package: String, channel: String, version_code: u64, pub version_name: String, pub size: u64, pub sha256: String }
#[derive(Deserialize)]
struct Feed { #[serde(default)] items: Vec<Offer>, #[serde(default)] update: Option<Offer> }

/// O mesmo número que a central e a compilação usam.
pub fn code(version: &str) -> u64 { let mut v = version.split('.').map(|n| n.parse::<u64>().unwrap_or(0)); let mut n = || v.next().unwrap_or(0); n() * 1_000_000 + n() * 1000 + n() }
/// A versão mais nova que serve a este programa. Do outro canal, de outro sistema, igual ou mais antiga, ou com campo estranho: nenhuma.
pub fn pick(feed: &[u8], now: u64, package: &str, channel: &str) -> Option<Offer> {
    let f: Feed = serde_json::from_slice(feed).ok()?;
    let plain = |s: &str, n: usize| !s.is_empty() && s.len() <= n && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b));
    f.items.into_iter().chain(f.update).filter(|o| o.platform == "windows" && o.package == package && o.channel == channel && o.version_code > now && o.version_code == code(&o.version_name))
        .filter(|o| plain(&o.id, 40) && !o.id.contains('.') && plain(&o.version_name, 20) && (1..=MAX).contains(&o.size) && o.sha256.len() == 64 && o.sha256.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))).max_by_key(|o| o.version_code)
}
/// Endereço dentro da central. Sem https não há de onde baixar.
pub fn place(server: &str, path: &str) -> Result<url::Url, &'static str> {
    const NO: &str = "O endereço da atualização não é o da central.";
    let base = url::Url::parse(server).map_err(|_| NO)?;
    let u = base.join(path).map_err(|_| NO)?;
    if u.scheme() == "https" && u.origin() == base.origin() && u.username().is_empty() && u.password().is_none() { Ok(u) } else { Err(NO) }
}
/// Copia contando e somando. Um byte a mais, a menos ou trocado e o arquivo não serve.
pub fn save(from: &mut dyn Read, to: &mut dyn Write, size: u64, sha: &str) -> Result<(), &'static str> {
    const NET: &str = "O download parou antes do fim. Tente de novo.";
    let (mut sum, mut n, mut b) = (Sha256::new(), 0u64, vec![0u8; 64 << 10]);
    loop {
        let got = from.read(&mut b).map_err(|_| NET)?;
        if got == 0 { break; }
        n += got as u64;
        if n > size { return Err("O instalador chegou diferente do publicado. Nada foi aberto."); }
        sum.update(&b[..got]);
        to.write_all(&b[..got]).map_err(|_| "Não consegui gravar o instalador.")?;
    }
    if n < size { return Err(NET); }
    if sum.finalize().iter().map(|x| format!("{x:02x}")).collect::<String>() != sha { return Err("O instalador chegou diferente do publicado. Nada foi aberto."); }
    Ok(())
}
/// A página oficial de downloads, pedida de dentro do programa, é o pedido de atualizar.
pub fn asked(url: &str, server: &str) -> bool { place(server, "/baixar").is_ok_and(|p| p.as_str() == url) }

#[cfg(windows)]
pub use win::run;
#[cfg(windows)]
mod win {
    use super::{code, pick, place, save, Offer};
    use crate::{edition, signature, SERVER};
    use std::{fs, io::{self, Read}, os::windows::ffi::OsStrExt, path::{Path, PathBuf}, ptr::{null, null_mut}, sync::Mutex};
    use tauri::{AppHandle, Manager};
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    use tauri_plugin_opener::OpenerExt;
    use windows_sys::Win32::Networking::WinHttp::*;

    fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
    struct Handle(*mut core::ffi::c_void);
    impl Drop for Handle { fn drop(&mut self) { if !self.0.is_null() { unsafe { WinHttpCloseHandle(self.0); } } } }
    fn handle(h: *mut core::ffi::c_void) -> io::Result<Handle> { if h.is_null() { Err(io::Error::last_os_error()) } else { Ok(Handle(h)) } }
    /// Resposta 200 em leitura. O Windows confere o certificado do site; redirecionamento não é seguido, para a origem não mudar no caminho.
    pub struct Page { ask: Handle, _site: Handle, _all: Handle }
    pub fn get(u: &url::Url, token: Option<&str>) -> io::Result<Page> {
        let ok = |r: i32| if r == 0 { Err(io::Error::last_os_error()) } else { Ok(()) };
        let host = wide(u.host_str().unwrap_or_default());
        let path = wide(&u[url::Position::BeforePath..url::Position::AfterQuery]);
        unsafe {
            let all = handle(WinHttpOpen(wide(edition::NAME).as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0))?;
            ok(WinHttpSetTimeouts(all.0, 10_000, 10_000, 30_000, 30_000))?;
            let site = handle(WinHttpConnect(all.0, host.as_ptr(), u.port_or_known_default().unwrap_or(443), 0))?;
            let ask = handle(WinHttpOpenRequest(site.0, wide("GET").as_ptr(), path.as_ptr(), null(), null(), null(), if u.scheme() == "https" { WINHTTP_FLAG_SECURE } else { 0 }))?;
            let off = WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES;
            ok(WinHttpSetOption(ask.0, WINHTTP_OPTION_DISABLE_FEATURE, (&raw const off).cast(), 4))?;
            if let Some(t) = token { let h = wide(&format!("authorization: Bearer {t}")); ok(WinHttpAddRequestHeaders(ask.0, h.as_ptr(), u32::MAX, WINHTTP_ADDREQ_FLAG_ADD))?; }
            ok(WinHttpSendRequest(ask.0, null(), 0, null(), 0, 0, 0))?;
            ok(WinHttpReceiveResponse(ask.0, null_mut()))?;
            let (mut status, mut n) = (0u32, 4u32);
            ok(WinHttpQueryHeaders(ask.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, null(), (&raw mut status).cast(), &mut n, null_mut()))?;
            if status != 200 { return Err(io::Error::other(format!("resposta {status}"))); }
            Ok(Page { ask, _site: site, _all: all })
        }
    }
    impl Read for Page {
        fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
            let mut n = 0;
            if unsafe { WinHttpReadData(self.ask.0, b.as_mut_ptr().cast(), b.len() as u32, &mut n) } == 0 { Err(io::Error::last_os_error()) } else { Ok(n as usize) }
        }
    }

    const OFF: &str = "Não consegui falar com a central. Confira a internet e tente de novo.";
    /// O oficial olha a lista pública. O de teste só existe para aparelho ligado a uma conta.
    fn offer(now: &str, token: Option<&str>) -> Result<Option<Offer>, String> {
        let (path, channel) = if edition::TEST { (format!("/v1/updates?platform=windows&package={}&channel=beta&version_code={}", edition::ID, code(now)), "beta") } else { ("/v1/downloads".into(), "stable") };
        let mut feed = vec![];
        get(&place(SERVER, &path)?, token).and_then(|p| p.take(1 << 20).read_to_end(&mut feed)).map_err(|_| OFF)?;
        Ok(pick(&feed, code(now), edition::ID, channel))
    }
    /// COM em apartamento de uma thread só: os serviços do Explorer usados aqui não atendem no outro modo (0x80004002).
    fn solo<T: Send>(f: impl FnOnce() -> T + Send) -> T {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
        std::thread::scope(|s| s.spawn(|| unsafe { let on = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok(); let r = f(); if on { CoUninitialize(); } r }).join()).unwrap_or_else(|e| std::panic::resume_unwind(e))
    }
    /// Registra de onde o arquivo veio e deixa o antivírus olhar: o mesmo serviço que os navegadores usam.
    fn mark(file: &Path, from: &url::Url) -> windows::core::Result<()> {
        use windows::{core::{GUID, HSTRING, PCWSTR}, Win32::{System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER}, UI::Shell::{AttachmentServices, IAttachmentExecute}}};
        solo(|| unsafe {
            CoCreateInstance::<_, IAttachmentExecute>(&AttachmentServices, None, CLSCTX_INPROC_SERVER).and_then(|a| {
                let (f, u) = (HSTRING::from(file), HSTRING::from(from.as_str()));
                a.SetClientGuid(&GUID::from_u128(0x6f1b7a52_3c0e_4d19_9b0a_5e2c8d41e7f3))?;
                a.SetSource(PCWSTR(u.as_ptr()))?;
                a.SetLocalPath(PCWSTR(f.as_ptr()))?;
                a.Save()
            })
        })
    }
    /// Segura o arquivo sem deixar ninguém mudar, trocar ou apagar, e confere de novo por esse mesmo acesso: o que se abre é o que foi conferido.
    fn hold(file: &Path, o: &Offer, own: &signature::Signature) -> Result<fs::File, String> {
        use std::os::windows::fs::OpenOptionsExt;
        let mut f = fs::OpenOptions::new().read(true).share_mode(1 /* FILE_SHARE_READ */).open(file).map_err(|_| "Não consegui abrir o instalador.")?;
        save(&mut f, &mut io::sink(), o.size, &o.sha256)?;
        signature::follows(own, &signature::of(file))?;
        Ok(f)
    }
    /// Baixa e confere tudo; devolve o instalador pronto para abrir.
    fn fetch(dir: &Path, o: &Offer, from: &url::Url, token: Option<&str>, own: &signature::Signature) -> Result<PathBuf, String> {
        const DISK: &str = "Não consegui gravar o instalador.";
        let _ = fs::remove_dir_all(dir);
        fs::create_dir_all(dir).map_err(|_| DISK)?;
        let (part, file) = (dir.join("baixando.tmp"), dir.join(if edition::TEST { "ELONEXT-TESTE.exe" } else { "ELONEXT.exe" }));
        let mut out = fs::File::create(&part).map_err(|_| DISK)?;
        save(&mut get(from, token).map_err(|_| OFF)?, &mut out, o.size, &o.sha256)?;
        drop(out);
        fs::rename(&part, &file).map_err(|_| DISK)?;
        signature::follows(own, &signature::of(&file))?;
        let no = match mark(&file, from) { Ok(()) if file.is_file() => return Ok(file), Ok(()) => "removido".into(), Err(e) => format!("{:08X}", e.code().0) };
        let _ = fs::remove_dir_all(dir);
        Err(format!("O Windows não liberou o instalador ({no}). Nada foi aberto."))
    }
    /// Abre como um duplo clique abriria, com todos os avisos do Windows. `false`: a pessoa ou o sistema não deixou.
    fn open(file: &Path) -> bool {
        use windows_sys::Win32::UI::{Shell::{ShellExecuteExW, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW}, WindowsAndMessaging::SW_SHOWNORMAL};
        let (f, args): (Vec<u16>, _) = (file.as_os_str().encode_wide().chain([0]).collect(), wide("/P /R /UPDATE"));
        solo(|| unsafe {
            let mut i: SHELLEXECUTEINFOW = std::mem::zeroed();
            (i.cbSize, i.fMask, i.lpFile, i.lpParameters, i.nShow) = (size_of::<SHELLEXECUTEINFOW>() as u32, SEE_MASK_NOASYNC, f.as_ptr(), args.as_ptr(), SW_SHOWNORMAL);
            ShellExecuteExW(&mut i) != 0
        })
    }
    fn work(app: &AppHandle) -> Result<String, String> {
        if edition::store() { return app.opener().open_url("ms-windows-store://downloadsandupdates", None::<&str>).map(|()| "Quem atualiza este ELONEXT é a Microsoft Store. Abri a página dela.".into()).map_err(|_| "Abra a Microsoft Store para atualizar.".into()); }
        let token = if edition::TEST { Some(crate::load_token()?.ok_or("Entre na sua conta para receber versões de teste.")?) } else { None };
        let now = app.package_info().version.to_string();
        let Some(o) = offer(&now, token.as_deref())? else { return Ok("O ELONEXT já está na versão mais nova.".into()) };
        let size = format!("{:.1} MB", o.size as f64 / 1_048_576.0).replace('.', ",");
        let mut d = app.dialog().message(format!("Baixar e instalar a versão nova ({size})? O {} fecha e abre de novo. Sua conta, seus ajustes e seus dados continuam aqui.", edition::NAME)).title("Atualizar").buttons(MessageDialogButtons::OkCancelCustom("Atualizar".into(), "Agora não".into()));
        if let Some(w) = app.get_webview_window("main") { d = d.parent(&w); }
        if !d.blocking_show() { return Ok("Tudo bem, fica para depois.".into()); }
        let from = place(SERVER, &format!("{}/{}", if edition::TEST { "/v1/updates" } else { "/v1/downloads" }, o.id))?;
        let dir = app.path().app_local_data_dir().map_err(|_| "Não encontrei onde guardar o instalador.")?.join("atualizacao");
        let own = std::env::current_exe().map_or(signature::Signature::Bad, |p| signature::of(&p));
        let file = fetch(&dir, &o, &from, token.as_deref(), &own)?;
        let _hold = hold(&file, &o, &own)?;
        if !open(&file) { return Err("A instalação não começou. O ELONEXT continua como estava.".into()); }
        app.exit(0);
        Ok("Instalando.".into())
    }
    /// Um pedido de cada vez. O resultado aparece numa janela do sistema, porque o pedido também vem do menu perto do relógio.
    pub fn run(app: &AppHandle) -> Result<String, String> {
        static ONE: Mutex<()> = Mutex::new(());
        let Ok(_one) = ONE.try_lock() else { return Ok("A atualização já está em andamento.".into()) };
        let r = work(app);
        let (Ok(text) | Err(text)) = &r;
        if text != "Instalando." { app.dialog().message(text).title("Atualizar").blocking_show(); }
        r
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::{io::Write, net::TcpListener, thread};
        use sha2::{Digest, Sha256};
        /// Uma central de mentira, só neste computador: responde o que mandarem, uma vez.
        fn once(answer: Vec<u8>) -> url::Url {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            let u = format!("http://127.0.0.1:{}/v1/downloads/a", l.local_addr().unwrap().port());
            thread::spawn(move || { let (mut s, _) = l.accept().unwrap(); let _ = s.read(&mut [0; 4096]); let _ = s.write_all(&answer); });
            u.parse().unwrap()
        }
        fn page(status: &str, len: usize, body: &[u8]) -> Vec<u8> { [format!("HTTP/1.1 {status}\r\ncontent-length: {len}\r\nlocation: http://127.0.0.1:1/\r\nconnection: close\r\n\r\n").as_bytes(), body].concat() }
        fn offer(body: &[u8]) -> Offer { serde_json::from_value(serde_json::json!({ "id": "a", "platform": "windows", "package": edition::ID, "channel": "stable", "version_code": 9, "version_name": "0.0.9", "size": body.len(), "sha256": Sha256::digest(body).iter().map(|x| format!("{x:02x}")).collect::<String>() })).unwrap() }
        #[test]
        fn baixa_confere_e_marca_como_vindo_da_internet() {
            use signature::Signature::{None as Unsigned, Valid};
            let d = tempfile::tempdir().unwrap();
            // Um programa de verdade, sem assinatura: o que não é programa o Windows recusa antes.
            let (dir, body) = (d.path().join("atualizacao"), fs::read(std::env::current_exe().unwrap()).unwrap());
            let mut other = body.clone(); other[0x400] ^= 1;
            assert!(fetch(&dir, &offer(b"nada"), &once(page("200 OK", 4, b"nada")), None, &Unsigned).is_err(), "não é um programa");
            let f = fetch(&dir, &offer(&body), &once(page("200 OK", body.len(), &body)), None, &Unsigned).unwrap();
            assert_eq!(fs::read(&f).unwrap(), body);
            let held = hold(&f, &offer(&body), &Unsigned).unwrap();
            assert!(fs::write(&f, b"x").is_err() && fs::remove_file(&f).is_err() && fs::rename(&f, dir.join("outro.exe")).is_err(), "ninguém troca o que foi conferido");
            drop(held); assert!(hold(&f, &offer(&other), &Unsigned).is_err(), "trocado antes de abrir");
            let zone = fs::read_to_string(format!("{}:Zone.Identifier", f.display())).expect("o Windows precisa saber que veio da internet");
            assert!(zone.contains("ZoneId="), "{zone}");
            assert!(fetch(&dir, &offer(&body), &once(page("200 OK", body.len(), &body)), None, &Valid("ELONEXT".into())).is_err(), "sem assinatura não substitui versão assinada");
            assert!(fetch(&dir, &offer(&body), &once(page("200 OK", body.len(), &other)), None, &Unsigned).is_err(), "soma");
            assert!(fetch(&dir, &offer(&body), &once(page("200 OK", body.len(), &body[..99])), None, &Unsigned).is_err(), "cortado");
            assert!(fetch(&dir, &offer(&body), &once(page("302 Found", 0, b"")), None, &Unsigned).is_err(), "redirecionamento");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const SHA: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; // de "abc"
    fn item(change: impl Fn(&mut serde_json::Value)) -> serde_json::Value {
        let mut v = serde_json::json!({ "id": "rl_Ab-1", "platform": "windows", "package": "tech.elonext.nexus", "channel": "stable", "version_code": 1005, "version_name": "0.1.5", "size": 3, "sha256": SHA, "notes": "x" });
        change(&mut v);
        v
    }
    fn best(items: &[serde_json::Value]) -> Option<String> { pick(&serde_json::to_vec(&serde_json::json!({ "items": items })).unwrap(), 1004, "tech.elonext.nexus", "stable").map(|o| o.version_name) }
    #[test]
    fn numero_igual_ao_da_central() { assert_eq!(["0.1.5", "2.3.4", "1.0.0"].map(code), [1005, 2_003_004, 1_000_000]); }
    #[test]
    fn escolhe_a_mais_nova_deste_programa_e_deste_canal() {
        assert_eq!(best(&[item(|_| ()), item(|v| { v["version_code"] = 1007.into(); v["version_name"] = "0.1.7".into(); })]).as_deref(), Some("0.1.7"));
        let bad: [(&str, serde_json::Value); 10] = [("platform", "android".into()), ("package", "tech.elonext.nexus.teste".into()), ("channel", "beta".into()), ("version_code", 1004.into()), ("version_code", 9999.into()), ("id", "../x".into()), ("id", "".into()), ("size", 0.into()), ("size", (MAX + 1).into()), ("sha256", "ABC".into())];
        for (k, x) in bad { assert_eq!(best(&[item(|v| v[k] = x.clone())]), None, "{k} {x}"); }
        assert_eq!(pick(b"nada", 0, "p", "stable"), None);
        let one = serde_json::json!({ "update": item(|v| { v["channel"] = "beta".into(); v["package"] = "tech.elonext.nexus.teste".into(); }) }).to_string();
        assert!(pick(one.as_bytes(), 1, "tech.elonext.nexus.teste", "beta").is_some());
        assert_eq!(pick(br#"{"update":null}"#, 1, "p", "beta"), None);
    }
    #[test]
    fn so_baixa_da_central_e_por_https() {
        const C: &str = "https://central.exemplo";
        assert_eq!(place(C, "/v1/downloads/a").unwrap().as_str(), "https://central.exemplo/v1/downloads/a");
        for (s, p) in [(C, "https://outro.exemplo/a"), (C, "//outro.exemplo/a"), (C, "http://central.exemplo/a"), (C, "https://a:b@central.exemplo/"), ("http://central.exemplo", "/a"), ("http://localhost:8787", "/a")] { assert!(place(s, p).is_err(), "{s} {p}"); }
        assert!(asked("https://central.exemplo/baixar", C));
        for u in ["https://central.exemplo/baixar?x", "https://outro.exemplo/baixar", "https://central.exemplo/"] { assert!(!asked(u, C), "{u}"); }
    }
    #[test]
    fn arquivo_trocado_cortado_ou_maior_nao_serve() {
        let run = |b: &[u8]| { let mut out = vec![]; save(&mut &b[..], &mut out, 3, SHA).map(|()| out) };
        assert_eq!(run(b"abc").unwrap(), b"abc");
        for b in [&b"abd"[..], b"ab", b"", b"abcd"] { assert!(run(b).is_err(), "{b:?}"); }
    }
}
