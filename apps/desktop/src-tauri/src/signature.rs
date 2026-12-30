//! Quem assinou um arquivo, segundo o próprio Windows (WinVerifyTrust). Nada aqui pula o SmartScreen nem o Defender.
#![cfg_attr(not(windows), allow(dead_code))]
#[derive(Clone, Debug, PartialEq)]
pub enum Signature { /** Sem assinatura. */ None, /** Válida, com o nome do editor. */ Valid(String), /** Alterada, vencida, revogada ou de quem o Windows não conhece. */ Bad }
/// O arquivo novo pode substituir este programa? Depois da primeira versão assinada, só o mesmo editor.
pub fn follows(own: &Signature, new: &Signature) -> Result<(), &'static str> {
    use Signature::{Bad, None, Valid};
    match (own, new) {
        (_, Bad) => Err("A assinatura do instalador não é válida."),
        (Bad, _) => Err("A assinatura deste programa não pôde ser conferida. Baixe o ELONEXT de novo pela página oficial."),
        (Valid(_), None) => Err("O instalador não está assinado."),
        (Valid(a), Valid(b)) if a != b => Err("O instalador foi assinado por outro editor."),
        _ => Ok(()),
    }
}

#[cfg(windows)]
pub fn of(path: &std::path::Path) -> Signature {
    use std::{mem::{size_of, zeroed}, os::windows::ffi::OsStrExt, ptr::{null, null_mut}};
    use windows_sys::Win32::{Foundation::TRUST_E_NOSIGNATURE, Security::{Cryptography::{CertGetNameStringW, CERT_NAME_SIMPLE_DISPLAY_TYPE}, WinTrust::{
        WTHelperGetProvSignerFromChain, WTHelperProvDataFromStateData, WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_FILE_INFO, WTD_CHOICE_FILE, WTD_REVOKE_WHOLECHAIN, WTD_STATEACTION_CLOSE, WTD_STATEACTION_VERIFY, WTD_UI_NONE,
    }}};
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    unsafe {
        let mut file: WINTRUST_FILE_INFO = zeroed();
        file.cbStruct = size_of::<WINTRUST_FILE_INFO>() as u32;
        file.pcwszFilePath = wide.as_ptr();
        let mut d: WINTRUST_DATA = zeroed();
        d.cbStruct = size_of::<WINTRUST_DATA>() as u32;
        (d.dwUIChoice, d.fdwRevocationChecks, d.dwUnionChoice, d.dwStateAction) = (WTD_UI_NONE, WTD_REVOKE_WHOLECHAIN, WTD_CHOICE_FILE, WTD_STATEACTION_VERIFY);
        d.Anonymous.pFile = &mut file;
        let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        let r = WinVerifyTrust(null_mut(), &mut action, (&raw mut d).cast());
        let name = || {
            let p = WTHelperProvDataFromStateData(d.hWVTStateData);
            let s = if p.is_null() { null_mut() } else { WTHelperGetProvSignerFromChain(p, 0, 0, 0) };
            if s.is_null() || (*s).csCertChain == 0 { return None; }
            let c = (*(*s).pasCertChain).pCert;
            let mut b = [0u16; 256];
            let n = CertGetNameStringW(c, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, null(), b.as_mut_ptr(), b.len() as u32) as usize;
            (n > 1).then(|| String::from_utf16_lossy(&b[..n - 1]))
        };
        let out = match r { 0 => name().map_or(Signature::Bad, Signature::Valid), TRUST_E_NOSIGNATURE => Signature::None, _ => Signature::Bad };
        d.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(null_mut(), &mut action, (&raw mut d).cast());
        out
    }
}

#[cfg(test)]
mod tests {
    use super::{Signature::{Bad, None, Valid}, *};
    #[test]
    fn so_o_mesmo_editor_substitui_uma_versao_assinada() {
        let (a, b) = (Valid("ELONEXT".into()), Valid("Outro".into()));
        assert!(follows(&None, &None).is_ok(), "enquanto não há identidade, vale a soma e a origem");
        assert!(follows(&None, &a).is_ok(), "a primeira versão assinada chega a quem tem a sem assinatura");
        assert!(follows(&a, &a).is_ok());
        for (own, new) in [(&a, &None), (&a, &b), (&a, &Bad), (&None, &Bad), (&Bad, &a), (&Bad, &None)] { assert!(follows(own, new).is_err(), "{own:?} {new:?}"); }
    }
    /// O PowerShell do Actions traz a assinatura da Microsoft dentro do arquivo: serve de prova sem inventar certificado.
    #[cfg(windows)]
    #[test]
    fn le_a_assinatura_de_verdade_e_percebe_a_alterada() {
        assert_eq!(of(&std::env::current_exe().unwrap()), None);
        let real = std::path::Path::new(r"C:\Program Files\PowerShell\7\pwsh.exe");
        if !real.exists() { assert!(std::env::var_os("GITHUB_ACTIONS").is_none(), "o Actions precisa ter o PowerShell 7"); return; }
        assert!(matches!(of(real), Valid(n) if n.starts_with("Microsoft")));
        let d = tempfile::tempdir().unwrap();
        let copy = d.path().join("alterado.exe");
        let mut b = std::fs::read(real).unwrap();
        b[0x500] ^= 1;
        std::fs::write(&copy, b).unwrap();
        assert_eq!(of(&copy), Bad);
    }
}
