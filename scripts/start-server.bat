@echo off
REM Fallback: lance Vite depuis le dossier parent de /scripts
cd /d "%~dp0.."
if not exist "%USERPROFILE%\.radar-launcher" mkdir "%USERPROFILE%\.radar-launcher"

set "NODE_EXE="
if exist "%NVM_SYMLINK%\node.exe" set "NODE_EXE=%NVM_SYMLINK%\node.exe"
if not defined NODE_EXE if exist "C:\nvm4w\nodejs\node.exe" set "NODE_EXE=C:\nvm4w\nodejs\node.exe"
if not defined NODE_EXE set "NODE_EXE=node"

echo ===== %DATE% %TIME% =====>> "%USERPROFILE%\.radar-launcher\server.log"
"%NODE_EXE%" ".\node_modules\vite\bin\vite.js" --host --port 5173 >> "%USERPROFILE%\.radar-launcher\server.log" 2>&1
