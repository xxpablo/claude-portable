//! Recorre el lanzador completo con una imitación de Claude Code.
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

const EXE: &str = env!("CARGO_BIN_EXE_claude-portable");

fn plataforma() -> String {
    let so = if cfg!(windows) { "win32" } else if cfg!(target_os = "macos") { "darwin" } else { "linux" };
    format!("{so}-{}", if cfg!(target_arch = "aarch64") { "arm64" } else { "x64" })
}

fn preparar(nombre: &str) -> PathBuf {
    let base = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("{nombre} (con espacios)"));
    let _ = fs::remove_dir_all(&base);
    let app = base.join("app").join(plataforma());
    fs::create_dir_all(&app).unwrap();
    fs::create_dir_all(base.join("trabajo")).unwrap();
    fs::create_dir_all(base.join("app/cabecera")).unwrap();
    let ext = std::env::consts::EXE_SUFFIX;
    let imitacion = Path::new(EXE).parent().unwrap().join(format!("examples/imitacion{ext}"));
    fs::copy(imitacion, app.join(format!("claude{ext}"))).unwrap();
    base
}

fn lanzador(base: &Path) -> Command {
    let mut c = Command::new(EXE);
    c.env("CLAUDE_PORTABLE_BASE", base)
        .env("ANTHROPIC_API_KEY", "clave-del-equipo")
        .arg(base.join("trabajo"))
        .stdin(Stdio::null());
    c
}

fn sin_rastro(base: &Path) {
    let mut quedan: Vec<_> =
        fs::read_dir(base.join("datos/config")).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    quedan.sort();
    assert_eq!(quedan, ["settings.json"]);
    let log = fs::read_to_string(base.join("log.txt")).unwrap();
    for linea in log.lines() {
        let tmp = linea.split("tmp=").nth(1).unwrap().split(" cred=").next().unwrap();
        assert!(!Path::new(tmp).exists(), "queda {tmp}");
        assert!(linea.contains("clave=None mods=Some(true)"), "{linea}");
    }
}

#[test]
fn salida_normal() {
    let base = preparar("normal");
    fs::create_dir_all(base.join("datos/config")).unwrap();
    fs::write(base.join("datos/config/.credentials.json"), "de la vez anterior").unwrap();
    let s = lanzador(&base).output().unwrap();
    assert_eq!(s.status.code(), Some(7), "{}", String::from_utf8_lossy(&s.stderr));
    let log = fs::read_to_string(base.join("log.txt")).unwrap();
    let l: Vec<_> = log.lines().collect();
    assert_eq!(l.len(), 3);
    assert!(l[0].starts_with("[auth login --claudeai]") && l[0].ends_with("cred=false"));
    assert!(l[1].starts_with("[] ") && l[1].contains("trabajo clave") && l[1].ends_with("cred=true"));
    assert!(l[2].starts_with("[auth logout]"));
    sin_rastro(&base);
}

#[test]
fn login_fallido() {
    let base = preparar("fallido");
    fs::write(base.join("fallar"), "").unwrap();
    assert_eq!(lanzador(&base).output().unwrap().status.code(), Some(1));
    assert_eq!(fs::read_to_string(base.join("log.txt")).unwrap().lines().count(), 1);
    sin_rastro(&base);
}

#[test]
fn una_sola_instancia() {
    let base = preparar("doble");
    fs::create_dir_all(base.join("datos")).unwrap();
    let f = fs::File::create(base.join("datos/.bloqueo")).unwrap();
    f.lock().unwrap();
    let s = lanzador(&base).output().unwrap();
    assert!(String::from_utf8_lossy(&s.stderr).contains("ya está abierto"));
    assert!(!base.join("log.txt").exists());
}

#[cfg(unix)]
#[test]
fn cerrar_la_terminal() {
    use std::time::{Duration, Instant};
    for senal in ["-HUP", "-TERM"] {
        let base = preparar(&format!("cierre{senal}"));
        fs::write(base.join("esperar"), "").unwrap();
        let mut p = lanzador(&base).spawn().unwrap();
        let inicio = Instant::now();
        while fs::read_to_string(base.join("log.txt")).unwrap_or_default().lines().count() < 2 {
            assert!(inicio.elapsed() < Duration::from_secs(20));
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(base.join("datos/config/.credentials.json").exists());
        Command::new("kill").args([senal, &p.id().to_string()]).status().unwrap();
        p.wait().unwrap();
        assert!(inicio.elapsed() < Duration::from_secs(30));
        sin_rastro(&base);
    }
}
