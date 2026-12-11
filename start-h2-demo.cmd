@echo off
setlocal
pushd "%~dp0"
if not exist "target\intake-1.0.0.jar" (
  echo Build the JAR first. See README.md.
  pause
  popd
  exit /b 1
)
echo Order portal: http://127.0.0.1:8189/
echo Staff portal: http://127.0.0.1:8189/orders
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; . .\scripts\demo-mail-key.ps1; Initialize-DemoMailKey; java -jar target/intake-1.0.0.jar --spring.profiles.active=h2-demo; exit $LASTEXITCODE"
if errorlevel 1 pause
popd
