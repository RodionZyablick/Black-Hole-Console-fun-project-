@echo off
setlocal
pushd "%~dp0"
if errorlevel 1 goto bad_folder

if not exist "package.json" goto incomplete_archive
if not exist "package-lock.json" goto incomplete_archive
if not exist "src\terminal.cjs" goto incomplete_archive

node -e "if (parseInt(process.versions.node, 10) < 20) process.exit(1)" >nul 2>&1
if errorlevel 1 goto missing_node

node "src\terminal.cjs" %*
if errorlevel 1 goto run_failed
popd
exit /b 0

:incomplete_archive
echo Extract the entire ZIP before opening START.cmd.
goto failed

:missing_node
echo Install Node.js 20 or newer, then reopen START.cmd.
goto failed

:run_failed
echo The animation could not start. See the error above.
goto failed

:bad_folder
echo The project folder could not be opened.
pause
exit /b 1

:failed
popd
pause
exit /b 1
