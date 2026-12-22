"""Run the app without a persistent console window on Windows."""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
python = Path(sys.executable)
window = python.with_name('pythonw.exe')
use_window = os.name == 'nt' and window.is_file() and 'WindowsApps' not in str(window)
cmd = [str(window if use_window else python), '-I', '-B', str(root / 'main.py')]
if use_window:
    subprocess.Popen(cmd, cwd=root, close_fds=True)
else:
    raise SystemExit(subprocess.call(cmd, cwd=root))
