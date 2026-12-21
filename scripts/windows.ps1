# Instala (o quita, con -Quitar) el servicio de WhatsApp como tarea programada de Windows.
# Solo ASCII: PowerShell 5.1 lee mal los acentos en archivos sin BOM.
param([switch]$Quitar)
$ErrorActionPreference = 'Stop'
$Task = 'GymWhatsApp'
$Dir = Split-Path -Parent $PSScriptRoot
$Log = Join-Path $Dir 'data\servicio.log'

function Stop-Worker {
  if (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $Task }
  # Solo el node de esta carpeta, nunca otros programas.
  $entry = Join-Path $Dir 'worker\index.ts'
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($entry) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
function Read-Secret($Name) {
  $s = Read-Host "Pega $Name y presiona Enter (no se vera el texto)" -AsSecureString
  $v = (New-Object System.Net.NetworkCredential('', $s)).Password.Trim()
  if ($v.StartsWith("$Name=")) { $v = $v.Substring($Name.Length + 1) }
  $v
}

try {
  if ($Quitar) {
    Stop-Worker
    if (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $Task -Confirm:$false }
    Write-Host 'Listo. Servicio detenido y arranque automatico desactivado.'
    exit 0
  }

  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Este Windows es de 32 bits y Node.js necesita 64 bits.' }
  if ([Environment]::OSVersion.Version.Major -lt 10) { throw 'Se necesita Windows 10 o posterior.' }
  if ($Dir -match 'OneDrive|\\Temp\\') { throw 'Mueve la carpeta del proyecto a C:\gym_whatsapp y vuelve a intentarlo.' }
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) { throw 'Falta Node.js. Instala la version LTS x64 desde https://nodejs.org' }
  $node = $nodeCmd.Source
  $version = & $node -v
  if ([version]$version.TrimStart('v') -lt [version]'22.18.0') { throw "Node.js es muy antiguo ($version). Instala la version LTS x64." }

  Stop-Worker
  Set-Location $Dir
  New-Item -ItemType Directory -Force (Join-Path $Dir 'data') | Out-Null

  # Solo este usuario, SYSTEM y los administradores pueden leer las claves y la sesion.
  $me = [Security.Principal.WindowsIdentity]::GetCurrent()
  & icacls.exe $Dir /inheritance:r /grant:r "*$($me.User.Value):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron proteger los permisos de la carpeta.' }

  $envFile = Join-Path $Dir '.env.local'
  if (-not (Test-Path $envFile)) {
    Write-Host 'Usa los mismos valores que en Vercel.'
    $url = Read-Secret 'DATABASE_URL'
    if ($url -notmatch '^postgres(ql)?://\S+@\S+/\S+$') { throw 'DATABASE_URL no es valida: debe empezar por postgresql://' }
    $secret = Read-Secret 'APP_SECRET'
    if ($secret -notmatch '^\S{32,}$') { throw 'APP_SECRET no es valido: copialo completo desde Vercel.' }
    [IO.File]::WriteAllText($envFile, "DATABASE_URL=$url`nAPP_SECRET=$secret`n")
  }
  $envText = [IO.File]::ReadAllText($envFile)
  foreach ($n in 'DATABASE_URL', 'APP_SECRET') { if ($envText -notmatch "(?m)^$n=\S+") { throw "Falta $n en .env.local" } }

  Write-Host 'Instalando dependencias (puede tardar varios minutos)...'
  & (Join-Path (Split-Path -Parent $node) 'npm.cmd') ci --omit=dev --no-audit --no-fund --loglevel=error
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias. Revisa el internet y repite.' }

  # Conectado a la corriente no se suspende; la pantalla si puede apagarse.
  & powercfg.exe /change standby-timeout-ac 0
  & powercfg.exe /change hibernate-timeout-ac 0

  if (Test-Path $Log) { Remove-Item $Log -Force }
  $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\cmd.exe" -Argument "/d /c scripts\servicio-windows.cmd `"$node`"" -WorkingDirectory $Dir
  # El segundo disparador revisa cada 5 minutos: cubre el inicio rapido de Windows, que puede omitir el de arranque.
  $triggers = @(
    (New-ScheduledTaskTrigger -AtStartup),
    (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5))
  )
  # S4U: corre sin que nadie inicie sesion y sin guardar la contrasena de Windows.
  $principal = New-ScheduledTaskPrincipal -UserId $me.Name -LogonType S4U -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $Task -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName $Task

  for ($i = 0; $i -lt 60; $i++) {
    if ((Test-Path $Log) -and (Select-String -Path $Log -Pattern 'Servicio iniciado' -Quiet)) {
      Write-Host ''
      Write-Host 'LISTO. El servicio esta activo y arrancara solo con Windows.' -ForegroundColor Green
      Write-Host 'Ahora entra al panel web > Conexiones y enlaza WhatsApp.'
      exit 0
    }
    Start-Sleep -Seconds 1
  }
  Write-Host 'Quedo instalado, pero todavia no confirma el arranque. Ultimos mensajes:' -ForegroundColor Yellow
  if (Test-Path $Log) { Get-Content $Log -Tail 5 -Encoding UTF8 }
  exit 1
} catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
