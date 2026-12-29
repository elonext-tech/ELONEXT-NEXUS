//! Uso real de processador, memória e disco, lido do sistema. O que não dá para ler fica vazio, nunca estimado.
use serde::Serialize;
use std::{path::Path, thread, time::Duration};

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Space { pub used: u64, pub total: u64 }
#[derive(Serialize, Debug)]
pub struct Status { pub cpu: Option<f64>, pub memory: Option<Space>, pub disk: Option<Space> }

fn space(free: u64, total: u64) -> Option<Space> { (total > 0 && free <= total).then(|| Space { used: total - free, total }) }
/// Porcentagem ocupada entre duas leituras de (tempo parado, tempo total).
fn busy(a: (u64, u64), b: (u64, u64)) -> Option<f64> {
    let (idle, total) = (b.0.checked_sub(a.0)?, b.1.checked_sub(a.1)?);
    (total > 0 && idle <= total).then(|| (total - idle) as f64 * 100.0 / total as f64)
}
pub fn read(disk_of: &Path) -> Status {
    let a = ticks();
    if a.is_some() { thread::sleep(Duration::from_millis(500)); }
    Status { cpu: a.zip(ticks()).and_then(|(a, b)| busy(a, b)), memory: memory(), disk: disk(disk_of) }
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn parse_stat(s: &str) -> Option<(u64, u64)> {
    let v: Vec<u64> = s.lines().next()?.strip_prefix("cpu ")?.split_whitespace().take(8).map(|n| n.parse().ok()).collect::<Option<_>>()?;
    (v.len() >= 5).then(|| (v[3] + v[4], v.iter().sum()))
}
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn parse_meminfo(s: &str) -> Option<Space> {
    let get = |k: &str| s.lines().find_map(|l| l.strip_prefix(k)?.trim().strip_suffix(" kB")?.parse::<u64>().ok()).map(|k| k * 1024);
    space(get("MemAvailable:")?, get("MemTotal:")?)
}
#[cfg(target_os = "linux")]
fn ticks() -> Option<(u64, u64)> { parse_stat(&std::fs::read_to_string("/proc/stat").ok()?) }
#[cfg(target_os = "linux")]
fn memory() -> Option<Space> { parse_meminfo(&std::fs::read_to_string("/proc/meminfo").ok()?) }
#[cfg(target_os = "macos")]
fn ticks() -> Option<(u64, u64)> { None }
#[cfg(target_os = "macos")]
fn memory() -> Option<Space> { None }
#[cfg(unix)]
#[allow(clippy::unnecessary_cast)] // no macOS os blocos têm 32 bits
fn disk(p: &Path) -> Option<Space> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 { return None; }
    space((s.f_bavail as u64).checked_mul(s.f_frsize as u64)?, (s.f_blocks as u64).checked_mul(s.f_frsize as u64)?)
}

#[cfg(windows)]
fn ticks() -> Option<(u64, u64)> {
    use windows_sys::Win32::{Foundation::FILETIME, System::Threading::GetSystemTimes};
    let zero = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
    let (mut idle, mut kernel, mut user) = (zero, zero, zero);
    if unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) } == 0 { return None; }
    let n = |f: FILETIME| u64::from(f.dwHighDateTime) << 32 | u64::from(f.dwLowDateTime);
    Some((n(idle), n(kernel) + n(user))) // o tempo do núcleo já inclui o parado
}
#[cfg(windows)]
fn memory() -> Option<Space> {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut m: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    if unsafe { GlobalMemoryStatusEx(&mut m) } == 0 { return None; }
    space(m.ullAvailPhys, m.ullTotalPhys)
}
#[cfg(windows)]
fn disk(p: &Path) -> Option<Space> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let w: Vec<u16> = p.as_os_str().encode_wide().chain([0]).collect();
    let (mut free, mut total) = (0u64, 0u64);
    if unsafe { GetDiskFreeSpaceExW(w.as_ptr(), &mut free, &mut total, std::ptr::null_mut()) } == 0 { return None; }
    space(free, total)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn contas_do_processador() {
        assert_eq!(busy((100, 200), (175, 300)), Some(25.0));
        assert_eq!(busy((100, 200), (100, 200)), None, "sem tempo entre as leituras");
        assert_eq!(busy((100, 200), (50, 300)), None, "contador voltou");
        assert_eq!(parse_stat("cpu  10 0 10 70 10 0 0 0 5 5\ncpu0 1"), Some((80, 100)));
        assert_eq!(parse_stat("cpu  x"), None);
    }
    #[test]
    fn contas_da_memoria() {
        assert_eq!(parse_meminfo("MemTotal:  100 kB\nMemFree: 1 kB\nMemAvailable:   40 kB\n"), Some(Space { used: 60 * 1024, total: 100 * 1024 }));
        assert_eq!(parse_meminfo("MemTotal: 100 kB"), None);
        assert_eq!(space(5, 0), None);
    }
    #[cfg(target_os = "linux")]
    #[test]
    fn leitura_real_neste_computador() {
        let s = read(Path::new("/"));
        assert!((0.0..=100.0).contains(&s.cpu.unwrap()));
        assert!(s.memory.unwrap().total > 0 && s.disk.unwrap().total > 0);
        assert_eq!(disk(Path::new("/nao/existe")), None);
    }
}
