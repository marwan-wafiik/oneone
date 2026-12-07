# SmartCity360

AI-powered urban problem detection and Arabic civic complaint management. A citizen submits a photo, writes an Arabic (or English) complaint, and marks the location. FastAPI validates the upload, runs two independent single-class Computer Vision detectors (**Road Damage: `pothole`**, **Waste Detection: `trash`**) and Arabic NLP honestly, computes a transparent priority score (with nearby repeated reports), stores everything in SQLite, and visualizes incidents on an interactive self-contained dashboard.

```
Citizen -> Static Frontend (port 3000, RTL/LTR, zero-CDN map & charts)
        -> FastAPI Backend (port 8000) -> ReportProcessor
             ├── Image -> Road Damage YOLOv8n (models/road_damage/best.pt -> "pothole")
             │         -> Waste YOLOv8n (models/waste_detection/best.pt -> "trash")
             ├── Text  -> Arabic NLP (text_utils.normalize_arabic + TF-IDF/AraBERT)
             └── Context -> Nearby Repeat Count + Priority Estimator (Rules / Gated ML)
        -> SQLite (app/database/smartcity360.db) -> Dashboard & Detail View
```

## Current Status (Verified)

| Component | State | Details |
|---|---|---|
| FastAPI backend & SQLite repo | **Working** | All endpoints, upload limits (`MAX_UPLOAD_MB`), bilingual errors, dynamic `model.names`, `metrics.json` inspection, status updates |
| Static frontend (`app/frontend/`) | **Working** | Arabic RTL + English toggle, zero-CDN SVG vector map & charts, bounding-box detail viewer, `DEMO DATA` banner when models missing/demo active, priority disclaimer |
| Windows & cross-platform runners | **Working** | `run_project.ps1`, `stop_project.ps1`, `run_project.bat`, `stop_project.bat`, `scripts/run_all.py` |
| CV adapters (`potholes_voc`, `taco`) | **Tested on fixtures** | Single-class `pothole` & `trash` (70/20/10 split, SHA256 dedup, mandatory sanity checks + 12-image overlay) in Colab Notebooks `01` & `02` |
| Arabic NLP pipeline (`03`) | **Pipeline verified** | `scripts/generate_complaint_seed.py` creates `source=synthetic` starter CSV; `training/nlp_trainer.py` + `model_service` round-trip tested |
| Priority estimation (`04`) | **Rules baseline active** | Documented rules consuming unified detections + `scripts/export_for_labeling.py` + gated ML trainer (`beats_baseline`) |
| **Trained CV / NLP / Priority weights** | **Not yet trained locally** | Needs Google Colab T4 GPU (`01`, `02`) & real team-labelled data (`03`, `04`). Missing models always report `Model not trained/missing` honestly |

## Quick Start (Windows Laptop)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Run using **any** of these options:
- PowerShell: `.\run_project.ps1` (stop with `.\stop_project.ps1`)
- Windows CMD (bypasses PowerShell execution policy): `run_project.bat` (stop with `stop_project.bat`)
- Cross-platform Python: `.venv\Scripts\python.exe scripts\run_all.py`

Open `http://127.0.0.1:3000`. To pre-seed 30 clearly labelled **`DEMO DATA`** reports before real data arrives, copy `.env.example` to `.env` and set `DEMO_MODE=true`.

## Testing

```bash
pytest -v
python scripts/check_models.py
python scripts/e2e_test.py
```

## Documentation Index
- `docs/PROJECT_SPEC.md` — System scope, 6 complaint categories, and architectural contract.
- `docs/RUN_AND_INTEGRATION_GUIDE.md` — Setup, Colab training order, weight drop workflow, API reference, troubleshooting.
- `docs/DATASETS.md` — Annotated Potholes, TACO (`trash`), optional CLICK/3-class flags, and Masader Arabic NLP analysis.
- `docs/MODULES.md` — Module-by-module guide.
- `docs/TEAM_TASKS.md` — Remaining 1-week task split across 6 team members.
- `docs/FINAL_PRESENTATION_OUTLINE.md` — Defense structure, live demo script, limitations, future work.
- `docs/WHAT_IS_STILL_MISSING.md` — Honest summary of what still needs GPU training or real data collection.
