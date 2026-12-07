from __future__ import annotations

import os
from pathlib import Path
from typing import Any

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - optional when running stdlib scripts
    def load_dotenv(*_args, **_kwargs):
        return False

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _resolve_path(env_key: str, default_rel: str) -> Path:
    raw = os.getenv(env_key, default_rel).strip() or default_rel
    p = Path(raw)
    return p if p.is_absolute() else (BASE_DIR / p)


DATABASE_PATH: Path = _resolve_path("DATABASE_PATH", "app/database/smartcity360.db")
UPLOAD_DIR: Path = _resolve_path("UPLOAD_DIR", "uploads")

# Primary model paths matching the trained model contracts, with legacy fallbacks
ROAD_MODEL_PATH: Path = _resolve_path("ROAD_MODEL_PATH", "models/road/best.pt")
ROAD_MODEL_FALLBACK_PATH: Path = BASE_DIR / "models/road_damage/best.pt"

WASTE_MODEL_PATH: Path = _resolve_path("WASTE_MODEL_PATH", "models/waste/best.pt")
WASTE_MODEL_FALLBACK_PATH: Path = BASE_DIR / "models/waste_detection/best.pt"

NLP_MODEL_TYPE: str = os.getenv("NLP_MODEL_TYPE", "tfidf").strip().lower()
NLP_MODEL_PATH: Path = _resolve_path("NLP_MODEL_PATH", "models/complaint_nlp/tfidf_pipeline.joblib")
PRIORITY_MODEL_PATH: Path = _resolve_path("PRIORITY_MODEL_PATH", "models/priority/priority_model.joblib")

DETECTION_CONFIDENCE_THRESHOLD: float = float(os.getenv("DETECTION_CONFIDENCE_THRESHOLD", "0.25"))
LOW_CONFIDENCE_THRESHOLD: float = float(os.getenv("LOW_CONFIDENCE_THRESHOLD", "0.45"))
MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "10"))
NEARBY_RADIUS_KM: float = float(os.getenv("NEARBY_RADIUS_KM", "0.25"))
NEARBY_WINDOW_DAYS: int = int(os.getenv("NEARBY_WINDOW_DAYS", "30"))
DEMO_MODE: bool = os.getenv("DEMO_MODE", "true").strip().lower() in {"1", "true", "yes", "on"}

BACKEND_HOST: str = os.getenv("BACKEND_HOST", "127.0.0.1")
BACKEND_PORT: int = int(os.getenv("BACKEND_PORT", "8000"))

# Single canonical mapping dictionary from trained Arabic NLP model classes -> app categories
MODEL_LABEL_TO_CATEGORY: dict[str, str] = {
    "Road Damage": "road_damage",
    "Waste Accumulation": "waste_accumulation",
    "Street Lighting": "street_lighting",
    "Water Problems": "water_drainage",
    "Traffic Issues": "sidewalk_obstruction",
    "Other": "other",
}

CATEGORY_TO_MODEL_LABEL: dict[str, str] = {v: k for k, v in MODEL_LABEL_TO_CATEGORY.items()}

CATEGORIES: dict[str, dict[str, str]] = {
    "road_damage": {
        "en": "Road Damage",
        "ar": "تلف الطرق والحفر",
        "color": "#ea580c",
    },
    "waste_accumulation": {
        "en": "Waste Accumulation",
        "ar": "تراكم القمامة والمخلفات",
        "color": "#16a34a",
    },
    "street_lighting": {
        "en": "Street Lighting",
        "ar": "أعطال إنارة الشوارع",
        "color": "#eab308",
    },
    "water_drainage": {
        "en": "Water & Drainage",
        "ar": "مشاكل المياه والصرف",
        "color": "#0284c7",
    },
    "sidewalk_obstruction": {
        "en": "Traffic / Obstruction",
        "ar": "مشاكل مرورية وإشغال",
        "color": "#7c3aed",
    },
    "other": {
        "en": "Other Civic Issue",
        "ar": "بلاغات أخرى",
        "color": "#64748b",
    },
}

# 4-Level Priority Contract
PRIORITY_LEVELS: list[str] = ["Low", "Medium", "High", "Critical"]

PRIORITY_META: dict[str, dict[str, str]] = {
    "Critical": {
        "en": "Critical",
        "ar": "حرجة",
        "color": "#b91c1c",
    },
    "High": {
        "en": "High",
        "ar": "عالية",
        "color": "#ea580c",
    },
    "Medium": {
        "en": "Medium",
        "ar": "متوسطة",
        "color": "#d97706",
    },
    "Low": {
        "en": "Low",
        "ar": "منخفضة",
        "color": "#15803d",
    },
}

