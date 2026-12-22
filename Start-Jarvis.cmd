@echo off
setlocal
pushd "%~dp0"
if not exist "web\index.html" goto missing
if not exist "main.py" goto missing
if exist ".venv-knowledge\Scripts\python.exe" (
  ".venv-knowledge\Scripts\python.exe" -I -c "import sys,sqlite3,pypdf; assert sys.version_info >= (3,10)" >nul 2>&1
  if not errorlevel 1 (
    ".venv-knowledge\Scripts\python.exe" -I -B launch.py
    if errorlevel 1 goto failed
    goto done
  )
)
py -3 -I -c "import sys,sqlite3; assert sys.version_info >= (3,10)" >nul 2>&1
if not errorlevel 1 (
  py -3 -I -B launch.py
  if errorlevel 1 goto failed
  goto done
)
python -I -c "import sys,sqlite3; assert sys.version_info >= (3,10)" >nul 2>&1
if not errorlevel 1 (
  python -I -B launch.py
  if errorlevel 1 goto failed
  goto done
)
echo Install Python 3.10 or newer for Windows from https://www.python.org/downloads/windows/
echo Enable the Python launcher or Add Python to PATH during installation.
echo Reopen this launcher when installation is complete.
pause
goto done
:missing
echo Extract the full ZIP before using Start-Jarvis.cmd.
pause
goto done
:failed
echo Startup failed. Run Check.cmd from this folder for diagnostics.
pause
:done
popd
endlocal
