//! Voz do próprio Windows. Falar é local. Ouvir usa o ditado do Windows, que manda o áudio à Microsoft: por isso só
//! funciona depois de um sim dado aqui, no menu perto do relógio, e nunca se liga sozinho. Sem ele, vale o caminho de sempre da página.
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::{atomic::{AtomicU64, Ordering::SeqCst}, Arc, Mutex}};
use tauri::{ipc::Channel, AppHandle, Manager, State};

#[derive(Default, Serialize, Deserialize, Clone, Copy)]
#[serde(default)]
struct Kept { online: bool }
/// Cada pedido tem um número crescente dado pela página. Parar vale também para o que ainda não começou.
#[derive(Default)]
pub struct Turns(AtomicU64);
impl Turns {
    fn stop(&self, id: u64) { self.0.fetch_max(id, SeqCst); }
    fn over(&self, id: u64) -> bool { id <= self.0.load(SeqCst) }
}
#[derive(Default)]
pub struct Voice { hearing: Turns, saying: Turns, one: Mutex<()>, kept: Mutex<Kept> }

/// O que a página recebe enquanto escuta ou fala.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Sign { Open }
/// `other`: nada foi ouvido por aqui, e a página pode seguir pelo caminho dela.
#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Heard { text: Option<String>, problem: Option<String>, other: bool }
impl Heard {
    fn problem(s: &str) -> Self { Self { problem: Some(s.into()), ..Self::default() } }
    fn other() -> Self { Self { other: true, ..Self::default() } }
}
#[derive(Serialize)]
pub struct Ways { hear: bool, say: bool }

/// Só com o sim da pessoa, a fala on-line aceita no Windows, o português instalado e o microfone ligado.
fn ready(yes: bool, accepted: impl FnOnce() -> bool, language: impl FnOnce() -> bool, muted: bool) -> bool { yes && !muted && accepted() && language() }
/// O fim de uma escuta, pelo número que o Windows dá (`SpeechRecognitionResultStatus`).
#[cfg_attr(not(windows), allow(dead_code))]
fn ending(status: i32, text: &str, opened: bool) -> Heard {
    match (status, text.trim()) {
        (0, "") | (4, _) => Heard::problem("Não entendi. Fale de novo, mais perto do microfone."),
        (0, t) => Heard { text: Some(t.into()), ..Heard::default() },
        (5, _) => Heard::default(),
        (7 | 8, _) => Heard::problem("Não ouvi nada."),
        (9, _) => Heard::problem("O reconhecimento de voz precisa de internet."),
        (10, _) => Heard::problem("Não encontrei um microfone."),
        _ => broken(0, opened),
    }
}
/// O Windows recusou. Antes de o microfone abrir, a página ainda pode tentar do jeito dela.
#[cfg_attr(not(windows), allow(dead_code))]
fn broken(code: i32, opened: bool) -> Heard {
    match code as u32 {
        0x8007_0005 => Heard::problem("O microfone não foi autorizado."),
        _ if opened => Heard::problem("A voz não funcionou agora."),
        _ => Heard::other(), // inclui 0x80045509: a fala on-line está desligada no Windows
    }
}

fn file(app: &AppHandle) -> Option<PathBuf> { Some(app.path().app_config_dir().ok()?.join("voice.json")) }
pub fn load(app: &AppHandle) {
    let kept: Kept = file(app).and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if let Ok(mut k) = app.state::<Voice>().kept.lock() { *k = kept; }
}
fn online(app: &AppHandle) -> bool { app.state::<Voice>().kept.lock().is_ok_and(|k| k.online) }
#[cfg_attr(not(windows), allow(dead_code))]
fn choose(app: &AppHandle, on: bool) -> bool {
    let done = file(app).is_some_and(|f| f.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::write(f, serde_json::to_vec(&Kept { online: on })?)).is_ok());
    // Desligar vale na hora mesmo que o disco não aceite; ligar, só se ficou guardado.
    if !on || done { if let Ok(mut k) = app.state::<Voice>().kept.lock() { k.online = on; } }
    done
}

