//! Busca só dentro das pastas que a pessoa escolheu no seletor do sistema. A página nunca informa um caminho livre.
use std::fs;
use std::path::{Path, PathBuf};

pub const MAX_RESULTS: usize = 30;
const MAX_VISITED: usize = 50_000;
const MAX_DEPTH: usize = 8;
/// Só documentos e mídia abrem. Lista fechada: tudo que pode executar fica de fora por não estar aqui.
const OPENABLE: &[&str] = &[
    "pdf", "txt", "md", "csv", "doc", "docx", "odt", "rtf", "xls", "xlsx", "ods", "ppt", "pptx", "odp", "png", "jpg", "jpeg", "gif", "webp", "bmp", "mp3", "wav", "ogg", "flac", "m4a", "mp4", "mkv", "webm", "mov", "epub",
];

fn plain(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'ê' | 'è' | 'ë' => 'e',
            'í' | 'î' | 'ï' => 'i',
            'ó' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ü' | 'û' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

pub fn openable(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| OPENABLE.contains(&e.to_lowercase().as_str()))
}

/// Todas as palavras precisam estar no nome. Não segue atalhos nem entra em pasta escondida.
pub fn search(roots: &[PathBuf], query: &str) -> Vec<PathBuf> {
    let query = plain(query);
    let words: Vec<&str> = query.split_whitespace().filter(|w| w.len() > 1).collect();
    if words.is_empty() {
        return vec![];
    }
    let mut found = vec![];
    let mut visited = 0;
    let mut stack: Vec<(PathBuf, usize)> = roots.iter().map(|r| (r.clone(), 0)).collect();
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for e in entries.flatten() {
            visited += 1;
            if visited > MAX_VISITED || found.len() >= MAX_RESULTS {
                return found;
            }
            let name = e.file_name().to_string_lossy().into_owned();
            let Ok(kind) = e.file_type() else { continue };
            if name.starts_with('.') || kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                if depth < MAX_DEPTH {
                    stack.push((e.path(), depth + 1));
                }
            } else {
                let n = plain(&name);
                if openable(&e.path()) && words.iter().all(|w| n.contains(w)) {
                    found.push(e.path());
                }
            }
        }
    }
    found
}

/// Confere de novo na hora de abrir: caminho real, dentro de uma pasta autorizada, de tipo aceito.
pub fn check_open(roots: &[PathBuf], path: &Path) -> Result<PathBuf, String> {
    let real = path.canonicalize().map_err(|_| "O arquivo não existe mais.".to_string())?;
    let inside = roots.iter().filter_map(|r| r.canonicalize().ok()).any(|r| real.starts_with(r));
    if !inside {
        return Err("O arquivo está fora das pastas autorizadas.".into());
    }
    if !real.is_file() || !openable(&real) {
        return Err("Este tipo de arquivo não é aberto por aqui.".into());
    }
    Ok(real)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tree() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        for f in ["ok/Relatório Março.pdf", "ok/sub/relatorio-abril.docx", "ok/relatorio.sh", "ok/.segredo/relatorio.pdf", "fora/relatorio secreto.pdf"] {
            let p = d.path().join(f);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, "x").unwrap();
        }
        d
    }
    #[test]
    fn busca_sem_acento_e_so_na_pasta_autorizada() {
        let d = tree();
        let mut r: Vec<String> = search(&[d.path().join("ok")], "RELATORIO").iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
        r.sort();
        assert_eq!(r, ["Relatório Março.pdf", "relatorio-abril.docx"]);
        assert_eq!(search(&[d.path().join("ok")], "relatório março").len(), 1);
        assert!(search(&[d.path().join("ok")], " a ").is_empty());
        assert!(search(&[], "relatorio").is_empty());
    }
    #[test]
    fn abrir_recusa_fora_da_pasta_executavel_e_caminho_com_volta() {
        let d = tree();
        let roots = [d.path().join("ok")];
        assert!(check_open(&roots, &d.path().join("ok/Relatório Março.pdf")).is_ok());
        for bad in ["fora/relatorio secreto.pdf", "ok/../fora/relatorio secreto.pdf", "ok/relatorio.sh", "ok", "ok/nada.pdf"] {
            assert!(check_open(&roots, &d.path().join(bad)).is_err(), "{bad}");
        }
    }
    #[cfg(unix)]
    #[test]
    fn atalho_nao_fura_a_pasta() {
        let d = tree();
        std::os::unix::fs::symlink(d.path().join("fora/relatorio secreto.pdf"), d.path().join("ok/relatorio atalho.pdf")).unwrap();
        std::os::unix::fs::symlink(d.path().join("fora"), d.path().join("ok/pasta")).unwrap();
        let roots = [d.path().join("ok")];
        assert_eq!(search(&roots, "relatorio").len(), 2);
        assert!(check_open(&roots, &d.path().join("ok/relatorio atalho.pdf")).is_err());
    }
}
