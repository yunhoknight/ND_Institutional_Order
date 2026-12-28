@echo off
setlocal
cd /d "%LOCALAPPDATA%\NamdoProdOps" || exit /b 1
if not exist mysql.dpapi (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Save-ProdCredential.ps1"
    if errorlevel 1 goto failed
)
"%SystemRoot%\System32\schtasks.exe" /Run /TN "NamdoProd-Start"
if errorlevel 1 goto failed
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Prod-Ops.ps1" Backup
if errorlevel 1 goto failed
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Prod-Ops.ps1" Verify
if errorlevel 1 goto failed
echo Backup verified.
powershell.exe -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri http://127.0.0.1:8187/api/public/notices -TimeoutSec 3 -ErrorAction Stop; if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Seconds 2};exit 1"
if errorlevel 1 goto failed
echo Server ready http://127.0.0.1:8187/
pause
exit /b 0
:failed
echo Setup or backup failed. Check the message above.
pause
exit /b 1
