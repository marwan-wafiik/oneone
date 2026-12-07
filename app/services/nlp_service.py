from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import joblib

from app.services.text_utils import normalize_arabic
from config.settings import (
    LOW_CONFIDENCE_THRESHOLD,
    MODEL_LABEL_TO_CATEGORY,
    MODEL_REGISTRY_META,
    NLP_MODEL_PATH,
)

logger = logging.getLogger("smartcity360.nlp")

_NLP_CACHE: dict[str, Any] = {"mtime": None, "pipeline": None, "error": None}

# Keyword heuristic ONLY used as transparent fallback when tfidf_pipeline.joblib is not present
_FALLBACK_KEYWORDS: dict[str, list[str]] = {
    "road_damage": ["حفره", "حفر", "اسفلت", "رصيف مكسور", "طريق", "مطبات", "كسر", "pothole", "road", "asphalt", "crack"],
    "waste_accumulation": ["قمامه", "زباله", "مخلفات", "نفايات", "صندوق", "trash", "waste", "garbage", "dump"],
    "street_lighting": ["اناره", "عمود", "نور", "لمبه", "مظلم", "كشاف", "ظلام", "light", "lamp", "dark", "pole"],
    "water_drainage": ["مياه", "صرف", "مجاري", "ماسوره", "بالوعه", "غرق", "تسريب", "water", "sewage", "drain", "leak", "flood"],
    "sidewalk_obstruction": ["مرور", "اشغال", "زحام", "تكدس", "سيارات", "مخالف", "رصيف", "باعه", "traffic", "obstruction", "blocked", "parking"],
}


def _load_pipeline() -> tuple[Any | None, str | None]:
    path: Path = NLP_MODEL_PATH
    if not path.exists() or not path.is_file():
        return None, f"Model file not found at {path}"
    mtime = path.stat().st_mtime
    if _NLP_CACHE["pipeline"] is not None and _NLP_CACHE["mtime"] == mtime:
        return _NLP_CACHE["pipeline"], None
    try:
        pipeline = joblib.load(path)
        _NLP_CACHE["pipeline"] = pipeline
        _NLP_CACHE["mtime"] = mtime
        _NLP_CACHE["error"] = None
        return pipeline, None
    except Exception as exc:
        err = f"Failed to load NLP pipeline: {exc}"
        logger.warning(err)
        _NLP_CACHE["pipeline"] = None
        _NLP_CACHE["mtime"] = mtime
        _NLP_CACHE["error"] = err
        return None, err


def get_nlp_model_status() -> dict[str, Any]:
    pipeline, err = _load_pipeline()
    meta = MODEL_REGISTRY_META["complaint_nlp"]
    exists = NLP_MODEL_PATH.exists() and NLP_MODEL_PATH.is_file()
    return {
        "id": meta["id"],
        "name_en": meta["name_en"],
        "name_ar": meta["name_ar"],
        "status": "loaded" if pipeline is not None else "unavailable",
        "path": str(NLP_MODEL_PATH),
        "mtime": NLP_MODEL_PATH.stat().st_mtime if exists else None,
        "classes": list(getattr(pipeline, "classes_", meta["classes"])) if pipeline is not None else meta["classes"],
        "label_mapping": MODEL_LABEL_TO_CATEGORY,
        "architecture": meta["architecture"],
        "metrics": meta["metrics"],
        "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
        "limitation_en": meta["limitation_en"],
        "limitation_ar": meta["limitation_ar"],
        "error": err,
    }


def _fallback_classify(normalized_text: str) -> dict[str, Any]:
    scores: dict[str, float] = {}
    for cat, kws in _FALLBACK_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw in normalized_text)
        scores[cat] = float(hits)
    scores["other"] = 0.5 if sum(scores.values()) == 0 else 0.1
    total = sum(scores.values()) or 1.0
    probs = {k: round(v / total, 4) for k, v in scores.items()}
    ranked = sorted(probs.items(), key=lambda kv: kv[1], reverse=True)
    top_cat, top_prob = ranked[0]
    cat_to_raw = {v: k for k, v in MODEL_LABEL_TO_CATEGORY.items()}
    top_3 = [
        {
            "raw_label": cat_to_raw.get(cat, "Other"),
            "category": cat,
            "probability": prob,
        }
        for cat, prob in ranked[:3]
    ]
    return {
        "category": top_cat,
        "raw_label": cat_to_raw.get(top_cat, "Other"),
        "confidence": top_prob,
        "low_confidence": top_prob < LOW_CONFIDENCE_THRESHOLD,
        "top_3": top_3,
        "source": "unavailable",
        "model_available": False,
        "normalized_text": normalized_text,
    }


def classify_complaint(text: str) -> dict[str, Any]:
    normalized = normalize_arabic(text)
    pipeline, _ = _load_pipeline()
    if pipeline is None or not normalized:
        return _fallback_classify(normalized)

    try:
        probs_arr = pipeline.predict_proba([normalized])[0]
        classes = [str(c) for c in pipeline.classes_]
        paired = []
        for raw_label, prob in zip(classes, probs_arr):
            canonical = MODEL_LABEL_TO_CATEGORY.get(raw_label, "other")
            paired.append(
                {
                    "raw_label": raw_label,
                    "category": canonical,
                    "probability": round(float(prob), 4),
                }
            )
        paired.sort(key=lambda item: item["probability"], reverse=True)
        top = paired[0]
        return {
            "category": top["category"],
            "raw_label": top["raw_label"],
            "confidence": top["probability"],
            "low_confidence": top["probability"] < LOW_CONFIDENCE_THRESHOLD,
            "top_3": paired[:3],
            "source": "ml",
            "model_available": True,
            "normalized_text": normalized,
        }
    except Exception as exc:
        logger.exception("NLP inference failed: %s", exc)
        return _fallback_classify(normalized)
