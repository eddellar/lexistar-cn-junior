@echo off
chcp 65001 >nul
setlocal
title 《词灵星穹：精灵进化远征》便携版 - 中国小升初至中考英语词库冒险
cd /d "%~dp0"

if not exist "%~dp0app\index.html" (
  echo.
  echo [错误] 找不到程序目录 app\index.html 。
  echo 请先把压缩包完整解压到一个文件夹中，再双击 Start-LexiStar.bat 启动！
  echo.
  pause
  exit /b 1
)

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo [错误] 当前系统缺少 Windows PowerShell，无法启动本地便携服务。
  pause
  exit /b 1
)

echo.
echo 正在启动《词灵星穹：精灵进化远征》便携版（免安装 / 自动本地存档）...
echo 你的词灵进化进度与 2,350 词记忆曲线将自动保存在 userdata\save.json 中。
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0app-server.ps1"
if errorlevel 1 (
  echo.
  echo [提示] 本地服务未能正常启动，请查看上方提示信息。
  pause
  exit /b 1
)

endlocal
