from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import joblib

from app.services.text_utils import extract_urgency_features
from config.settings import (
    CATEGORIES,
    MODEL_REGISTRY_META,
    PRIORITY_DISCLAIMER,
    PRIORITY_LEVELS,
    PRIORITY_MODEL_PATH,
)

logger = logging.getLogger("smartcity360.priority")

_PRIORITY_CACHE: dict[str, Any] = {"mtime": None, "bundle": None, "error": None}

CATEGORY_BASE_SEVERITY: dict[str, float] = {
    "water_drainage": 0.48,
    "road_damage": 0.45,
    "street_lighting": 0.36,
    "waste_accumulation": 0.34,
    "sidewalk_obstruction": 0.32,
    "other": 0.22,
}


def _load_priority_bundle() -> tuple[dict[str, Any] | None, str | None]:
    path: Path = PRIORITY_MODEL_PATH
    if not path.exists() or not path.is_file():
        return None, f"Model file not found at {path}"
    mtime = path.stat().st_mtime
    if _PRIORITY_CACHE["bundle"] is not None and _PRIORITY_CACHE["mtime"] == mtime:
        return _PRIORITY_CACHE["bundle"], None
    try:
        bundle = joblib.load(path)
        if not isinstance(bundle, dict) or "model" not in bundle or "feature_names" not in bundle:
            raise ValueError("priority_model.joblib must be a dict with 'model' and 'feature_names'")
        _PRIORITY_CACHE["bundle"] = bundle
        _PRIORITY_CACHE["mtime"] = mtime
        _PRIORITY_CACHE["error"] = None
        return bundle, None
    except Exception as exc:
        err = f"Failed to load priority model: {exc}"
        logger.warning(err)
        _PRIORITY_CACHE["bundle"] = None
        _PRIORITY_CACHE["mtime"] = mtime
        _PRIORITY_CACHE["error"] = err
        return None, err


def get_priority_model_status() -> dict[str, Any]:
    bundle, err = _load_priority_bundle()
    meta = MODEL_REGISTRY_META["priority_estimator"]
    exists = PRIORITY_MODEL_PATH.exists() and PRIORITY_MODEL_PATH.is_file()
    return {
        "id": meta["id"],
        "name_en": meta["name_en"],
        "name_ar": meta["name_ar"],
        "status": "loaded" if bundle is not None else "unavailable",
        "fallback_active": bundle is None,
        "path": str(PRIORITY_MODEL_PATH),
        "mtime": PRIORITY_MODEL_PATH.stat().st_mtime if exists else None,
        "classes": list(bundle.get("labels", PRIORITY_LEVELS)) if bundle else PRIORITY_LEVELS,
        "feature_names": list(bundle.get("feature_names", [])) if bundle else [],
        "architecture": meta["architecture"],
        "metrics": meta["metrics"],
        "disclaimer": PRIORITY_DISCLAIMER,
        "limitation_en": meta["limitation_en"],
        "limitation_ar": meta["limitation_ar"],
        "error": err,
    }


def build_priority_features(
    category: str,
    detections: list[dict[str, Any]],
    text: str,
    has_image: bool,
    nearby_count: int,
) -> dict[str, float]:
    """
    Build all candidate priority features from category, detections, text urgency,
    image presence, and nearby repeat reports.
    """
    confs = [float(d.get("confidence", 0.0)) for d in detections]
    areas = [float(d.get("area_ratio", 0.0)) for d in detections]
    urgency = extract_urgency_features(text)

    det_count = len(detections)
    max_conf = max(confs) if confs else 0.0
    mean_conf = (sum(confs) / det_count) if det_count > 0 else 0.0
    total_area = min(1.0, sum(areas))

    features: dict[str, float] = {
        "detection_count": float(det_count),
        "num_detections": float(det_count),
        "max_confidence": round(max_conf, 4),
        "max_det_confidence": round(max_conf, 4),
        "mean_confidence": round(mean_conf, 4),
        "mean_det_confidence": round(mean_conf, 4),
        "total_area_ratio": round(total_area, 4),
        "has_image": 1.0 if has_image else 0.0,
        "nearby_count": float(max(0, nearby_count)),
        "urgency_keyword_count": float(urgency["urgency_keyword_count"]),
        "urgency_ar_count": float(urgency["urgency_ar_count"]),
        "urgency_en_count": float(urgency["urgency_en_count"]),
        "text_length": float(urgency["text_length"]),
        "category_severity": CATEGORY_BASE_SEVERITY.get(category, 0.25),
    }

    for cat_key in CATEGORIES.keys():
        features[f"category_{cat_key}"] = 1.0 if category == cat_key else 0.0
        features[f"cat_{cat_key}"] = 1.0 if category == cat_key else 0.0

    return features


def align_feature_vector(feature_dict: dict[str, float], feature_names: list[str]) -> list[float]:
    """
    ALWAYS build the feature vector in the exact order given by bundle["feature_names"].
    Missing features default to 0.0.
    """
    return [float(feature_dict.get(name, 0.0)) for name in feature_names]


