//! Qual ELONEXT é este: o oficial, o de teste ou o da Loja. O de teste tem nome, pasta, dados e acesso próprios, e convive com o oficial.
const fn is_test(s: Option<&str>) -> bool { match s { Some(s) => matches!(s.as_bytes(), b"teste"), None => false } }
/// Entra na compilação; a página não consegue trocar.
pub const TEST: bool = is_test(option_env!("ELONEXT_CANAL"));
pub const NAME: &str = if TEST { "ELONEXT TESTE" } else { "ELONEXT" };
/// O do oficial nunca muda: é por ele que o Windows acha a conta e os dados de quem já instalou.
pub const ID: &str = if TEST { "tech.elonext.nexus.teste" } else { "tech.elonext.nexus" };

/// Veio da Microsoft Store? Lá quem assina, atualiza e liga o início automático é o próprio Windows.
#[cfg(windows)]
pub fn store() -> bool {
    use windows_sys::Win32::{Foundation::ERROR_INSUFFICIENT_BUFFER, Storage::Packaging::Appx::GetCurrentPackageFullName};
    let mut n = 0;
    unsafe { GetCurrentPackageFullName(&mut n, std::ptr::null_mut()) == ERROR_INSUFFICIENT_BUFFER }
}
#[cfg(not(windows))]
pub fn store() -> bool { false }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn oficial_mantem_o_identificador_de_quem_ja_instalou() {
        assert_eq!((is_test(None), is_test(Some("")), is_test(Some("teste"))), (false, false, true));
        assert_eq!((NAME, ID), if TEST { ("ELONEXT TESTE", "tech.elonext.nexus.teste") } else { ("ELONEXT", "tech.elonext.nexus") });
        assert!(!store(), "os testes não rodam dentro de um pacote da Loja");
    }
}
