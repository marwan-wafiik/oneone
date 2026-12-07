from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from PIL import Image

from config.settings import (
    DETECTION_CONFIDENCE_THRESHOLD,
    MODEL_REGISTRY_META,
    ROAD_MODEL_FALLBACK_PATH,
    ROAD_MODEL_PATH,
    WASTE_MODEL_FALLBACK_PATH,
    WASTE_MODEL_PATH,
    resolve_existing_model_path,
)

logger = logging.getLogger("smartcity360.vision")

_YOLO_CACHE: dict[str, dict[str, Any]] = {
    "waste": {"mtime": None, "path": None, "model": None, "error": None},
    "road": {"mtime": None, "path": None, "model": None, "error": None},
}


def _load_yolo_model(key: str, primary: Path, fallback: Path) -> tuple[Any | None, Path | None, str | None]:
    resolved = resolve_existing_model_path(primary, fallback)
    if resolved is None:
        _YOLO_CACHE[key] = {"mtime": None, "path": None, "model": None, "error": f"Model file not found at {primary}"}
        return None, None, f"Model file not found at {primary}"

    mtime = resolved.stat().st_mtime
    cached = _YOLO_CACHE[key]
    if cached["model"] is not None and cached["mtime"] == mtime and cached["path"] == resolved:
        return cached["model"], resolved, None

    try:
        from ultralytics import YOLO  # optional dependency in requirements-cv.txt

        model = YOLO(str(resolved))
        _YOLO_CACHE[key] = {"mtime": mtime, "path": resolved, "model": model, "error": None}
        return model, resolved, None
    except ImportError:
        err = "ultralytics not installed; install requirements-cv.txt to enable YOLO inference"
        _YOLO_CACHE[key] = {"mtime": mtime, "path": resolved, "model": None, "error": err}
        return None, resolved, err
    except Exception as exc:
        err = f"Failed to load YOLO weights from {resolved}: {exc}"
        logger.warning(err)
        _YOLO_CACHE[key] = {"mtime": mtime, "path": resolved, "model": None, "error": err}
        return None, resolved, err


def get_vision_models_status() -> list[dict[str, Any]]:
    specs = [
        ("waste", "waste_detector", WASTE_MODEL_PATH, WASTE_MODEL_FALLBACK_PATH),
        ("road", "road_detector", ROAD_MODEL_PATH, ROAD_MODEL_FALLBACK_PATH),
    ]
    results: list[dict[str, Any]] = []
    for key, meta_key, primary, fallback in specs:
        model, resolved, err = _load_yolo_model(key, primary, fallback)
        meta = MODEL_REGISTRY_META[meta_key]
        classes = meta["classes"]
        if model is not None and hasattr(model, "names") and isinstance(model.names, dict):
            classes = [str(v) for v in model.names.values()]
        results.append(
            {
                "id": meta["id"],
                "name_en": meta["name_en"],
                "name_ar": meta["name_ar"],
                "status": "loaded" if model is not None else "unavailable",
                "path": str(resolved or primary),
                "mtime": resolved.stat().st_mtime if resolved else None,
                "classes": classes,
                "architecture": meta["architecture"],
                "metrics": meta["metrics"],
                "default_confidence_threshold": DETECTION_CONFIDENCE_THRESHOLD,
                "limitation_en": meta["limitation_en"],
                "limitation_ar": meta["limitation_ar"],
                "error": err,
            }
        )
    return results


def _prepare_image_for_inference(image_path: Path, max_dim: int = 1600) -> tuple[Image.Image, int, int]:
    with Image.open(image_path) as img:
        rgb = img.convert("RGB")
        orig_w, orig_h = rgb.size
        if max(orig_w, orig_h) > max_dim:
            rgb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        return rgb, orig_w, orig_h


def run_vision_inference(
    image_path: Path,
    conf_threshold: float = DETECTION_CONFIDENCE_THRESHOLD,
) -> dict[str, Any]:
    conf_threshold = max(0.05, min(0.95, float(conf_threshold)))
    rgb, orig_w, orig_h = _prepare_image_for_inference(image_path)
    inf_w, inf_h = rgb.size

    detections: list[dict[str, Any]] = []
    model_statuses: dict[str, str] = {}

    specs = [
        ("waste", WASTE_MODEL_PATH, WASTE_MODEL_FALLBACK_PATH),
        ("road", ROAD_MODEL_PATH, ROAD_MODEL_FALLBACK_PATH),
    ]

    for key, primary, fallback in specs:
        model, _, _ = _load_yolo_model(key, primary, fallback)
        if model is None:
            model_statuses[key] = "unavailable"
            continue

        model_statuses[key] = "loaded"
        try:
            preds = model.predict(source=rgb, conf=conf_threshold, verbose=False)
            if not preds:
                continue
            r0 = preds[0]
            names = getattr(r0, "names", None) or getattr(model, "names", {})
            boxes = getattr(r0, "boxes", None)
            if boxes is None:
                continue
            for idx in range(len(boxes)):
                xyxy = boxes.xyxy[idx].tolist()
                cls_id = int(boxes.cls[idx].item())
                conf = float(boxes.conf[idx].item())
                x1, y1, x2, y2 = xyxy
                nx1 = max(0.0, min(1.0, x1 / inf_w))
                ny1 = max(0.0, min(1.0, y1 / inf_h))
                nx2 = max(0.0, min(1.0, x2 / inf_w))
                ny2 = max(0.0, min(1.0, y2 / inf_h))
                area_ratio = max(0.0, (nx2 - nx1) * (ny2 - ny1))
                raw_label = str(names.get(cls_id, "Waste" if key == "waste" else "Road Damage"))
                detections.append(
                    {
                        "model_key": key,
                        "label": raw_label,
                        "confidence": round(conf, 4),
                        "bbox_pixel": [
                            round(nx1 * orig_w, 1),
                            round(ny1 * orig_h, 1),
                            round(nx2 * orig_w, 1),
                            round(ny2 * orig_h, 1),
                        ],
                        "bbox_norm": [round(nx1, 4), round(ny1, 4), round(nx2, 4), round(ny2, 4)],
                        "area_ratio": round(area_ratio, 4),
                    }
                )
        except Exception as exc:
            logger.exception("YOLO prediction failed for %s: %s", key, exc)
            model_statuses[key] = "error"

    detections.sort(key=lambda d: d["confidence"], reverse=True)
    return {
        "image_width": orig_w,
        "image_height": orig_h,
        "confidence_threshold": conf_threshold,
        "model_statuses": model_statuses,
        "detections": detections,
    }
