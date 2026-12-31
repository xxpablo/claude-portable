//! Claude Portable: abre Claude Code desde un pendrive, sin instalar nada en el equipo.
//! Al salir, o si se cierra la ventana, borra la sesión de la cuenta.

mod descarga;
mod medir;
#[cfg_attr(windows, path = "windows.rs")]
#[cfg_attr(unix, path = "unix.rs")]
mod sistema;

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::SeqCst};
use std::thread::sleep;
use std::time::{Duration, Instant};
use std::{env, process};

type Res<T> = Result<T, String>;

/// Proceso de Claude en marcha (0 si no hay), para poder terminarlo desde el aviso de cierre.
static HIJO: AtomicU32 = AtomicU32::new(0);
/// El sistema está cerrando la ventana: hay que limpiar sin preguntar nada.
static CERRANDO: AtomicBool = AtomicBool::new(false);
static TERMINADO: AtomicBool = AtomicBool::new(false);

struct Portable {
    claude: PathBuf,
    config: PathBuf,
    tmp: PathBuf,
    /// Mod que deja siempre visibles el icono, la versión, el modelo y la carpeta.
    cabecera: PathBuf,
}

fn main() {
    let args: Vec<String> = env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect();
    let primero = args.first().map(String::as_str).unwrap_or("");

    // Claude llama a este mismo programa como "navegador" para verificar la cuenta.
    if env::var_os("CLAUDE_PORTABLE_ACTIVO").is_some()
        && (primero.starts_with("https://") || primero.starts_with("http://"))
    {
        process::exit(!sistema::abrir_privado(primero) as i32);
    }

    if primero == "--medir" {
        return medir::escribir();
    }

    let resultado = match primero {
        "--actualizar" => descarga::actualizar(&base().join("app")).map(|_| 0),
        "--agregar" => agregar(&args[1..]).map(|_| 0),
        _ => abrir(primero),
    };
    let codigo = resultado.unwrap_or_else(|e| {
        eprintln!("\n{e}");
        if primero.is_empty() || !primero.starts_with("--") {
            pausa();
        }
        1
    });
    sistema::borrar_copia_propia();
    TERMINADO.store(true, SeqCst);
    process::exit(codigo);
}

/// Carpeta del pendrive. En Linux y macOS la indica el script de inicio.
fn base() -> PathBuf {
    env::var_os("CLAUDE_PORTABLE_BASE").map(PathBuf::from).unwrap_or_else(|| {
        env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default()
    })
}

fn agregar(nombres: &[String]) -> Res<()> {
    let app = base().join("app");
    if nombres.is_empty() {
        return Err("Uso: --agregar windows | linux | linux-arm | mac | mac-intel".into());
    }
    for n in nombres {
        let p = match n.as_str() {
            "windows" => "win32-x64",
            "linux" => "linux-x64",
            "linux-arm" => "linux-arm64",
            "mac" => "darwin-arm64",
            "mac-intel" => "darwin-x64",
            otro => return Err(format!("Sistema desconocido: {otro}")),
        };
        descarga::instalar(&app, p)?;
    }
    Ok(())
}

fn abrir(carpeta: &str) -> Res<i32> {
    let base = base();
    let datos = base.join("datos");
    let config = datos.join("config");
    let no_escribe = |e: io::Error| format!("No se puede escribir en el pendrive: {e}");
    fs::create_dir_all(&config).map_err(no_escribe)?;

    // El sistema suelta el bloqueo aunque el programa termine de golpe.
    let bloqueo = File::create(datos.join(".bloqueo")).map_err(no_escribe)?;
    if let Err(fs::TryLockError::WouldBlock) = bloqueo.try_lock() {
        return Err("Claude Portable ya está abierto.".into());
    }

    let carpeta = carpeta_de_trabajo(carpeta)?;
    let plataforma = sistema::plataforma();
    let claude = base.join("app").join(plataforma).join(if cfg!(windows) { "claude.exe" } else { "claude" });
    if !claude.is_file() {
        print!("Falta Claude Code para este sistema ({plataforma}). ¿Descargarlo ahora, unos 320 MB? [S/n] ");
        let _ = io::stdout().flush();
        if leer_linea().to_lowercase().starts_with('n') {
            return Ok(1);
        }
        descarga::instalar(&base.join("app"), plataforma)?;
    }

    sistema::atender_cierre();
    // Por si el pendrive se retiró sin cerrar la vez anterior.
    borrar_sesion(&config);
    let tmp = env::temp_dir().join(format!("claude-portable-{}", process::id()));
    sistema::crear_privada(&tmp).map_err(|e| format!("No se puede crear {}: {e}", tmp.display()))?;

    let mut p = Portable { claude, config, tmp, cabecera: base.join("app").join("cabecera") };
    let resultado = p.sesion(&carpeta);

    sistema::terminar_por_ruta(&p.claude);
    let borrada = borrar_sesion(&p.config);
    borrar(&p.tmp);
    if !borrada {
        return Err("ATENCIÓN: no se pudo borrar datos/config/.credentials.json. Bórralo a mano.".into());
    }
    if resultado.is_ok() {
        println!("\nSesión borrada.");
    }
    resultado
}

