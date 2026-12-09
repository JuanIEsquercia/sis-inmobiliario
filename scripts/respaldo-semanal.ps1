# Lo corre la tarea programada "InmoGP - Respaldo semanal" (viernes).
# Abre Docker Desktop si hace falta, corre el respaldo y muestra una
# notificación de Windows con el resultado. Ver docs/respaldos.md.
$ErrorActionPreference = "Continue"
$proyecto = Split-Path -Parent $PSScriptRoot
Set-Location $proyecto
$registro = Join-Path $proyecto "respaldos\semanal\ultima-corrida.log"
New-Item -ItemType Directory -Force (Split-Path $registro) | Out-Null

function Show-Aviso($titulo, $texto, $tipo) {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $n = New-Object System.Windows.Forms.NotifyIcon
  $n.Icon = if ($tipo -eq "Error") { [System.Drawing.SystemIcons]::Error } else { [System.Drawing.SystemIcons]::Information }
  $n.Visible = $true
  $n.ShowBalloonTip(20000, $titulo, $texto, $tipo)
  Start-Sleep -Seconds 20
  $n.Dispose()
}

# Docker Desktop: abrirlo y esperar hasta 5 minutos a que responda.
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  $exe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
  if (Test-Path $exe) { Start-Process $exe }
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { break }
  }
}

$salida = & npm.cmd run -s respaldo:semanal 2>&1
$codigo = $LASTEXITCODE
$salida | Out-File -FilePath $registro -Encoding utf8

if ($codigo -eq 0 -or $codigo -eq 2) {
  # 2 = base respaldada, pero faltaron algunos archivos de Storage.
  $ultimo = Get-Content (Join-Path $proyecto "respaldos\semanal\ULTIMO.txt") -Raw -ErrorAction SilentlyContinue
  $icono = if ($codigo -eq 2) { "Warning" } else { "Info" }
  Show-Aviso "Respaldo semanal InmoGP" ($ultimo.Trim()) $icono
} else {
  $err = ($salida | Select-String "ERROR" | Select-Object -Last 1)
  Show-Aviso "Respaldo semanal InmoGP: FALLÓ" ("$err`nDetalle en respaldos\semanal\ultima-corrida.log") "Error"
}
exit $codigo
