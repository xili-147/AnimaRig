@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem ==========================================================================
rem  AnimaRig / LingGu Subnet - one-click local showcase launcher (Windows)
rem  ASCII-only on purpose: cmd.exe never garbles or crashes on any codepage.
rem  Built only on cmd builtins + findstr/netstat (+ optional curl probe).
rem  Usage:  START_SHOWCASE.bat           normal one-click launch
rem          START_SHOWCASE.bat /nocurl   skip curl readiness check
rem ==========================================================================
title AnimaRig Showcase - Local Server
cd /d "%~dp0"
if errorlevel 1 goto :NoCd
set "HOST=127.0.0.1"
set "WAITED=0"
set "INTERP="
set "ARGS="
set "NOCURL=%1"
set "REUSE="

rem ---- 1. Locate a Python 3 interpreter ------------------------------------
call :FindPython python ""
if not defined INTERP call :FindPython py "-3"
if not defined INTERP call :FindPython python3 ""
if not defined INTERP call :FindPython "D:\codex\Python\python.exe" ""
if not defined INTERP goto :NoPython

echo ============================================================
echo   AnimaRig - Local Showcase  [100%% offline, zero CDN]
echo   Python: %INTERP%%ARGS%
echo ============================================================
echo.

rem ---- 2. Pick a free port: 8765, then 8766, then 8767 ---------------------
call :PickPort 8765
if defined PORT goto :PortChosen
call :PickPort 8766
if defined PORT goto :PortChosen
call :PickPort 8767
if defined PORT goto :PortChosen
echo [ERROR] Ports 8765/8766/8767 are all busy. Close one of them and retry.
echo         Or open the exported portal directly: index.html
pause
endlocal
exit /b 1

:PortChosen
echo [OK] Using port %PORT% on %HOST%.
set "BASE=http://%HOST%:%PORT%"

rem ---- 3. Reuse a running server, otherwise start http.server --------------
call :Probe
if defined PROBE_OK goto :ReadyExisting

echo [..] Starting http.server on %HOST%:%PORT% ...
start "AnimaRig HTTP Server :%PORT%" /MIN %INTERP% %ARGS% -m http.server %PORT% --bind %HOST%

:WaitLoop
call :Probe
if defined PROBE_OK goto :Ready
set /a WAITED+=1
if "%WAITED%" NEQ "50" goto :WaitTick
echo [WARN] Server did not answer within ~10s. Opening the portal anyway.
goto :Ready
:WaitTick
ping -n 2 %HOST% >nul
goto :WaitLoop

:ReadyExisting
set "REUSE=1"
:Ready
if defined REUSE echo [OK] Port %PORT% was already serving HTTP - reusing the running server.
if not defined REUSE echo [OK] Server is up.
echo.
echo  Portal    %BASE%/index.html
echo  Showcase  %BASE%/showcase/index.html
echo  Demo      %BASE%/demo/index.html
echo  Pitch     %BASE%/pitch/slides.html
echo.
start "" "%BASE%/index.html"
if not defined REUSE echo Keep the minimized "AnimaRig HTTP Server :%PORT%" window open while presenting.
if not defined REUSE echo Close it ^(or press Ctrl+C inside it^) when you are done.
echo.
ping -n 4 %HOST% >nul
endlocal
exit /b 0

:NoCd
echo [ERROR] Could not enter "%~dp0" - run this file from its own folder.
pause
endlocal
exit /b 1

:NoPython
echo [ERROR] Python 3 was not found ^(checked python, py -3, python3, D:\codex\Python\python.exe^).
echo         Install Python 3 from https://www.python.org/downloads/ and run again.
pause
endlocal
exit /b 1

rem ======================= helpers ==========================================
rem Try <command> [args]  - succeeds only for an executable Python 3
:Try
"%~1" %~2 -c "import sys; sys.exit(0 if sys.version_info[0]==3 else 1)"
goto :eof

rem FindPython <command-or-path> <extra-args>  - sets INTERP and ARGS
:FindPython
set "INTERP="
set "ARGS="
set "_C=%~1"
set "_A=%~2"
if "%_C:~0,1%"=="\" set "_C=%_C:~1%"
set "_C=%_C:"=%"
where "%_C%" >nul 2>nul
if errorlevel 1 goto :eof
call :Try "%_C%" %_A%
if errorlevel 1 goto :eof
set "INTERP=%_C%"
set "ARGS=%_A%"
goto :eof

rem PickPort <n>  - sets PORT to n unless n is already LISTENING
:PickPort
set "PORT="
set "BOUND="
set "_P=%~1"
for /f "delims=" %%L in ('netstat -ano -p TCP ^| findstr /R /C:":%_P% .*LISTENING"') do set "BOUND=1"
if defined BOUND goto :eof
set "PORT=%_P%"
goto :eof

rem Probe  - sets PROBE_OK when the chosen port answers, and REUSE when it
rem          was already listening before this script started
:Probe
set "PROBE_OK="
if defined REUSE goto :ProbeSocket
if /i "%NOCURL%"=="/nocurl" goto :ProbeSocket
curl --version >nul 2>nul
if errorlevel 1 goto :ProbeSocket
curl -s -o NUL --max-time 2 "%BASE%/index.html" >nul 2>nul
if errorlevel 1 goto :eof
set "PROBE_OK=1"
set "REUSE=1"
goto :eof
:ProbeSocket
for /f "delims=" %%L in ('netstat -ano -p TCP ^| findstr /R /C:":%PORT% .*LISTENING"') do set "PROBE_OK=1"
if defined PROBE_OK set "REUSE=1"
goto :eof