#[tauri::command(async)]
pub fn voice_ways(app: AppHandle) -> Ways { Ways { hear: ready(online(&app), imp::accepted, imp::hears, crate::capsule::muted(&app)), say: imp::says() } }
/// Uma frase. Responde quando ela termina, quando param ou quando não deu.
#[tauri::command(async)]
pub fn voice_hear(app: AppHandle, v: State<Voice>, id: u64, on: Channel<Sign>) -> Heard {
    let Ok(_one) = v.one.try_lock() else { return Heard::problem("Já estou ouvindo.") };
    if !ready(online(&app), imp::accepted, imp::hears, crate::capsule::muted(&app)) { return Heard::other(); }
    // O aviso de que o microfone abriu vem de outra linha de execução: atrasado, não pode acender a cápsula de novo.
    let live = Arc::new(Mutex::new(true));
    let open = { let (app, live) = (app.clone(), live.clone()); move || if live.lock().is_ok_and(|l| *l) { crate::capsule::capture(&app, true); let _ = on.send(Sign::Open); } };
    let r = imp::hear(open, || v.hearing.over(id) || !online(&app) || crate::capsule::muted(&app));
    if let Ok(mut l) = live.lock() { *l = false; }
    crate::capsule::capture(&app, false);
    r
}
#[tauri::command]
pub fn voice_stop(v: State<Voice>, id: u64) { v.hearing.stop(id); }
/// Fala com a voz em português do Windows. Falso: não há, e a página usa a dela.
#[tauri::command(async)]
pub fn voice_say(v: State<Voice>, id: u64, text: String, on: Channel<Sign>) -> bool {
    v.saying.stop(id.saturating_sub(1)); // uma fala por vez: a nova cala a anterior
    let text: String = text.chars().take(8000).collect();
    imp::say(&text, || { let _ = on.send(Sign::Open); }, || v.saying.over(id))
}
#[tauri::command]
pub fn voice_hush(v: State<Voice>, id: u64) { v.saying.stop(id); }

/// Menu perto do relógio: explica, pergunta e guarda. É o único lugar que liga.
#[cfg(windows)]
pub fn ask(app: &AppHandle) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    let say = |text: &str, yes: &str, no: &str| app.dialog().message(text).title("Voz do Windows").buttons(MessageDialogButtons::OkCancelCustom(yes.into(), no.into())).blocking_show();
    if online(app) {
        if say("A voz do Windows está ligada. Quando você toca em Falar, o Windows manda o áudio à Microsoft para virar texto.", "Desligar", "Manter ligada") { choose(app, false); }
        return;
    }
    if !say("Usar o reconhecimento de voz do Windows?\n\nQuando você tocar em Falar, o Windows manda o áudio da frase à Microsoft para virar texto. Você pode desligar aqui quando quiser.", "Usar", "Agora não") { return; }
    if !imp::hears() { say("O Windows deste computador não tem o reconhecimento em português do Brasil. Vou continuar com o jeito atual.", "Entendi", "Fechar"); return; }
    if !choose(app, true) { say("Não consegui guardar a escolha.", "Entendi", "Fechar"); return; }
    if !imp::accepted() && say("Falta uma permissão do próprio Windows: ligue \"Reconhecimento de fala online\" em Privacidade, Fala.", "Abrir Configurações", "Depois") {
        let _ = std::process::Command::new("explorer.exe").arg("ms-settings:privacy-speech").spawn();
    }
}

#[cfg(not(windows))]
mod imp {
    use super::Heard;
    pub fn accepted() -> bool { false }
    pub fn hears() -> bool { false }
    pub fn says() -> bool { false }
    pub fn hear(_: impl Fn() + Send + 'static, _: impl Fn() -> bool) -> Heard { Heard::other() }
    pub fn say(_: &str, _: impl Fn(), _: impl Fn() -> bool) -> bool { false }
}
#[cfg(windows)]
mod imp {
    use super::{broken, ending, Heard};
    use std::{sync::{atomic::{AtomicBool, Ordering::SeqCst}, Arc}, thread::sleep, time::{Duration, Instant}};
    use windows::{core::{Result, HSTRING}, Foundation::TypedEventHandler, Globalization::Language, Media::{Core::MediaSource, Playback::MediaPlayer, SpeechRecognition::{SpeechRecognitionResultStatus, SpeechRecognitionScenario, SpeechRecognitionTopicConstraint, SpeechRecognizer, SpeechRecognizerState}, SpeechSynthesis::{SpeechSynthesizer, VoiceInformation}}};
    const TAG: &str = "pt-BR";
    /// `AsyncStatus::Started`: o tipo mora em outra crate, que o projeto não usa direto.
    const STARTED: i32 = 0;
    const STEP: Duration = Duration::from_millis(40);

