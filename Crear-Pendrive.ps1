# Prepara un pendrive (o carpeta) con Claude Portable. No formatea ni borra otros archivos.
param([string]$Destino)

$ErrorActionPreference = 'Stop'
if (-not $Destino) {
    $usb = @([IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Removable' -and $_.IsReady })
    if ($usb) { Write-Host 'Pendrives conectados:'; $usb | ForEach-Object { Write-Host "  $($_.Name) $($_.VolumeLabel) - $([int]($_.AvailableFreeSpace / 1MB)) MB libres" } }
    else { Write-Host 'No se detecta ningún pendrive.' }
    $Destino = (Read-Host 'Letra del pendrive (por ejemplo E) o ruta de una carpeta').Trim()
    if (-not $Destino) { exit 1 }
}
if ($Destino -match '^[A-Za-z]:?\\?$') { $Destino = $Destino.Substring(0, 1) + ':\' }
if (-not (Test-Path -LiteralPath ([IO.Path]::GetPathRoot([IO.Path]::GetFullPath($Destino))))) { Write-Host "No existe la unidad de $Destino" -ForegroundColor Red; exit 1 }

$raiz = Join-Path $Destino 'Claude Portable'
$app  = Join-Path $raiz 'app'
[void](New-Item -ItemType Directory -Force $app)

$csc = "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /optimize /target:exe "/out:$raiz\ClaudePortable.exe" "$PSScriptRoot\src\ClaudePortable.cs"
if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo compilar el lanzador.' -ForegroundColor Red; exit 1 }
Copy-Item "$PSScriptRoot\src\lanzador.ps1", "$PSScriptRoot\src\actualizar.ps1" $app -Force
Copy-Item "$PSScriptRoot\src\*.cmd", "$PSScriptRoot\src\LEEME.txt" $raiz -Force

& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$app\actualizar.ps1"
if ($LASTEXITCODE -ne 0) { exit 1 }
Write-Host "`nListo: abre $raiz\ClaudePortable.exe" -ForegroundColor Green
