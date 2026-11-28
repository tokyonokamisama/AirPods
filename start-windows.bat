@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title SoundArchive
echo.
echo   SoundArchive · 声迹 · 私人聆听档案
echo   所有数据只在本机浏览器中处理，不会上传。
echo.

set PORT=4173
set LAN=
if /I "%1"=="lan" set LAN=--lan

if not exist "dist\index.html" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo   未找到 dist 目录，且没有安装 Node.js，无法构建。
    echo   请下载发布包 SoundArchive-offline.zip（已包含 dist），或安装 Node.js 20+ 后重试。
    pause
    exit /b 1
  )
  echo   首次运行：正在安装依赖并构建（只需一次，需要联网下载依赖）...
  call npm ci || goto :fail
  call npm run build:fast || goto :fail
)

where node >nul 2>nul
if not errorlevel 1 (
  start "" "http://localhost:%PORT%/"
  node tools\serve.mjs dist %PORT% %LAN%
  goto :eof
)

echo   未检测到 Node.js，使用 Windows 自带的 PowerShell 启动本地服务（仅本机访问）。
start "" "http://localhost:%PORT%/"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1" -Root "dist" -Port %PORT%
goto :eof

:fail
echo   构建失败，请检查上方错误信息。
pause
exit /b 1
