"""Set up on first run, then start the server and print the phone address."""
import os
import socket
import subprocess
import sys
import venv
from pathlib import Path

if sys.version_info < (3, 11):
    sys.exit("Python 3.11 or newer is required: https://www.python.org/downloads/")

root = Path(__file__).resolve().parent
env = root / ".venv"
python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
ready = env / "installed"
if not ready.exists():
    print("First run: installing (a few minutes)...")
    venv.create(env, with_pip=True)
    subprocess.check_call([python, "-m", "pip", "install", "-q", "-r", root / "backend/requirements.txt"])
    ready.touch()

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
    try:
        s.connect(("192.0.2.1", 9))  # sends nothing; just reveals the local address
        ip = s.getsockname()[0]
    except OSError:
        ip = "localhost"
print(f"\n  Open on your iPhone (same Wi-Fi), in Safari:  http://{ip}:8000\n  Press Ctrl+C to stop.\n", flush=True)
try:
    subprocess.call([python, "-m", "uvicorn", "forecaster.api:app", "--host", "0.0.0.0", "--port", "8000",
                     "--log-level", "warning"], cwd=root / "backend")
except KeyboardInterrupt:
    pass
