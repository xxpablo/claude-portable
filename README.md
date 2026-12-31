# Claude Portable

Lleva [Claude Code](https://code.claude.com/docs) en un pendrive y lo abre en Windows, Linux y macOS sin instalarlo: solo hay que verificar la cuenta de Claude. Proyecto personal, no oficial de Anthropic.

## Preparar el pendrive

1. Copia al pendrive el contenido de [`versiones/v2.3`](versiones/v2.3). Mejor con formato exFAT, que funciona en los tres sistemas.
2. Abre Claude Portable: si falta Claude Code para ese sistema, se ofrece a descargarlo (unos 320 MB).

Para descargar otros sistemas por adelantado: `ClaudePortable.exe --agregar linux linux-arm mac mac-intel windows`.

Las instrucciones de uso están en [`plantilla/LEEME.txt`](plantilla/LEEME.txt).

## Qué hace con tu cuenta y con el equipo

- Pide verificar la cuenta en cada uso, en una ventana privada: Edge en Windows; Chrome, Edge, Brave o Firefox en macOS, y también Chromium en Linux. Si no hay ninguno, deja el enlace en pantalla.
- Al salir cierra la sesión y borra la credencial, también si se cierra la ventana.
- En macOS, Claude Code guarda la credencial en el Llavero del equipo. Al salir se borra de allí.
- Si se retira el pendrive o se corta la luz con Claude abierto, la credencial queda guardada hasta el siguiente uso.
- La configuración y el historial van al pendrive, sin cifrar, en `datos/config`. Los temporales van al disco del equipo y se borran al salir.
- Lo que Claude haga en el equipo por encargo tuyo queda en el equipo, y el sistema puede conservar sus propios registros.

Úsalo solo en equipos en los que tengas permiso, y evita iniciar sesión en equipos en los que no confíes.

## Cabecera fija

El mod de [`plantilla/cabecera`](plantilla/cabecera) mantiene a la vista el icono, la versión, el modelo, el plan y la carpeta, y a la derecha las temperaturas, el uso de CPU y RAM y el contexto libre. Lee las temperaturas de LibreHardwareMonitor en `localhost:8085`; sin él, el lanzador mide CPU y RAM (y las temperaturas en Linux). Para usarlo también en un Claude Code instalado, copia esa carpeta a `~/.claude/mods/cabecera` y añade su ruta a `CLAUDE_CODE_PLUGIN_DIRS` en el bloque `env` de `~/.claude/settings.json`.

El logo está animado: su color y sus gestos indican si Claude piensa, lee, escribe, ejecuta, espera respuesta o ha terminado, y reacciona a algunas palabras de los mensajes. Los estados se definen en [`cara.ts`](plantilla/cabecera/hooks/cara.ts).

## Código

Rust sin dependencias, un ejecutable de unos 0,4 MB por sistema.

```
cargo build --release
cargo test
```

GitHub Actions compila y prueba cada cambio en Windows, Linux (x64 y ARM) y macOS (Apple Silicon e Intel), con pendrives FAT32 y exFAT virtuales. Las pruebas no incluyen un inicio de sesión real.

## Requisitos

Windows 10 1809 o posterior de 64 bits, o una versión de Linux o macOS compatible con Claude Code, e internet. En Linux hace falta `curl` para descargar.
