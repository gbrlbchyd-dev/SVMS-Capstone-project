@echo off
title MFMC SVMS - Student Violation Monitoring System
color 0A
echo ===================================================================
echo   MARCELINO FULE MEMORIAL COLLEGE - GUIDANCE OFFICE
echo   Student Violation Monitoring System (SVMS)
echo   Initializing Backend Database & Starting Application...
echo ===================================================================
cd /d "%~dp0"

:: Start the application (starts Express server and Vite frontend)
start "SVMS Application Host" cmd /k "npm start"

:: Wait for services to prime
timeout /t 3 /nobreak >nul

:: Open the application in default web browser
start http://localhost:5173

echo ===================================================================
echo   SVMS is active at http://localhost:5173
echo   Records and Dashboards are ready.
echo ===================================================================
exit

