# SmartCity360

**SmartCity360** is a bilingual (English / Arabic with full RTL layout), dual-theme (Light / Dark) civic operations and urban AI triage platform built around Greater Cairo municipal incident management.

---

## Architecture Overview

SmartCity360 supports two seamless execution modes sharing an identical REST API and SQLite schema (`app/database/smartcity360.db`):

1. **Full Python ML + FastAPI Mode** (`app/backend/main.py`):
   - **Arabic Complaint NLP** (`models/complaint_nlp/tfidf_pipeline.joblib`): scikit-learn `1.6.1` `Pipeline` (`FeatureUnion` of word TF-IDF 1–2g + char_wb TF-IDF 2–5g -> `LogisticRegression(class_weight='balanced')`). Uses `normalize_arabic()` in `app/services/text_utils.py`.
   - **4-Level Priority Estimator** (`models/priority/priority_model.joblib`): dict bundle `{"model": GradientBoostingClassifier, "feature_names": [...], "labels": [...]}` outputting `Low`, `Medium`, `High`, `Critical` (AR: `منخفضة`, `متوسطة`, `عالية`, `حرجة`) with vector alignment in exact `bundle["feature_names"]` order and automatic `rule_baseline` fallback.
   - **Waste Detection YOLO** (`models/waste/best.pt`): YOLOv8 single-class (`Waste`) detector with mtime-keyed hot-reload caching and live confidence slider (default `0.25`).
   - **Road Damage YOLO** (`models/road/best.pt`): same contract; returns `"unavailable"` cleanly without crashing or fabricating boxes when weights are absent.

2. **Node/Express + `node:sqlite` Runtime Mode** (`server.ts` + `server/sqliteBackend.ts`):
   - Automatically activates when Python FastAPI dependencies are not installed in the host environment.
   - Serves the Vite/React frontend on port `3000`, persists reports and audit timelines in SQLite, seeds 240 demo Cairo/Giza incidents (`is_demo=1`), computes 250m / 30d nearby repeat counts, and falls back honestly to `unavailable` / `rule_baseline` when `.joblib` / `.pt` files are absent.

---

## Quick Start

### Node / Preview Mode
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Python FastAPI + ML Mode (when using `.joblib` / `.pt` models)
```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pip install -r requirements-cv.txt  # optional, for YOLO inference

python scripts/init_db.py
python scripts/check_models.py
python scripts/run_all.py
```

---

## Expected Model Weights Directory

Paths are configurable via `.env` (see `.env.example`):

| Model | Default Path | Fallback / Behavior if Missing |
| --- | --- | --- |
| Arabic Complaint NLP | `models/complaint_nlp/tfidf_pipeline.joblib` | Reports `source: "unavailable"`, keyword fallback classifier |
| 4-Level Priority | `models/priority/priority_model.joblib` | Reports `priority_source: "rule_baseline"`, rule scoring |
| Waste YOLO | `models/waste/best.pt` | Reports `"unavailable"`, empty detections |
| Road Damage YOLO | `models/road/best.pt` | Reports `"unavailable"`, hot-reloads on drop-in |

> **Important:** `scikit-learn==1.6.1` is pinned in `requirements.txt` to match the `.joblib` serialization version.

---

## Canonical Label Mapping (`config/settings.py`)

| Model Output Label | Canonical Category Key | EN UI Label | AR UI Label |
| --- | --- | --- | --- |
| `Road Damage` | `road_damage` | Road Damage | تلف الطرق والحفر |
| `Waste Accumulation` | `waste_accumulation` | Waste Accumulation | تراكم القمامة والمخلفات |
| `Street Lighting` | `street_lighting` | Street Lighting | أعطال إنارة الشوارع |
| `Water Problems` | `water_drainage` | Water & Drainage | مشاكل المياه والصرف |
| `Traffic Issues` | `sidewalk_obstruction` | Traffic / Obstruction | مشاكل مرورية وإشغال |
| `Other` | `other` | Other Civic Issue | بلاغات أخرى |

---

## Model Metrics & Honest Limitations

- **Arabic Complaint NLP**: Validation macro-F1 `0.958`, Test macro-F1 `0.966` — **measured on a tiny 27-row test set**. Predictions below `0.45` confidence are flagged for manual operator review.
- **4-Level Priority Estimator**: Macro-F1 `≈ 0.90` against **synthetic rule-labeled data** (agreement with heuristic rules, not field ground truth). Every priority badge displays the disclosure: *"Decision-support estimate — trained on synthetic data, not an engineering assessment"*.
- **Waste Detection YOLO**: Precision `0.635`, Recall `0.497`, mAP50 `0.539`, mAP50-95 `0.384` (~13 ms on T4). Moderate recall is mitigated via an interactive confidence slider (default `0.25`) and dynamic `<canvas>` bounding boxes.
- **Road Damage YOLO**: Treated as `"unavailable"` until `models/road/best.pt` is supplied.
- **Operational Scope**: Intended strictly for municipal maintenance scheduling and triage support — not for emergency dispatch, life-safety alerting, or engineering certification.

---

## Testing

### TypeScript / Node Logic & API Tests
```bash
npx tsx --test src/utils/civicLogic.test.ts server/api.test.ts
```

### Python FastAPI & ML Contract Tests
```bash
pytest
```
*(Requires Python dependencies from `requirements.txt` to be installed.)*
