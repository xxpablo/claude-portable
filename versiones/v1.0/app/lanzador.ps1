# Claude Portable: abre Claude Code desde el pendrive, sin instalar nada en el equipo.
param([string]$Carpeta)

$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Claude Portable'
$raiz   = Split-Path $PSScriptRoot
$claude = Join-Path $PSScriptRoot 'claude.exe'
$config = Join-Path $raiz 'datos\config'
$tmp    = Join-Path $raiz 'datos\tmp'

function Salir([string]$Mensaje) {
    Write-Host "`n$Mensaje" -ForegroundColor Red
    Write-Host 'Pulsa Enter para cerrar.'
    [void][Console]::ReadLine()
    exit 1
}

function Limpiar {
    Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $claude } |
        Stop-Process -Force -ErrorAction SilentlyContinue
    # .claude.json guarda el correo de la cuenta; las carpetas de confianza no deben pasar a otro equipo.
    foreach ($n in '.credentials.json', '.claude.json', 'backups') {
        $ruta = Join-Path $config $n
        for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath $ruta); $i++) {
            Remove-Item -LiteralPath $ruta -Recurse -Force -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $ruta) { Start-Sleep -Milliseconds 200 }
        }
    }
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    -not (Test-Path -LiteralPath (Join-Path $config '.credentials.json'))
}

if (-not [Environment]::Is64BitOperatingSystem) { Salir 'Claude Code necesita Windows de 64 bits.' }
if ([Environment]::OSVersion.Version.Build -lt 17763) { Salir 'Claude Code necesita Windows 10 versión 1809 o posterior.' }
if (-not (Test-Path -LiteralPath $claude)) { Salir 'Falta app\claude.exe. Ejecuta Actualizar.cmd para descargarlo.' }

if (-not $Carpeta) { $Carpeta = [Environment]::GetFolderPath('Desktop') }
if (Test-Path -LiteralPath $Carpeta -PathType Leaf) { $Carpeta = Split-Path $Carpeta }
if (-not (Test-Path -LiteralPath $Carpeta -PathType Container)) { Salir "No existe la carpeta: $Carpeta" }
$Carpeta = (Resolve-Path -LiteralPath $Carpeta).ProviderPath

# Solo para este proceso: nada de esto queda guardado en el equipo.
# Se quitan las claves y ajustes de Claude que tenga el equipo, para usar siempre tu cuenta.
Get-ChildItem env: | Where-Object Name -match '^(ANTHROPIC|CLAUDE)' | ForEach-Object { Remove-Item "env:$($_.Name)" }
$env:CLAUDE_PORTABLE_ACTIVO = '1'
$env:CLAUDE_CONFIG_DIR  = $config
$env:CLAUDE_CODE_TMPDIR = $tmp
$env:TEMP = $tmp
$env:TMP  = $tmp
$env:DISABLE_UPDATES = '1'
$env:DISABLE_AUTOUPDATER = '1'
$env:DISABLE_INSTALLATION_CHECKS = '1'
$env:PATH = "$PSScriptRoot;$env:PATH"
$navegador = Join-Path $raiz 'ClaudePortable.exe'
if (Test-Path -LiteralPath $navegador) { $env:BROWSER = $navegador }

$codigo = 0
try {
    # Por si el pendrive se retiró sin cerrar la vez anterior.
    [void](Limpiar)
    try {
        [void](New-Item -ItemType Directory -Force $config, $tmp)
        [IO.File]::WriteAllText((Join-Path $config '.claude.json'), '{"hasCompletedOnboarding":true}')
        $ajustes = Join-Path $config 'settings.json'
        if (-not (Test-Path -LiteralPath $ajustes)) {
            # Sin esto Claude registra enlaces claude-cli:// en el Registro del equipo.
            [IO.File]::WriteAllText($ajustes, "{`r`n  `"disableDeepLinkRegistration`": `"disable`"`r`n}`r`n")
        }
    } catch { Salir "No se puede escribir en el pendrive: $($_.Exception.Message)" }

    Write-Host "`n  Claude Portable" -ForegroundColor Yellow
    Write-Host "  Carpeta de trabajo: $Carpeta"
    Write-Host "  Verifica tu cuenta de Claude en la ventana privada que se abrirá.`n"
    & $claude auth login --claudeai
    if ($LASTEXITCODE -ne 0) { Salir 'No se completó el inicio de sesión. Vuelve a abrir Claude Portable.' }

    Set-Location -LiteralPath $Carpeta
    & $claude
    $codigo = $LASTEXITCODE
}
finally {
    Set-Location -LiteralPath $env:SystemRoot   # suelta la carpeta para poder expulsar el pendrive
    if (Test-Path -LiteralPath (Join-Path $config '.credentials.json')) {
        $p = Start-Process $claude 'auth logout' -NoNewWindow -PassThru
        if (-not $p.WaitForExit(15000)) { $p.Kill() }
    }
    if (Limpiar) { Write-Host "`nSesión borrada del pendrive." -ForegroundColor Green }
    else { Salir 'ATENCIÓN: no se pudo borrar datos\config\.credentials.json. Bórralo a mano.' }
    Start-Sleep 2
}
exit $codigo