impl Portable {
    fn sesion(&mut self, carpeta: &Path) -> Res<i32> {
        let escribir = |nombre: &str, texto: &str| {
            fs::write(self.config.join(nombre), texto).map_err(|e| format!("No se puede escribir en el pendrive: {e}"))
        };
        escribir(".claude.json", r#"{"hasCompletedOnboarding":true}"#)?;
        if !self.config.join("settings.json").exists() {
            // Sin esto Claude registra en el equipo los enlaces claude-cli://
            escribir("settings.json", "{\n  \"disableDeepLinkRegistration\": \"disable\"\n}\n")?;
        }

        println!("\n  Claude Portable\n  Carpeta de trabajo: {}", carpeta.display());
        println!("  Verifica tu cuenta de Claude en la ventana privada del navegador.");
        println!("  Si no se abre, copia el enlace en una ventana privada.\n");

        let login = ["auth", "login", "--claudeai"];
        let mut codigo = ejecutar(self.comando().args(login));
        if matches!(&codigo, Err(e) if e.kind() == io::ErrorKind::PermissionDenied) && cfg!(unix) {
            // Linux no deja ejecutar programas desde un pendrive FAT32: se usa una copia temporal.
            println!("  El sistema no permite ejecutar desde el pendrive. Preparando una copia temporal...\n");
            let copia = self.tmp.join("claude");
            fs::copy(&self.claude, &copia)
                .and_then(|_| sistema::hacer_ejecutable(&copia))
                .map_err(|e| format!("No se pudo preparar la copia temporal: {e}"))?;
            self.claude = copia;
            codigo = ejecutar(self.comando().args(login));
        }
        let codigo = codigo.map_err(|e| format!("No se pudo abrir Claude Code: {e}"))?;
        if CERRANDO.load(SeqCst) {
            return Ok(1);
        }
        if codigo != 0 {
            return Err("No se completó el inicio de sesión. Vuelve a abrir Claude Portable.".into());
        }

        let codigo = ejecutar(self.comando().current_dir(carpeta));
        self.cerrar_sesion();
        codigo.map_err(|e| format!("No se pudo abrir Claude Code: {e}"))
    }

    /// Claude con todo dirigido al pendrive y sin las claves ni ajustes de Claude del equipo.
    fn comando(&self) -> Command {
        let mut c = Command::new(&self.claude);
        for (clave, _) in env::vars_os() {
            let k = clave.to_string_lossy().to_uppercase();
            if k.starts_with("ANTHROPIC") || k.starts_with("CLAUDE") {
                c.env_remove(&clave);
            }
        }
        c.env("CLAUDE_PORTABLE_ACTIVO", "1")
            .env("CLAUDE_CONFIG_DIR", &self.config)
            .env("CLAUDE_CODE_TMPDIR", &self.tmp)
            .env("DISABLE_UPDATES", "1")
            .env("DISABLE_AUTOUPDATER", "1")
            .env("DISABLE_INSTALLATION_CHECKS", "1");
        for t in if cfg!(windows) { &["TEMP", "TMP"][..] } else { &["TMPDIR"] } {
            c.env(t, &self.tmp);
        }
        if self.cabecera.is_dir() {
            c.env("CLAUDE_CODE_PLUGIN_DIRS", &self.cabecera);
        }
        if let Ok(yo) = env::current_exe() {
            c.env("BROWSER", yo);
        }
        let ruta = self.claude.parent().map(Path::to_path_buf).into_iter();
        let actual = env::var_os("PATH").unwrap_or_default();
        if let Ok(r) = env::join_paths(ruta.chain(env::split_paths(&actual))) {
            c.env("PATH", r);
        }
        c
    }

    fn cerrar_sesion(&self) {
        if CERRANDO.load(SeqCst) {
            return;
        }
        let Ok(mut hijo) = self.comando().args(["auth", "logout"]).spawn() else { return };
        HIJO.store(hijo.id(), SeqCst);
        let inicio = Instant::now();
        while matches!(hijo.try_wait(), Ok(None)) {
            if inicio.elapsed() > Duration::from_secs(15) {
                let _ = hijo.kill();
                let _ = hijo.wait();
                break;
            }
            sleep(Duration::from_millis(20));
        }
        HIJO.store(0, SeqCst);
    }
}

fn ejecutar(c: &mut Command) -> io::Result<i32> {
    if CERRANDO.load(SeqCst) {
        return Ok(1);
    }
    let mut hijo = c.spawn()?;
    HIJO.store(hijo.id(), SeqCst);
    if CERRANDO.load(SeqCst) {
        let _ = hijo.kill();
    }
    let estado = hijo.wait();
    HIJO.store(0, SeqCst);
    Ok(estado?.code().unwrap_or(1))
}

/// Borra la credencial y los archivos que guardan el correo de la cuenta.
fn borrar_sesion(config: &Path) -> bool {
    sistema::borrar_llavero(config);
    borrar(&config.join(".claude.json"));
    borrar(&config.join("backups"));
    borrar(&config.join(".credentials.json"))
}

fn borrar(ruta: &Path) -> bool {
    for _ in 0..20 {
        let r = if ruta.is_dir() { fs::remove_dir_all(ruta) } else { fs::remove_file(ruta) };
        match r {
            Ok(()) => return true,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return true,
            Err(_) => sleep(Duration::from_millis(100)),
        }
    }
    false
}

fn carpeta_de_trabajo(pedida: &str) -> Res<PathBuf> {
    // Al arrastrar una unidad, Windows entrega E:" en lugar de E:\
    let limpia = pedida.trim_end_matches('"');
    let ruta = match limpia {
        "" => sistema::escritorio(),
        u if cfg!(windows) && u.ends_with(':') => PathBuf::from(format!("{u}\\")),
        r => PathBuf::from(r),
    };
    let mut ruta = std::path::absolute(&ruta).map_err(|e| e.to_string())?;
    if ruta.is_file() {
        ruta.pop();
    }
    if ruta.is_dir() { Ok(ruta) } else { Err(format!("No existe la carpeta: {}", ruta.display())) }
}

fn leer_linea() -> String {
    let mut s = String::new();
    let _ = io::stdin().read_line(&mut s);
    s.trim().into()
}

fn pausa() {
    if !CERRANDO.load(SeqCst) {
        eprintln!("Pulsa Enter para cerrar.");
        leer_linea();
    }
}
