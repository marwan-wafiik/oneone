from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.database.db import init_and_migrate_db
from config.settings import DATABASE_PATH


def main() -> None:
    init_and_migrate_db()
    print(f"[OK] SQLite database ready at {DATABASE_PATH}")


if __name__ == "__main__":
    main()
