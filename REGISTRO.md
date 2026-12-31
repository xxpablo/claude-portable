# Registro de versiones

## v2.2 (2026-12-31)
- La cabecera pasa a estar debajo del cuadro de texto.
- La cabecera muestra a la derecha la temperatura de CPU y GPU, el uso de CPU y RAM, y el porcentaje libre de la ventana de contexto.
- Los datos salen de LibreHardwareMonitor si está abierto con su servidor web. Si no, el lanzador mide CPU y RAM, y en Linux también las temperaturas. Lo que el equipo no informa aparece como `n/d`.

## v2.1 (2026-12-31)
- El icono de Claude, la versión, el modelo, el plan y la carpeta quedan siempre visibles sobre el cuadro de escritura. Es un mod de Claude Code (`app/cabecera`); para quitarlo, basta con borrar esa carpeta.

## v2.0 (2026-12-31)
- Reescrita en Rust, sin dependencias ni PowerShell al abrir. Medido en Windows frente a v1.0: de 0,5-2,6 s a 0,12 s hasta abrir Claude, y de 97 a 10 MB de memoria.
- Nuevas versiones para Linux (x64 y ARM) y macOS (Apple Silicon e Intel).
- Si falta Claude Code para el sistema del equipo, se ofrece a descargarlo. `Actualizar.cmd` renueva todos los sistemas del pendrive.
- En macOS borra también la credencial del Llavero.
- Los temporales pasan al disco del equipo, más rápido, y se borran al salir.
- `Crear-Pendrive.cmd` y `Alternativa.cmd` desaparecen: basta con copiar la carpeta.

## v1.0 (2026-12-31)
- Primera versión: lanzador `ClaudePortable.exe`, inicio de sesión en ventana privada y borrado de la sesión al salir.
- `Crear-Pendrive.cmd` prepara el pendrive y `Actualizar.cmd` renueva Claude Code, con comprobación de SHA-256 y firma.
