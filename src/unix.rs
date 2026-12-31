//! Lo propio de Linux y macOS.

use crate::{CERRANDO, HIJO};
use std::fs::{self, DirBuilder, Permissions};
use std::io;
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::Ordering::SeqCst;

extern "C" {
    fn signal(senal: i32, f: extern "C" fn(i32)) -> usize;
    fn kill(pid: i32, senal: i32) -> i32;
}

pub fn plataforma() -> &'static str {
    let arm = cfg!(target_arch = "aarch64");
    if cfg!(target_os = "macos") {
        return if arm { "darwin-arm64" } else { "darwin-x64" };
    }
    let musl = ["/lib/ld-musl-x86_64.so.1", "/lib/ld-musl-aarch64.so.1"].iter().any(|r| Path::new(r).exists());
    // En Debian y derivados musl puede estar instalado junto a glibc, que tiene preferencia.
    let glibc = ["/lib64/ld-linux-x86-64.so.2", "/lib/ld-linux-aarch64.so.1"].iter().any(|r| Path::new(r).exists());
    match (arm, musl && !glibc) {
        (false, false) => "linux-x64",
        (false, true) => "linux-x64-musl",
        (true, false) => "linux-arm64",
        (true, true) => "linux-arm64-musl",
    }
}

/// Abre el enlace en una ventana privada. Si no hay navegador que lo permita, no abre nada:
/// Claude deja el enlace en pantalla.
pub fn abrir_privado(url: &str) -> bool {
    #[cfg(target_os = "macos")]
    const NAVEGADORES: &[(&str, &str)] = &[
        ("Google Chrome", "--incognito"),
        ("Microsoft Edge", "--inprivate"),
        ("Brave Browser", "--incognito"),
        ("Firefox", "-private-window"),
    ];
    #[cfg(not(target_os = "macos"))]
    const NAVEGADORES: &[(&str, &str)] = &[
        ("google-chrome", "--incognito"),
        ("google-chrome-stable", "--incognito"),
        ("chromium", "--incognito"),
        ("chromium-browser", "--incognito"),
        ("microsoft-edge", "--inprivate"),
        ("brave-browser", "--incognito"),
        ("firefox", "--private-window"),
    ];
    NAVEGADORES.iter().any(|(nombre, opcion)| {
        let mut c;
        if cfg!(target_os = "macos") {
            if !Path::new("/Applications").join(format!("{nombre}.app")).exists() {
                return false;
            }
            c = Command::new("open");
            c.args(["-na", nombre, "--args", opcion, url]);
        } else {
            c = Command::new(nombre);
            c.args([opcion, url]);
        }
        // Grupo propio: el navegador no debe cerrarse junto con la terminal.
        c.process_group(0).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().is_ok()
    })
}

extern "C" fn aviso(senal: i32) {
    if senal == 2 || senal == 3 {
        return; // Ctrl+C lo atiende Claude
    }
    CERRANDO.store(true, SeqCst);
    let pid = HIJO.load(SeqCst);
    if pid != 0 {
        unsafe { kill(pid as i32, 9) }; // el hilo principal sigue con la limpieza
    }
}

pub fn atender_cierre() {
    // SIGHUP (cerrar la ventana), SIGINT, SIGQUIT y SIGTERM. Una función, y no SIG_IGN,
    // porque lo ignorado lo heredaría Claude.
    for s in [1, 2, 3, 15] {
        unsafe { signal(s, aviso) };
    }
}

/// Termina los Claude que sigan abiertos desde el pendrive, y solo esos.
pub fn terminar_por_ruta(claude: &Path) {
    let mut patron = String::from("^");
    for c in claude.to_string_lossy().chars() {
        if "\\.[]{}()*+?^$|".contains(c) {
            patron.push('\\');
        }
        patron.push(c);
    }
    let _ = Command::new("pkill").args(["-KILL", "-f", &patron]).stderr(Stdio::null()).status();
}

pub fn escritorio() -> PathBuf {
    let casa = std::env::var_os("HOME").map(PathBuf::from).unwrap_or("/".into());
    if cfg!(target_os = "linux") {
        if let Ok(s) = Command::new("xdg-user-dir").arg("DESKTOP").stderr(Stdio::null()).output() {
            let ruta = PathBuf::from(String::from_utf8_lossy(&s.stdout).trim());
            if ruta.is_absolute() && ruta.is_dir() {
                return ruta;
            }
        }
    }
    let ruta = casa.join("Desktop");
    if ruta.is_dir() { ruta } else { casa }
}

pub fn firma_valida(_: &Path) -> bool {
    true // la firma de Windows solo se puede comprobar en Windows; aquí basta el SHA-256
}

pub fn crear_privada(ruta: &Path) -> io::Result<()> {
    DirBuilder::new().mode(0o700).create(ruta)
}

pub fn hacer_ejecutable(ruta: &Path) -> io::Result<()> {
    // FAT32 y exFAT no guardan permisos: allí el fallo no importa.
    match fs::set_permissions(ruta, Permissions::from_mode(0o755)) {
        Err(e) if e.kind() != io::ErrorKind::PermissionDenied => Err(e),
        _ => Ok(()),
    }
}

/// En macOS Claude guarda la credencial en el Llavero del equipo, no en el pendrive.
pub fn borrar_llavero(_config: &Path) {
    #[cfg(target_os = "macos")]
    if let Ok(h) = crate::descarga::sha256(_config.to_string_lossy().as_bytes()) {
        for nombre in ["Claude Code-credentials", "Claude Code"] {
            let servicio = format!("{nombre}-{}", &h[..8]);
            let _ = Command::new("security")
                .args(["delete-generic-password", "-s", &servicio])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    }
}

/// El script de inicio copia el lanzador fuera del pendrive si allí no se puede ejecutar.
pub fn borrar_copia_propia() {
    if let (Some(d), Ok(yo)) = (std::env::var_os("CLAUDE_PORTABLE_COPIA"), std::env::current_exe()) {
        if yo.parent().is_some_and(|p| fs::canonicalize(&d).is_ok_and(|d| d == p)) {
            let _ = fs::remove_file(&yo);
            let _ = fs::remove_dir(d);
        }
    }
}
