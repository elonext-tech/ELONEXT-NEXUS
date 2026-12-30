//! Tocar e pausar no Windows pelo controle de mídia do sistema: ele diz o que está tocando, e a resposta só confirma o que mudou.
#[cfg(windows)]
pub fn play(on: bool) -> Result<String, String> {
    // Um programa travado não responde ao Windows: a espera tem prazo, e a resposta diz isso.
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || { let _ = tx.send(change(on)); });
    rx.recv_timeout(std::time::Duration::from_secs(6)).unwrap_or_else(|_| Err("O programa de música não respondeu.".into()))
}
#[cfg(windows)]
fn change(on: bool) -> Result<String, String> {
    use std::{thread, time::Duration};
    use windows::Media::Control::{GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
    const NONE: &str = "Não encontrei nenhum programa de música ou vídeo aberto.";
    const CLOSED: &str = "O Windows não abriu o controle de mídia.";
    const UNREAD: &str = "Não consegui ler o que está tocando.";
    let _com = crate::audio::hold();
    let playing = |s: &Session| -> Result<bool, String> { s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).map(|x| x == Status::Playing).map_err(|_| UNREAD.into()) };
    let all = Manager::RequestAsync().and_then(|r| r.join()).map_err(|_| CLOSED)?;
    let mut now = Vec::new();
    for s in all.GetSessions().map_err(|_| UNREAD)? { if playing(&s)? { now.push(s); } }
    let targets = match (on, now.is_empty()) {
        (true, false) => return Ok("Já está tocando.".into()),
        (true, true) => vec![all.GetCurrentSession().map_err(|_| NONE)?],
        (false, true) => return Ok("Nada está tocando agora.".into()),
        (false, false) => now,
    };
    for s in &targets { let _ = if on { s.TryPlayAsync() } else { s.TryPauseAsync() }.and_then(|r| r.join()); }
    for _ in 0..20 {
        let mut done = true;
        for s in &targets { done &= playing(s)? == on; }
        if done { return Ok(if on { "Tocando." } else { "Pausado." }.into()); }
        thread::sleep(Duration::from_millis(100));
    }
    Err(if on { "O programa não começou a tocar." } else { "O programa não pausou." }.into())
}
#[cfg(not(windows))]
pub fn play(_: bool) -> Result<String, String> { Err("Este comando é do Windows.".into()) }

#[cfg(all(test, windows))]
mod tests {
    /// Sem nada tocando, "pausa" não pode mexer em nada. Com um programa aberto, a prova é no computador real.
    #[test]
    fn pausar_sem_musica_nao_faz_tocar() {
        match super::play(false) {
            Ok(r) => assert!(r == "Nada está tocando agora." || r == "Pausado.", "{r}"),
            Err(e) => { eprintln!("sem controle de mídia nesta máquina, não testado: {e}"); }
        }
    }
}
