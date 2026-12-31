//! Lo propio de Windows, con llamadas directas al sistema.

use crate::{CERRANDO, HIJO, TERMINADO};
use std::ffi::{c_void, OsStr, OsString};
use std::io;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::{null, null_mut};
use std::sync::atomic::Ordering::SeqCst;
use std::time::Duration;

type Handle = *mut c_void;

#[repr(C)]
struct Proceso {
    tam: u32,
    uso: u32,
    pid: u32,
    monton: usize,
    modulo: u32,
    hilos: u32,
    padre: u32,
    prioridad: i32,
    marcas: u32,
    nombre: [u16; 260],
}

#[link(name = "kernel32")]
extern "system" {
    fn SetConsoleCtrlHandler(f: extern "system" fn(u32) -> i32, agregar: i32) -> i32;
    fn OpenProcess(acceso: u32, hereda: i32, pid: u32) -> Handle;
    fn TerminateProcess(h: Handle, codigo: u32) -> i32;
    fn WaitForSingleObject(h: Handle, ms: u32) -> u32;
    fn CloseHandle(h: Handle) -> i32;
    fn QueryFullProcessImageNameW(h: Handle, marcas: u32, texto: *mut u16, n: *mut u32) -> i32;
    fn CreateToolhelp32Snapshot(marcas: u32, pid: u32) -> Handle;
    fn Process32FirstW(h: Handle, p: *mut Proceso) -> i32;
    fn Process32NextW(h: Handle, p: *mut Proceso) -> i32;
}
#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteW(v: Handle, op: *const u16, f: *const u16, a: *const u16, d: *const u16, m: i32) -> isize;
    fn SHGetKnownFolderPath(id: *const [u8; 16], marcas: u32, token: Handle, ruta: *mut *mut u16) -> i32;
}
#[link(name = "ole32")]
extern "system" {
    fn CoTaskMemFree(p: *mut c_void);
}

const TERMINAR: u32 = 0x0001;
const CONSULTAR: u32 = 0x1000;
const ESPERAR: u32 = 0x0010_0000;

pub fn plataforma() -> &'static str {
    "win32-x64"
}

fn ancho(s: impl AsRef<OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain([0]).collect()
}

/// Edge en InPrivate: la sesión de claude.ai no queda en el navegador del equipo.
pub fn abrir_privado(url: &str) -> bool {
    let args = ancho(format!("--inprivate \"{}\"", url.replace('"', "%22")));
    unsafe { ShellExecuteW(null_mut(), null(), ancho("msedge.exe").as_ptr(), args.as_ptr(), null(), 1) > 32 }
}

extern "system" fn aviso(evento: u32) -> i32 {
    if evento < 2 {
        return 1; // Ctrl+C lo atiende Claude
    }
    // Windows termina este programa al volver de aquí, o a los 5 segundos.
    CERRANDO.store(true, SeqCst);
    let pid = HIJO.load(SeqCst);
    if pid != 0 {
        unsafe {
            let h = OpenProcess(TERMINAR, 0, pid);
            if !h.is_null() {
                TerminateProcess(h, 1);
                CloseHandle(h);
            }
        }
    }
    for _ in 0..450 {
        if TERMINADO.load(SeqCst) {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    1
}

pub fn atender_cierre() {
    unsafe { SetConsoleCtrlHandler(aviso, 1) };
}

/// Termina los Claude que sigan abiertos desde el pendrive, y solo esos.
pub fn terminar_por_ruta(claude: &Path) {
    let buscada = claude.to_string_lossy().to_lowercase();
    unsafe {
        let foto = CreateToolhelp32Snapshot(2, 0);
        if foto as isize == -1 {
            return;
        }
        let mut p: Proceso = std::mem::zeroed();
        p.tam = size_of::<Proceso>() as u32;
        let mut hay = Process32FirstW(foto, &mut p);
        while hay != 0 {
            let fin = p.nombre.iter().position(|&c| c == 0).unwrap_or(260);
            if String::from_utf16_lossy(&p.nombre[..fin]).eq_ignore_ascii_case("claude.exe") {
                let h = OpenProcess(TERMINAR | CONSULTAR | ESPERAR, 0, p.pid);
                if !h.is_null() {
                    let mut texto = vec![0u16; 32768];
                    let mut n = texto.len() as u32;
                    if QueryFullProcessImageNameW(h, 0, texto.as_mut_ptr(), &mut n) != 0
                        && String::from_utf16_lossy(&texto[..n as usize]).to_lowercase() == buscada
                    {
                        TerminateProcess(h, 1);
                        WaitForSingleObject(h, 1000);
                    }
                    CloseHandle(h);
                }
            }
            hay = Process32NextW(foto, &mut p);
        }
        CloseHandle(foto);
    }
}

pub fn escritorio() -> PathBuf {
    // FOLDERID_Desktop: respeta el Escritorio movido a OneDrive.
    const ID: [u8; 16] = [
        0x3A, 0xCC, 0xBF, 0xB4, 0x2C, 0xDB, 0x4C, 0x42, 0xB0, 0x29, 0x7F, 0xE9, 0x9A, 0x87, 0xC6, 0x41,
    ];
    #[repr(align(4))]
    struct Guid([u8; 16]);
    let id = Guid(ID);
    unsafe {
        let mut p: *mut u16 = null_mut();
        let r = SHGetKnownFolderPath(&id.0, 0, null_mut(), &mut p);
        let ruta = (r == 0 && !p.is_null()).then(|| {
            let n = (0..).take_while(|&i| *p.add(i) != 0).count();
            PathBuf::from(OsString::from_wide(std::slice::from_raw_parts(p, n)))
        });
        CoTaskMemFree(p.cast());
        ruta.or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from)).unwrap_or_default()
    }
}

/// Solo se usa al descargar una versión nueva.
pub fn firma_valida(archivo: &Path) -> bool {
    let orden = "$f = Get-AuthenticodeSignature -LiteralPath $env:CP_ARCHIVO; \
                 if ($f.Status -ne 'Valid' -or $f.SignerCertificate.Subject -notmatch 'O=\"Anthropic, PBC\"') { exit 1 }";
    let mut utf16 = Vec::new();
    orden.encode_utf16().for_each(|c| utf16.extend(c.to_le_bytes()));
    Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-EncodedCommand", &base64(&utf16)])
        .env("CP_ARCHIVO", archivo)
        .env_remove("PSModulePath") // el de PowerShell 7 impide cargar el módulo de firmas
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

fn base64(datos: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::new();
    for c in datos.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            s.push(if i <= c.len() { T[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    s
}

pub fn crear_privada(ruta: &Path) -> io::Result<()> {
    std::fs::create_dir(ruta) // %TEMP% ya es privada de cada usuario
}
pub fn hacer_ejecutable(_: &Path) -> io::Result<()> {
    Ok(())
}
pub fn borrar_llavero(_: &Path) {}
pub fn borrar_copia_propia() {}