REPORT_STATUSES: list[str] = ["open", "in_progress", "resolved", "dismissed"]

PRIORITY_DISCLAIMER: dict[str, str] = {
    "en": "Decision-support estimate — trained on synthetic data, not an engineering assessment",
    "ar": "تقدير استرشادي لدعم القرار — مُدرَّب على بيانات اصطناعية وليس تقييماً هندسياً",
}

MODEL_REGISTRY_META: dict[str, dict[str, Any]] = {
    "complaint_nlp": {
        "id": "complaint_nlp",
        "name_en": "Arabic Complaint Classifier",
        "name_ar": "مصنف البلاغات العربية",
        "architecture": "FeatureUnion(Word TF-IDF 1–2g + CharWB TF-IDF 2–5g) → LogisticRegression(balanced)",
        "classes": list(MODEL_LABEL_TO_CATEGORY.keys()),
        "metrics": {
            "val_macro_f1": 0.958,
            "test_macro_f1": 0.966,
            "test_rows": 27,
        },
        "limitation_en": "Evaluated on a tiny held-out test split (27 rows). Real-world dialect drift may reduce accuracy; predictions below 0.45 confidence are flagged.",
        "limitation_ar": "تم التقييم على مجموعة اختبار صغيرة (٢٧ صفاً فقط). قد يؤثر تنوع اللهجات على الدقة؛ تُعلَّم التنبؤات دون ٠.٤٥ كمنخفضة الثقة.",
    },
    "priority_estimator": {
        "id": "priority_estimator",
        "name_en": "4-Level Priority Estimator",
        "name_ar": "مُقدِّر الأولوية رباعي المستويات",
        "architecture": "GradientBoostingClassifier (bundle feature_names alignment) + Rule Baseline fallback",
        "classes": PRIORITY_LEVELS,
        "metrics": {
            "synthetic_macro_f1": 0.90,
        },
        "limitation_en": "Trained on synthetic rule-labelled data; F1 ≈ 0.90 measures agreement with synthetic rules rather than verified municipal triage outcomes.",
        "limitation_ar": "مُدرَّب على بيانات اصطناعية موسومة بقواعد؛ معامل F1 ≈ 0.90 يقيس التطابق مع تلك القواعد وليس تقييماً ميدانياً حقيقياً.",
    },
    "waste_detector": {
        "id": "waste_detector",
        "name_en": "Waste Accumulation Detector",
        "name_ar": "كاشف تراكم المخلفات (YOLO)",
        "architecture": "YOLOv8 single-class detector ('Waste')",
        "classes": ["Waste"],
        "metrics": {
            "precision": 0.635,
            "recall": 0.497,
            "map50": 0.539,
            "map50_95": 0.384,
            "t4_latency_ms": 13.0,
        },
        "limitation_en": "Single-class ('Waste') with moderate recall (0.497) and mAP50 (0.539); default threshold 0.25 balances missed piles vs. false positives.",
        "limitation_ar": "فئة واحدة فقط (Waste) باستدعاء متوسط (٠.٤٩٧) وmAP50 (٠.٥٣٩)؛ عتبة ٠.٢٥ توازن بين الاكتشاف والإنذارات الكاذبة.",
    },
    "road_detector": {
        "id": "road_detector",
        "name_en": "Road Damage / Pothole Detector",
        "name_ar": "كاشف الحفر وتلف الطرق (YOLO)",
        "architecture": "YOLOv8 single-class detector ('Road Damage' / 'pothole')",
        "classes": ["Road Damage"],
        "metrics": {
            "note": "Drop models/road/best.pt to activate live metrics and mtime hot-reload.",
        },
        "limitation_en": "Hot-reloads automatically when models/road/best.pt is provided; reports unavailable cleanly without fabricating boxes.",
        "limitation_ar": "يتم تحميله تلقائياً فور وضع models/road/best.pt؛ يظهر كغير متاح بوضوح دون تزييف نتائج.",
    },
}


def resolve_existing_model_path(primary: Path, fallback: Path | None = None) -> Path | None:
    if primary.exists() and primary.is_file():
        return primary
    if fallback is not None and fallback.exists() and fallback.is_file():
        return fallback
    return None
