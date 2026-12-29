//! Limpeza da pasta temporária da própria pessoa, sempre em duas etapas: prévia e, depois da confirmação, só o que estava nela.
//! Cada item da pasta sai inteiro ou fica inteiro: um arquivo em uso, recente ou um atalho de pasta dentro dele mantém tudo.
use std::{fs, io, path::{Path, PathBuf}, time::{Duration, SystemTime}};

pub const AGE: Duration = Duration::from_secs(24 * 3600);
const MANY: usize = 20_000;

#[derive(Clone, Debug, PartialEq)]
pub struct Item { pub path: PathBuf, pub len: u64, pub changed: SystemTime }
#[derive(Clone, Debug, PartialEq)]
pub struct Unit { pub name: String, path: PathBuf, files: Vec<Item>, dirs: Vec<PathBuf> }
impl Unit {
    pub fn bytes(&self) -> u64 { self.files.iter().map(|f| f.len).sum() }
    pub fn files(&self) -> usize { self.files.len() }
}
#[derive(Debug, Default, PartialEq)]
pub struct Done { pub files: usize, pub bytes: u64, pub kept: usize }

/// Atalho, junção ou qualquer outro desvio do sistema de arquivos.
fn detour(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    { use std::os::windows::fs::MetadataExt; if m.file_attributes() & 0x400 != 0 { return true; } }
    m.file_type().is_symlink()
}
/// O mais recente entre criação e alteração: um instalador extraído agora traz datas antigas.
fn newest(m: &fs::Metadata) -> Option<SystemTime> { let t = m.modified().ok()?; Some(m.created().map_or(t, |c| c.max(t))) }

/// Lê um item sem seguir desvios. `None`: algo nele manda manter.
fn unit(path: PathBuf, now: SystemTime, free: &dyn Fn(&Path) -> bool) -> Option<Unit> {
    let mut u = Unit { name: path.file_name()?.to_string_lossy().into_owned(), path: path.clone(), files: vec![], dirs: vec![] };
    let mut todo = vec![path];
    while let Some(p) = todo.pop() {
        if u.files.len() + u.dirs.len() + todo.len() > MANY { return None; }
        let m = fs::symlink_metadata(&p).ok()?;
        if detour(&m) { return None; }
        if m.is_dir() {
            for e in fs::read_dir(&p).ok()? { todo.push(e.ok()?.path()); }
            u.dirs.push(p);
        } else if m.is_file() {
            let changed = newest(&m)?;
            if now.duration_since(changed).ok()? < AGE || !free(&p) { return None; }
            u.files.push(Item { path: p, len: m.len(), changed });
        } else { return None; }
    }
    u.files.sort_by(|a, b| a.path.cmp(&b.path));
    (!u.files.is_empty()).then_some(u)
}
/// A prévia, do maior para o menor, e quantos itens ficam.
pub fn preview(root: &Path, now: SystemTime, free: &dyn Fn(&Path) -> bool) -> Result<(Vec<Unit>, usize), String> {
    const NO: &str = "Não consegui ler a pasta temporária.";
    let m = fs::symlink_metadata(root).map_err(|_| NO)?;
    if detour(&m) || !m.is_dir() { return Err("A pasta temporária é um atalho para outro lugar. Não vou mexer nela.".into()); }
    let (mut out, mut kept) = (vec![], 0);
    for e in fs::read_dir(root).map_err(|_| NO)? {
        match e.ok().and_then(|e| unit(e.path(), now, free)) { Some(u) => out.push(u), None => kept += 1 }
    }
    out.sort_by_key(|u| std::cmp::Reverse(u.bytes()));
    Ok((out, kept))
}
/// Confere cada item de novo e apaga só se ele continua igual à prévia. As pastas saem apenas se ficaram vazias.
pub fn clean(root: &Path, units: Vec<Unit>, now: SystemTime, free: &dyn Fn(&Path) -> bool, remove: &dyn Fn(&Path, &Item) -> io::Result<()>) -> Done {
    let mut d = Done::default();
    for u in units {
        let same = u.path.parent() == Some(root) && fs::symlink_metadata(root).is_ok_and(|m| !detour(&m)) && unit(u.path.clone(), now, free).is_some_and(|n| n.files == u.files);
        if !same { d.kept += 1; continue; }
        let mut all = true;
        for f in &u.files { if remove(root, f).is_ok() { d.files += 1; d.bytes += f.len; } else { all = false; } }
        for p in u.dirs.iter().rev() { let _ = fs::remove_dir(p); }
        if !all { d.kept += 1; }
    }
    d
}

