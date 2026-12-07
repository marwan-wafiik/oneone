from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    os.execvp("npx", ["npx", "vite", "--port", os.getenv("FRONTEND_PORT", "3000")])


if __name__ == "__main__":
    main()
