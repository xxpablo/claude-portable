# Claude Portable

Lleva [Claude Code](https://code.claude.com/docs) en un pendrive y lo abre en cualquier Windows sin instalarlo: solo hay que verificar la cuenta de Claude. Proyecto personal, no oficial de Anthropic.

## Crear el pendrive

Abre `Crear-Pendrive.cmd` e indica la letra de la unidad. No formatea ni borra otros archivos. Compila el lanzador, descarga Claude Code (unos 315 MB) desde el servidor oficial y comprueba su SHA-256 y su firma digital.

## Usarlo

Las instrucciones están en [`src/LEEME.txt`](src/LEEME.txt), que se copia al pendrive.

## Qué hace con tu cuenta y con el equipo

- Pide verificar la cuenta en cada uso, en una ventana InPrivate de Edge.
- Al salir cierra la sesión y borra la credencial, también si se cierra la ventana con la X.
- Si se retira el pendrive o se corta la luz con Claude abierto, la credencial queda en él hasta el siguiente uso.
- La configuración, el historial y los temporales de Claude van al pendrive. Lo que Claude haga en el equipo por encargo tuyo sí queda en el equipo.
- El historial se conserva sin cifrar en `datos\config`. Para eliminarlo, borra la carpeta `datos`.
- Windows puede conservar sus propios registros de los programas abiertos.

Úsalo solo en equipos en los que tengas permiso, y evita iniciar sesión en equipos en los que no confíes.

## Requisitos

Windows 10 1809 o posterior de 64 bits e internet. Git es opcional.