def _explain_contributing_factors(
    category: str,
    features: dict[str, float],
) -> list[dict[str, Any]]:
    """
    Honest rule-based factor breakdown explaining what drove the urgency estimate.
    """
    factors: list[dict[str, Any]] = []
    cat_meta = CATEGORIES.get(category, CATEGORIES["other"])
    factors.append(
        {
            "key": "category",
            "label_en": f"Category severity ({cat_meta['en']})",
            "label_ar": f"خطورة التصنيف ({cat_meta['ar']})",
            "impact": round(CATEGORY_BASE_SEVERITY.get(category, 0.25), 3),
        }
    )

    nearby = int(features.get("nearby_count", 0))
    if nearby > 0:
        factors.append(
            {
                "key": "nearby_count",
                "label_en": f"{nearby} repeated nearby reports (250m / 30d)",
                "label_ar": f"{nearby} بلاغات متكررة قريبة (٢٥٠م / ٣٠ يوم)",
                "impact": round(min(0.32, nearby * 0.06), 3),
            }
        )

    urg = int(features.get("urgency_keyword_count", 0))
    if urg > 0:
        factors.append(
            {
                "key": "urgency_keywords",
                "label_en": f"{urg} urgency / hazard keywords in complaint",
                "label_ar": f"{urg} كلمات دالة على الخطورة في الشكوى",
                "impact": round(min(0.28, urg * 0.11), 3),
            }
        )

    det_cnt = int(features.get("detection_count", 0))
    if det_cnt > 0:
        max_c = features.get("max_confidence", 0.0)
        factors.append(
            {
                "key": "vision_detections",
                "label_en": f"{det_cnt} visual detections (max conf {max_c:.2f})",
                "label_ar": f"{det_cnt} رصد بصري (أعلى ثقة {max_c:.2f})",
                "impact": round(min(0.24, det_cnt * 0.06 + max_c * 0.08), 3),
            }
        )

    if features.get("has_image", 0.0) > 0:
        factors.append(
            {
                "key": "has_image",
                "label_en": "Photographic evidence attached",
                "label_ar": "مرفق دليل مصور",
                "impact": 0.05,
            }
        )

    factors.sort(key=lambda f: f["impact"], reverse=True)
    return factors[:4]


def _rule_baseline_priority(category: str, features: dict[str, float]) -> tuple[str, dict[str, float]]:
    score = CATEGORY_BASE_SEVERITY.get(category, 0.25)
    score += min(0.25, features.get("nearby_count", 0.0) * 0.05)
    score += min(0.25, features.get("urgency_keyword_count", 0.0) * 0.10)
    score += min(0.18, features.get("detection_count", 0.0) * 0.05 + features.get("max_confidence", 0.0) * 0.06)
    score += 0.04 if features.get("has_image", 0.0) > 0 else 0.0
    score = max(0.05, min(0.99, score))

    if score >= 0.78:
        level = "Critical"
    elif score >= 0.58:
        level = "High"
    elif score >= 0.38:
        level = "Medium"
    else:
        level = "Low"

    centers = {"Low": 0.22, "Medium": 0.48, "High": 0.68, "Critical": 0.88}
    raw_weights = {lvl: max(0.03, 1.0 - abs(score - c) * 2.1) for lvl, c in centers.items()}
    total = sum(raw_weights.values())
    probs = {lvl: round(w / total, 4) for lvl, w in raw_weights.items()}
    return level, probs


def estimate_priority(
    category: str,
    detections: list[dict[str, Any]],
    text: str,
    has_image: bool,
    nearby_count: int,
) -> dict[str, Any]:
    features = build_priority_features(category, detections, text, has_image, nearby_count)
    factors = _explain_contributing_factors(category, features)
    bundle, _ = _load_priority_bundle()

    if bundle is not None:
        try:
            model = bundle["model"]
            feature_names = [str(f) for f in bundle["feature_names"]]
            vector = align_feature_vector(features, feature_names)
            probs_arr = model.predict_proba([vector])[0]
            classes = [str(c) for c in getattr(model, "classes_", bundle.get("labels", PRIORITY_LEVELS))]

            probs_map = {lvl: 0.0 for lvl in PRIORITY_LEVELS}
            for cls_name, p in zip(classes, probs_arr):
                norm_lvl = cls_name.strip().capitalize()
                if norm_lvl in probs_map:
                    probs_map[norm_lvl] = round(float(p), 4)

            best_level = max(probs_map.items(), key=lambda kv: kv[1])[0]
            return {
                "priority": best_level,
                "probabilities": probs_map,
                "priority_source": "ml",
                "contributing_factors": factors,
                "disclaimer": PRIORITY_DISCLAIMER,
            }
        except Exception as exc:
            logger.exception("Priority ML inference failed, falling back to rule_baseline: %s", exc)

    level, probs = _rule_baseline_priority(category, features)
    return {
        "priority": level,
        "probabilities": probs,
        "priority_source": "rule_baseline",
        "contributing_factors": factors,
        "disclaimer": PRIORITY_DISCLAIMER,
    }
