@echo off
setlocal
chcp 65001 >nul
title ChineseFish - Upload to GoldSaucer
where.exe node.exe >nul 2>&1
if errorlevel 1 (
    echo Node.js is required. Install Node.js and try again.
    pause
    exit /b 1
)
node.exe --use-system-ca "%~dp0tools\upload_platform.js" %*
echo.
pause
