# Descarga la última versión oficial de Claude Code y la comprueba antes de reemplazar la actual.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$origen  = 'https://downloads.claude.ai/claude-code-releases'
$destino = Join-Path $PSScriptRoot 'claude.exe'
$nuevo   = Join-Path $PSScriptRoot 'claude.nuevo.exe'
$marca   = Join-Path $PSScriptRoot 'version.txt'

try {
    $version = "$(Invoke-RestMethod "$origen/latest")".Trim()
    if ($version -notmatch '^\d+\.\d+\.\d+') { throw "Versión no reconocida: $version" }
    if ((Test-Path -LiteralPath $destino) -and (Test-Path -LiteralPath $marca) -and
        (Get-Content -LiteralPath $marca -Raw).Trim() -eq $version) {
        Write-Host "Claude Code $version ya es la última versión." -ForegroundColor Green
        exit 0
    }
    $datos = (Invoke-RestMethod "$origen/$version/manifest.json").platforms.'win32-x64'
    Write-Host "Descargando Claude Code $version ($([int]($datos.size / 1MB)) MB)..."
    & "$env:SystemRoot\System32\curl.exe" -fL --retry 3 --progress-bar -o $nuevo "$origen/$version/win32-x64/$($datos.binary)"
    if ($LASTEXITCODE -ne 0) { throw 'Falló la descarga.' }

    Write-Host 'Comprobando SHA-256 y firma digital...'
    if ((Get-FileHash -LiteralPath $nuevo -Algorithm SHA256).Hash -ne $datos.checksum) { throw 'El SHA-256 no coincide.' }
    $firma = Get-AuthenticodeSignature -LiteralPath $nuevo
    if ($firma.Status -ne 'Valid' -or $firma.SignerCertificate.Subject -notmatch 'O="Anthropic, PBC"') {
        throw 'La firma digital no es de Anthropic.'
    }
    Move-Item -LiteralPath $nuevo -Destination $destino -Force
    Set-Content -LiteralPath $marca -Value $version -Encoding Ascii
    Write-Host "Claude Code $version listo." -ForegroundColor Green
}
catch {
    Remove-Item -LiteralPath $nuevo -Force -ErrorAction SilentlyContinue
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
