@echo off
setlocal
chcp 65001 >nul
title ChineseFish - Game Server
where.exe node.exe >nul 2>&1
if errorlevel 1 (
    echo Node.js is required. Install Node.js and try again.
    pause
    exit /b 1
)
node.exe "%~dp0tools\serve.js" --open --watch-parent
if errorlevel 1 pause