/// Aberto por outro programa, o arquivo não aceita uma abertura exclusiva com direito de apagar.
#[cfg(windows)]
fn exclusive(p: &Path) -> io::Result<fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    // DELETE | FILE_READ_ATTRIBUTES | FILE_WRITE_DATA, sem compartilhar e sem seguir desvio. O direito de escrita recusa programa
    // ou biblioteca em execução, que não têm arquivo aberto; o que é somente leitura também fica.
    fs::OpenOptions::new().access_mode(0x0001_0000 | 0x80 | 0x2).share_mode(0).custom_flags(0x0020_0000).open(p)
}
#[cfg(windows)]
pub fn free(p: &Path) -> bool { exclusive(p).is_ok() }
/// Apaga pelo próprio arquivo aberto, depois de conferir que é o da prévia e que o caminho real está na pasta temporária.
#[cfg(windows)]
pub fn remove(root: &Path, f: &Item) -> io::Result<()> {
    use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
    use windows_sys::Win32::Storage::FileSystem::{FileDispositionInfo, GetFinalPathNameByHandleW, SetFileInformationByHandle, FILE_DISPOSITION_INFO};
    let (file, no) = (exclusive(&f.path)?, || io::Error::other("mudou"));
    let m = file.metadata()?;
    if detour(&m) || m.len() != f.len || newest(&m) != Some(f.changed) { return Err(no()); }
    let mut b = vec![0u16; 32_768];
    let n = unsafe { GetFinalPathNameByHandleW(file.as_raw_handle(), b.as_mut_ptr(), b.len() as u32, 0) } as usize;
    if n == 0 || n >= b.len() || !Path::new(&std::ffi::OsString::from_wide(&b[..n])).starts_with(root.canonicalize()?) { return Err(no()); }
    let info = FILE_DISPOSITION_INFO { DeleteFile: true };
    if unsafe { SetFileInformationByHandle(file.as_raw_handle(), FileDispositionInfo, (&raw const info).cast(), std::mem::size_of::<FILE_DISPOSITION_INFO>() as u32) } == 0 { return Err(io::Error::last_os_error()); }
    Ok(())
}
// Fora do Windows a pasta temporária é de todos e não há como saber com certeza o que está em uso: a limpeza não é oferecida.
#[cfg(not(windows))]
pub fn free(_: &Path) -> bool { false }
#[cfg(not(windows))]
pub fn remove(_: &Path, _: &Item) -> io::Result<()> { Err(io::ErrorKind::Unsupported.into()) }

#[cfg(test)]
mod tests {
    use super::*;
    fn later() -> SystemTime { SystemTime::now() + AGE + Duration::from_secs(60) }
    fn rm(_: &Path, f: &Item) -> io::Result<()> { fs::remove_file(&f.path) }
    fn names(v: &[Unit]) -> Vec<&str> { v.iter().map(|u| u.name.as_str()).collect() }
    fn setup() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap(); let r = d.path();
        fs::write(r.join("a.tmp"), "12345").unwrap(); fs::create_dir_all(r.join("inst/sub")).unwrap();
        fs::write(r.join("inst/x"), "0123456789").unwrap(); fs::write(r.join("inst/sub/y"), "z").unwrap();
        d
    }
    #[test]
    fn previa_diz_o_que_sai_e_nao_apaga() {
        let d = setup(); let (u, kept) = preview(d.path(), later(), &|_| true).unwrap();
        assert_eq!((names(&u), kept), (vec!["inst", "a.tmp"], 0));
        assert_eq!((u[0].files(), u[0].bytes()), (2, 11));
        assert!(d.path().join("a.tmp").exists());
        assert_eq!(clean(d.path(), u, later(), &|_| true, &rm), Done { files: 3, bytes: 16, kept: 0 });
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 0);
    }
    #[test]
    fn recente_e_em_uso_ficam_inteiros() {
        let d = setup();
        assert_eq!(preview(d.path(), SystemTime::now(), &|_| true).unwrap(), (vec![], 2));
        assert_eq!(preview(d.path(), SystemTime::now() + AGE - Duration::from_secs(60), &|_| true).unwrap().0, vec![]);
        let (u, kept) = preview(d.path(), later(), &|p| !p.ends_with("sub/y")).unwrap();
        assert_eq!((names(&u), kept), (vec!["a.tmp"], 1), "um arquivo em uso mantém a pasta inteira");
    }
    #[cfg(windows)]
    #[test]
    fn programa_em_execucao_nao_esta_livre() {
        assert!(!free(&std::env::current_exe().unwrap()));
        let d = tempfile::tempdir().unwrap(); let p = d.path().join("solto"); fs::write(&p, "x").unwrap(); assert!(free(&p));
    }
    #[cfg(unix)]
    #[test]
    fn nunca_segue_atalho() {
        use std::os::unix::fs::symlink;
        let (d, out) = (setup(), tempfile::tempdir().unwrap()); fs::write(out.path().join("foto"), "x").unwrap();
        symlink(out.path(), d.path().join("link")).unwrap(); symlink(out.path().join("foto"), d.path().join("inst/f")).unwrap();
        let (u, kept) = preview(d.path(), later(), &|_| true).unwrap();
        assert_eq!((names(&u), kept), (vec!["a.tmp"], 2));
        clean(d.path(), u, later(), &|_| true, &rm); assert!(out.path().join("foto").exists());
        let root = out.path().join("raiz"); symlink(d.path(), &root).unwrap(); assert!(preview(&root, later(), &|_| true).is_err());
    }
    #[test]
    fn o_que_mudou_depois_da_previa_fica() {
        let d = setup(); let (u, _) = preview(d.path(), later(), &|_| true).unwrap();
        fs::write(d.path().join("inst/novo"), "n").unwrap(); fs::write(d.path().join("a.tmp"), "outro tamanho").unwrap();
        assert_eq!(clean(d.path(), u, later(), &|_| true, &rm), Done { files: 0, bytes: 0, kept: 2 });
        assert!(d.path().join("inst/x").exists());
        let (u, _) = preview(d.path(), later(), &|_| true).unwrap(); let other = tempfile::tempdir().unwrap();
        assert_eq!(clean(other.path(), u, later(), &|_| true, &rm).files, 0, "outra raiz");
    }
    #[test]
    fn falha_ao_apagar_aparece_no_resultado() {
        let d = setup(); let (u, _) = preview(d.path(), later(), &|_| true).unwrap();
        assert_eq!(clean(d.path(), u, later(), &|_| true, &|_, _| Err(io::ErrorKind::PermissionDenied.into())), Done { files: 0, bytes: 0, kept: 2 });
    }
}
