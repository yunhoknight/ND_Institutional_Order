@echo off
setlocal
cd /d "%LOCALAPPDATA%\NamdoProdOps\proxy" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Register-Caddy.ps1"
if errorlevel 1 (
    echo Setup failed. Check the message above.
    pause
    exit /b 1
)
echo Waiting for a publicly trusted HTTPS certificate...
powershell.exe -NoProfile -Command "for($i=0;$i -lt 20;$i++){curl.exe -fsS --noproxy '*' --resolve order.namdomarket.or.kr:443:127.0.0.1 --max-time 5 -o NUL https://order.namdomarket.or.kr/api/public/notices 2>$null; if($LASTEXITCODE -eq 0){exit 0}; Start-Sleep -Seconds 3}; exit 1"
if errorlevel 1 (
    echo Certificate or proxy not ready. Check caddy-runtime.log.
) else (
    echo Local HTTPS verified. External connectivity still requires a separate check.
)
pause
