@echo off
setlocal
pushd "%~dp0"
echo This optional setup downloads the pinned PDF parser into this project only.
echo Core JARVIS features work without it.
choice /M "Install optional PDF support"
if errorlevel 2 goto done
if not exist ".venv-knowledge\Scripts\python.exe" (
  py -3 -m venv .venv-knowledge
  if errorlevel 1 (
    python -m venv .venv-knowledge
    if errorlevel 1 goto failed
  )
)
".venv-knowledge\Scripts\python.exe" -m pip install -r requirements-knowledge.txt
if errorlevel 1 goto failed
".venv-knowledge\Scripts\python.exe" -I -c "import pypdf; print('PDF parser ready:',pypdf.__version__)"
if errorlevel 1 goto failed
echo Reopen Start-Jarvis.cmd to use PDF import.
goto done
:failed
echo PDF setup failed. You can still use text files in JARVIS.
:done
pause
popd
endlocal
