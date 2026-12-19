"""Run the packaged local server and the browser regression suite together."""
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
server = subprocess.Popen([sys.executable,"-m","uvicorn","backend.local:app","--host","127.0.0.1",
                           "--port","5173","--no-access-log"],cwd=root)
try:
    for _ in range(100):
        if server.poll() is not None:
            raise SystemExit("The app exited. Check your frontend build and free port 5173.")
        try:
            with urlopen("http://127.0.0.1:5173/api/v1/health",timeout=1) as response:
                if response.status == 200:
                    break
        except OSError:
            pass
        time.sleep(.2)
    else:
        raise SystemExit("The local server did not become ready.")
    sys.exit(subprocess.call([sys.executable,"-m","unittest","discover","-s","tests","-v",*sys.argv[1:]],cwd=root))
finally:
    server.terminate()
    try:
        server.wait(timeout=8)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
