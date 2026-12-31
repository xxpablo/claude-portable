//! Imita a Claude Code en las pruebas: escribe una credencial falsa y anota cómo lo llamaron.
use std::io::Write;
use std::{env, fs, path::PathBuf, process::exit, thread::sleep, time::Duration};

fn main() {
    let config = PathBuf::from(env::var_os("CLAUDE_CONFIG_DIR").unwrap());
    let base = config.ancestors().nth(2).unwrap().to_path_buf();
    let args = env::args().skip(1).collect::<Vec<_>>().join(" ");
    let cred = config.join(".credentials.json");
    let mut log = fs::OpenOptions::new().create(true).append(true).open(base.join("log.txt")).unwrap();
    writeln!(
        log,
        "[{args}] cwd={} clave={:?} mods={:?} tmp={} cred={}",
        env::current_dir().unwrap().display(),
        env::var("ANTHROPIC_API_KEY").ok(),
        env::var("CLAUDE_CODE_PLUGIN_DIRS").ok().map(|m| m.ends_with("cabecera")),
        env::var("CLAUDE_CODE_TMPDIR").unwrap(),
        cred.exists()
    )
    .unwrap();
    match args.as_str() {
        "auth login --claudeai" => {
            if base.join("fallar").exists() {
                exit(1);
            }
            fs::write(cred, "falsa").unwrap();
            fs::create_dir_all(config.join("backups")).unwrap();
        }
        "auth logout" => {}
        _ if base.join("esperar").exists() => sleep(Duration::from_secs(60)),
        _ => exit(7),
    }
}
