//! Som do Windows: muda e lê de volta. "Feito" só sai quando a leitura confirma.
/// O nível pedido, já dentro de 0 a 100.
pub fn target(now: u8, level: Option<u8>, step: Option<i8>) -> u8 { level.map_or_else(|| (i16::from(now) + i16::from(step.unwrap_or(0))).clamp(0, 100) as u8, |l| l.min(100)) }

#[cfg(windows)]
pub use win::{hold, muted, set_mute, set_volume};
#[cfg(windows)]
mod win {
    use windows::Win32::{Media::Audio::{eMultimedia, eRender, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator}, System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED}};
    /// Só desfaz o que esta linha de execução abriu.
    pub struct Com(bool);
    impl Drop for Com { fn drop(&mut self) { if self.0 { unsafe { CoUninitialize(); } } } }
    fn with<T>(f: impl FnOnce(&IAudioEndpointVolume) -> windows::core::Result<T>) -> windows::core::Result<T> {
        unsafe {
            let _com = hold();
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let out: IAudioEndpointVolume = all.GetDefaultAudioEndpoint(eRender, eMultimedia)?.Activate(CLSCTX_ALL, None)?;
            f(&out)
        }
    }
    /// Quem lê várias vezes segura isto, para o Windows não carregar e descarregar tudo a cada leitura.
    pub fn hold() -> Com { Com(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok()) }
    const NONE: &str = "Não encontrei uma saída de som neste computador.";
    /// `None`: não há saída de som para ler.
    pub fn muted() -> Option<bool> { with(|v| unsafe { v.GetMute() }).ok().map(|b| b.as_bool()) }
    pub fn set_mute(on: bool) -> Result<String, String> {
        let now = with(|v| unsafe { v.SetMute(on, std::ptr::null())?; v.GetMute() }).map_err(|_| NONE)?.as_bool();
        if now == on { Ok(if on { "Som do computador desligado." } else { "Som do computador ligado." }.into()) } else { Err("O Windows não mudou o som.".into()) }
    }
    pub fn set_volume(level: Option<u8>, step: Option<i8>) -> Result<String, String> {
        let read = |v: &IAudioEndpointVolume| unsafe { v.GetMasterVolumeLevelScalar() }.map(|x| (x * 100.0).round() as u8);
        let (want, now, mute) = with(|v| unsafe { let want = super::target(read(v)?, level, step); v.SetMasterVolumeLevelScalar(f32::from(want) / 100.0, std::ptr::null())?; Ok((want, read(v)?, v.GetMute()?.as_bool())) }).map_err(|_| NONE)?;
        if now.abs_diff(want) > 1 { return Err("O Windows não mudou o volume.".into()); }
        Ok(format!("Volume em {now}%.{}", if mute { " O som continua desligado." } else { "" }))
    }
    #[cfg(test)]
    mod tests {
        /// Muda de verdade e deixa como estava. O Actions pode não ter saída de som: aí o erro precisa ser claro.
        #[test]
        fn som_muda_e_volta() {
            match super::muted() {
                None => { assert_eq!(super::set_mute(true), Err(super::NONE.into())); eprintln!("sem saída de som: a mudança real não foi testada"); }
                Some(was) => { super::set_mute(!was).unwrap(); assert_eq!(super::muted(), Some(!was)); super::set_mute(was).unwrap(); assert_eq!(super::muted(), Some(was)); }
            }
        }
    }
}
#[cfg(not(windows))]
pub fn muted() -> Option<bool> { None }
#[cfg(not(windows))]
pub fn set_mute(_: bool) -> Result<String, String> { Err("Este comando é do Windows.".into()) }
#[cfg(not(windows))]
pub fn set_volume(_: Option<u8>, _: Option<i8>) -> Result<String, String> { Err("Este comando é do Windows.".into()) }

#[cfg(test)]
mod tests {
    #[test]
    fn nivel_nunca_passa_do_limite() {
        assert_eq!([super::target(50, Some(31), None), super::target(95, None, Some(10)), super::target(5, None, Some(-10)), super::target(40, None, Some(-10)), super::target(1, Some(200), None)], [31, 100, 0, 30, 100]);
    }
}
