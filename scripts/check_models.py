from __future__ import annotations

import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.services.nlp_service import classify_complaint, get_nlp_model_status
from app.services.priority_service import estimate_priority, get_priority_model_status
from app.services.vision_service import get_vision_models_status, run_vision_inference


def main() -> int:
    print("SmartCity360 Model Health & Smoke Check")
    print("=" * 48)

    nlp_status = get_nlp_model_status()
    if nlp_status["status"] == "loaded":
        res = classify_complaint("تراكم القمامة أمام المدرسة في شارع عباس العقاد")
        print(f"[PASS] complaint_nlp -> loaded, smoke category={res['category']} ({res['confidence']:.2f})")
    else:
        print(f"[UNAVAILABLE] complaint_nlp -> {nlp_status['error']}")

    prio_status = get_priority_model_status()
    if prio_status["status"] == "loaded":
        res = estimate_priority("road_damage", [], "حفرة خطيرة جداً", False, 2)
        print(f"[PASS] priority_estimator -> loaded, smoke priority={res['priority']} ({res['priority_source']})")
    else:
        res = estimate_priority("road_damage", [], "حفرة خطيرة جداً", False, 2)
        print(f"[FALLBACK] priority_estimator -> {prio_status['error']} (rule_baseline={res['priority']})")

    vis_statuses = get_vision_models_status()
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=True) as tmp:
        Image.new("RGB", (320, 240), color=(140, 140, 140)).save(tmp.name)
        vis_smoke = run_vision_inference(Path(tmp.name), conf_threshold=0.25)
        for v in vis_statuses:
            if v["status"] == "loaded":
                print(f"[PASS] {v['id']} -> loaded (classes={v['classes']})")
            else:
                print(f"[UNAVAILABLE] {v['id']} -> {v['error']}")
        print(f"Smoke vision run completed (detections={len(vis_smoke['detections'])})")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
