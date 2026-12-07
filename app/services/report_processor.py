from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.database.db import count_nearby_reports, get_conn
from app.services.nlp_service import classify_complaint
from app.services.priority_service import estimate_priority
from app.services.text_utils import sanitize_text
from app.services.vision_service import run_vision_inference
from config.settings import DETECTION_CONFIDENCE_THRESHOLD, UPLOAD_DIR


def process_and_store_report(
    description: str,
    lat: float,
    lng: float,
    district: str,
    address: str,
    image_rel_path: str | None = None,
    conf_threshold: float = DETECTION_CONFIDENCE_THRESHOLD,
    db_path: Path | None = None,
) -> dict[str, Any]:
    clean_desc = sanitize_text(description, max_len=2000)
    clean_district = sanitize_text(district or "Downtown Cairo", max_len=120)
    clean_address = sanitize_text(address or f"{lat:.5f}, {lng:.5f}", max_len=300)

    nlp_res = classify_complaint(clean_desc)

    detections: list[dict[str, Any]] = []
    vision_statuses: dict[str, str] = {"waste": "skipped", "road": "skipped"}
    img_w: int | None = None
    img_h: int | None = None

    if image_rel_path:
        abs_img = UPLOAD_DIR / Path(image_rel_path).name
        if abs_img.exists():
            vis_res = run_vision_inference(abs_img, conf_threshold=conf_threshold)
            detections = vis_res["detections"]
            vision_statuses = vis_res["model_statuses"]
            img_w = vis_res["image_width"]
            img_h = vis_res["image_height"]

    with get_conn(db_path) as conn:
        nearby_cnt = count_nearby_reports(conn, lat=lat, lng=lng)
        prio_res = estimate_priority(
            category=nlp_res["category"],
            detections=detections,
            text=clean_desc,
            has_image=bool(image_rel_path),
            nearby_count=nearby_cnt,
        )
        now_iso = datetime.now(timezone.utc).isoformat()
        stored_img_url = f"/uploads/{Path(image_rel_path).name}" if image_rel_path else None

        cur = conn.execute(
            """
            INSERT INTO reports (
                description, normalized_text, category, nlp_raw_label, nlp_confidence,
                nlp_low_confidence, nlp_top3_json, nlp_source, priority, priority_source,
                priority_probabilities_json, contributing_factors_json, status, lat, lng,
                district, address, image_path, image_width, image_height, detections_json,
                vision_status_json, nearby_count, is_demo, created_at, updated_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL)
            """,
            (
                clean_desc,
                nlp_res["normalized_text"],
                nlp_res["category"],
                nlp_res["raw_label"],
                nlp_res["confidence"],
                1 if nlp_res["low_confidence"] else 0,
                json.dumps(nlp_res["top_3"]),
                nlp_res["source"],
                prio_res["priority"],
                prio_res["priority_source"],
                json.dumps(prio_res["probabilities"]),
                json.dumps(prio_res["contributing_factors"]),
                lat,
                lng,
                clean_district,
                clean_address,
                stored_img_url,
                img_w,
                img_h,
                json.dumps(detections),
                json.dumps(vision_statuses),
                nearby_cnt,
                now_iso,
                now_iso,
            ),
        )
        rid = cur.lastrowid
        conn.execute(
            """
            INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
            VALUES (?, 'created', 'open', 'Citizen report submitted and analyzed', 'تم استلام البلاغ وتحليله', ?)
            """,
            (rid, now_iso),
        )
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (rid,)).fetchone()
        events = conn.execute(
            "SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC", (rid,)
        ).fetchall()
        return serialize_report_row(row, events)


def serialize_report_row(row: Any, events: list[Any] | None = None) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "description": row["description"],
        "normalized_text": row["normalized_text"],
        "category": row["category"],
        "nlp_raw_label": row["nlp_raw_label"],
        "nlp_confidence": float(row["nlp_confidence"]),
        "nlp_low_confidence": bool(row["nlp_low_confidence"]),
        "nlp_top3": json.loads(row["nlp_top3_json"] or "[]"),
        "nlp_source": row["nlp_source"],
        "priority": row["priority"],
        "priority_source": row["priority_source"],
        "priority_probabilities": json.loads(row["priority_probabilities_json"] or "{}"),
        "contributing_factors": json.loads(row["contributing_factors_json"] or "[]"),
        "status": row["status"],
        "lat": float(row["lat"]),
        "lng": float(row["lng"]),
        "district": row["district"],
        "address": row["address"],
        "image_path": row["image_path"],
        "image_width": row["image_width"],
        "image_height": row["image_height"],
        "detections": json.loads(row["detections_json"] or "[]"),
        "vision_status": json.loads(row["vision_status_json"] or "{}"),
        "nearby_count": int(row["nearby_count"]),
        "is_demo": bool(row["is_demo"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "resolved_at": row["resolved_at"],
        "timeline": [
            {
                "id": int(ev["id"]),
                "event_type": ev["event_type"],
                "status": ev["status"],
                "note_en": ev["note_en"],
                "note_ar": ev["note_ar"],
                "created_at": ev["created_at"],
            }
            for ev in (events or [])
        ],
    }