    /// A pessoa aceitou a fala on-line nas Configurações do Windows? Só lê; ligar é com ela.
    pub fn accepted() -> bool {
        use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
        let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (key, name, mut v, mut n) = (wide("Software\\Microsoft\\Speech_OneCore\\Settings\\OnlineSpeechPrivacy"), wide("HasAccepted"), 0u32, 4u32);
        unsafe { RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), (&mut v as *mut u32).cast(), &mut n) == 0 && v == 1 }
    }
    pub fn hears() -> bool {
        let _com = crate::audio::hold();
        SpeechRecognizer::SupportedTopicLanguages().is_ok_and(|all| all.into_iter().any(|l| l.LanguageTag().is_ok_and(|t| t.to_string().eq_ignore_ascii_case(TAG))))
    }
    fn voice() -> Option<VoiceInformation> { SpeechSynthesizer::AllVoices().ok()?.into_iter().find(|v| v.Language().is_ok_and(|t| t.to_string().eq_ignore_ascii_case(TAG))) }
    pub fn says() -> bool { let _com = crate::audio::hold(); voice().is_some() }

    pub fn hear(open: impl Fn() + Send + 'static, over: impl Fn() -> bool) -> Heard {
        let _com = crate::audio::hold();
        let opened = Arc::new(AtomicBool::new(false));
        listen(open, over, opened.clone()).unwrap_or_else(|e| broken(e.code().0, opened.load(SeqCst)))
    }
    fn listen(open: impl Fn() + Send + 'static, over: impl Fn() -> bool, opened: Arc<AtomicBool>) -> Result<Heard> {
        let r = SpeechRecognizer::Create(&Language::CreateLanguage(&HSTRING::from(TAG))?)?;
        /// O microfone fecha em qualquer saída.
        struct Close(SpeechRecognizer);
        impl Drop for Close { fn drop(&mut self) { let _ = self.0.Close(); } }
        let r = Close(r);
        r.0.Constraints()?.Append(&SpeechRecognitionTopicConstraint::Create(SpeechRecognitionScenario::Dictation, &HSTRING::from("ditado"))?)?;
        let ready = r.0.CompileConstraintsAsync()?;
        let end = Instant::now() + Duration::from_secs(8);
        while ready.Status()?.0 == STARTED { if over() || Instant::now() > end { let _ = ready.Cancel(); return Ok(if over() { Heard::default() } else { Heard::other() }); } sleep(STEP); }
        if ready.GetResults()?.Status()? != SpeechRecognitionResultStatus::Success { return Ok(Heard::other()); }
        let was = opened.clone();
        // Só diz que está ouvindo quando o Windows diz que abriu o microfone.
        r.0.StateChanged(&TypedEventHandler::<SpeechRecognizer, _>::new(move |_, e: windows::core::Ref<windows::Media::SpeechRecognition::SpeechRecognizerStateChangedEventArgs>| {
            if let Some(e) = e.as_ref() { if e.State()? == SpeechRecognizerState::Capturing && !was.swap(true, SeqCst) { open(); } }
            Ok(())
        }))?;
        if over() { return Ok(Heard::default()); }
        let run = r.0.RecognizeAsync()?;
        let end = Instant::now() + Duration::from_secs(20);
        while run.Status()?.0 == STARTED {
            if over() { let _ = run.Cancel(); return Ok(Heard::default()); }
            if Instant::now() > end { let _ = run.Cancel(); return Ok(Heard::problem("Não consegui ouvir. Toque em Falar de novo.")); }
            sleep(STEP);
        }
        let got = run.GetResults()?;
        // Parou bem na hora em que a frase terminou: o texto é descartado.
        if over() { return Ok(Heard::default()); }
        Ok(ending(got.Status()?.0, &got.Text()?.to_string(), opened.load(SeqCst)))
    }

    pub fn say(text: &str, open: impl Fn(), over: impl Fn() -> bool) -> bool { let _com = crate::audio::hold(); speak(text, open, over).unwrap_or(false) }
    fn speak(text: &str, open: impl Fn(), over: impl Fn() -> bool) -> Result<bool> {
        let Some(v) = voice() else { return Ok(false) };
        let s = SpeechSynthesizer::new()?;
        s.SetVoice(&v)?;
        let sound = s.SynthesizeTextToStreamAsync(&HSTRING::from(text))?.join()?;
        if over() { return Ok(true); }
        let (done, bad) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
        struct Close(MediaPlayer);
        impl Drop for Close { fn drop(&mut self) { let _ = self.0.Pause(); let _ = self.0.Close(); } }
        let p = Close(MediaPlayer::new()?);
        p.0.CommandManager()?.SetIsEnabled(false)?; // não aparece como música: "pausa" continua valendo para a música
        let (a, b) = (done.clone(), bad.clone());
        p.0.MediaEnded(&TypedEventHandler::new(move |_, _| { a.store(true, SeqCst); Ok(()) }))?;
        p.0.MediaFailed(&TypedEventHandler::new(move |_, _| { b.store(true, SeqCst); Ok(()) }))?;
        p.0.SetSource(&MediaSource::CreateFromStream(&sound, &sound.ContentType()?)?)?;
        p.0.Play()?;
        open();
        let end = Instant::now() + Duration::from_secs(900);
        while !done.load(SeqCst) && !over() && Instant::now() < end { if bad.load(SeqCst) { return Ok(false); } sleep(STEP); }
        Ok(true)
    }
    #[cfg(test)]
    mod tests {
        /// Pergunta de verdade ao Windows, sem abrir o microfone nem tocar som.
        #[test]
        fn o_windows_responde_o_que_tem() {
            eprintln!("fala on-line aceita: {}, reconhece pt-BR: {}, voz pt-BR: {}", super::accepted(), super::hears(), super::says());
        }
        #[test]
        fn parado_antes_de_comecar_nao_ouve_nem_fala() {
            let r = super::hear(|| panic!("o microfone abriu"), || true);
            assert!(r.text.is_none(), "{r:?}");
            super::say("teste", || panic!("falou"), || true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sem_o_sim_da_pessoa_nem_pergunta_ao_windows() {
        assert!(!ready(false, || panic!("consultou"), || panic!("consultou"), false));
        assert!(!ready(true, || panic!("consultou"), || true, true), "microfone desligado");
        assert!(!ready(true, || false, || true, false), "fala on-line desligada no Windows");
        assert!(!ready(true, || true, || false, false), "sem português");
        assert!(ready(true, || true, || true, false));
        assert!(!serde_json::from_str::<Kept>("{}").unwrap().online && !Kept::default().online);
    }
    #[test]
    fn parar_vale_ate_para_o_que_nao_comecou() {
        let t = Turns::default();
        assert!(!t.over(7));
        t.stop(7);
        assert!(t.over(7) && t.over(6) && !t.over(8));
        t.stop(3);
        assert!(t.over(7), "um pedido antigo não desfaz");
    }
    #[test]
    fn cada_fim_tem_a_sua_frase() {
        assert_eq!(ending(0, " que horas são ", true).text.as_deref(), Some("que horas são"));
        assert_eq!(ending(5, "", true), Heard::default());
        for s in [0, 4, 7, 8, 9, 10] { let h = ending(s, "", true); assert!(h.text.is_none() && h.problem.is_some() && !h.other, "{s}"); }
        assert_eq!([broken(0x8004_5509u32 as i32, false), ending(6, "", false)], [Heard::other(), Heard::other()]);
        assert!(broken(0x8007_0005u32 as i32, false).problem.is_some());
        assert!(!broken(1, true).other, "depois de ouvir, não grava de novo por outro caminho");
    }
    #[test]
    fn a_pagina_recebe_a_forma_combinada() {
        assert_eq!(serde_json::to_string(&Sign::Open).unwrap(), "\"open\"");
        assert_eq!(serde_json::to_string(&Heard::other()).unwrap(), r#"{"text":null,"problem":null,"other":true}"#);
    }
}
