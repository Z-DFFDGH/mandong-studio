@echo off
cd /d "%~dp0"

if not exist "dist\renderer\index.html" (
  echo Building UI, please wait...
  call npm run build
)

set "ELECTRON_RUN_AS_NODE="
start "" "node_modules\electron\dist\electron.exe" .
