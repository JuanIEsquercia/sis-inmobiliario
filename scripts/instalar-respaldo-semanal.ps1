# Registra (o actualiza) la tarea programada de Windows que corre el
# respaldo semanal los viernes a las 13:00. Si la PC estaba apagada a esa
# hora, corre apenas se prende. Ver docs/respaldos.md.
#
# Uso (una sola vez, desde la carpeta del proyecto):
#   powershell -ExecutionPolicy Bypass -File scripts\instalar-respaldo-semanal.ps1
$script = Join-Path $PSScriptRoot "respaldo-semanal.ps1"
$accion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$cuando = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At 13:00
$opciones = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "InmoGP - Respaldo semanal" -Description "Respaldo de la base y los archivos de producción (docs/respaldos.md)" -Action $accion -Trigger $cuando -Settings $opciones -Force | Out-Null
Get-ScheduledTask -TaskName "InmoGP - Respaldo semanal" | Get-ScheduledTaskInfo | Select-Object TaskName, NextRunTime
