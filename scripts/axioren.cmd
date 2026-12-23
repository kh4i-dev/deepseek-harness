@echo off
rem Double-click entry of AXIOREN: starts the app and opens it in the default browser.
title AXIOREN
cd /d "%~dp0.."
node scripts\start-axioren.mjs --open %*
if errorlevel 1 pause
