@echo off
setlocal
pushd "%~dp0"
if exist ".venv-knowledge\Scripts\python.exe" (
  ".venv-knowledge\Scripts\python.exe" -B -m unittest discover -v -s tests
  goto done
)
py -3 -I -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1
if not errorlevel 1 (
   py -3 -B -m unittest discover -v -s tests
) else (
   python -B -m unittest discover -v -s tests
)
:done
echo These tests do not open apps or make external API calls.
pause
popd
endlocal
