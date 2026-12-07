from __future__ import annotations

import os
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    print("[SmartCity360] Starting unified Node + FastAPI server on port 3000...")
    proc = subprocess.Popen([npm_cmd, "run", "dev"], cwd=str(ROOT))

    def handle_sig(_sig, _frame):
        proc.terminate()

    signal.signal(signal.SIGINT, handle_sig)
    signal.signal(signal.SIGTERM, handle_sig)

    while proc.poll() is None:
        time.sleep(0.5)
    return proc.returncode or 0


if __name__ == "__main__":
    raise SystemExit(main())
