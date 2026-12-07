from __future__ import annotations

import csv
import io
import json
import logging
import os
import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

from app.backend.schemas import BulkStatusUpdateIn, NlpPlaygroundIn, StatusUpdateIn
from app.database.db import get_conn, init_and_migrate_db
from app.services.nlp_service import classify_complaint, get_nlp_model_status
from app.services.priority_service import estimate_priority, get_priority_model_status
from app.services.report_processor import process_and_store_report, serialize_report_row
from app.services.text_utils import sanitize_text
from app.services.vision_service import get_vision_models_status, run_vision_inference
from config.settings import (
    CATEGORIES,
    DEMO_MODE,
    DETECTION_CONFIDENCE_THRESHOLD,
    MAX_UPLOAD_MB,
    PRIORITY_DISCLAIMER,
    PRIORITY_LEVELS,
    PRIORITY_META,
    REPORT_STATUSES,
    UPLOAD_DIR,
)

logging.basicConfig(
    level=logging.INFO,
    format='{"ts":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}',
)
logger = logging.getLogger("smartcity360.api")

ALLOWED_IMAGE_MIME = {"image/jpeg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

# Sliding-window rate limiter for report submission (max 20 requests / 60s per client IP)
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
RATE_LIMIT_MAX = 20
RATE_LIMIT_WINDOW_S = 60.0


def bilingual_error(status_code: int, en: str, ar: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"en": en, "ar": ar})


def _enforce_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _RATE_BUCKETS[ip]
    while bucket and (now - bucket[0]) > RATE_LIMIT_WINDOW_S:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX:
        raise bilingual_error(
            429,
            "Too many submissions in a short window. Please wait a minute and try again.",
            "تم إرسال عدد كبير من البلاغات في وقت قصير. يرجى الانتظار دقيقة ثم المحاولة مجدداً.",
        )
    bucket.append(now)


async def _validate_and_save_upload(upload: UploadFile) -> tuple[str, Path]:
    content_type = (upload.content_type or "").lower()
    if content_type and content_type not in ALLOWED_IMAGE_MIME:
        raise bilingual_error(
            400,
            "Unsupported image format. Please upload JPG, PNG, or WebP.",
            "صيغة الصورة غير مدعومة. يرجى رفع صورة بصيغة JPG أو PNG أو WebP.",
        )

    raw = await upload.read()
    if len(raw) == 0:
        raise bilingual_error(400, "Uploaded image file is empty.", "ملف الصورة المرفق فارغ.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise bilingual_error(
            413,
            f"Image exceeds maximum allowed size of {MAX_UPLOAD_MB} MB.",
            f"حجم الصورة يتجاوز الحد الأقصى المسموح به ({MAX_UPLOAD_MB} ميجابايت).",
        )

    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw)) as img2:
            fmt = (img2.format or "JPEG").lower()
    except (UnidentifiedImageError, Exception):
        raise bilingual_error(
            400,
            "Uploaded file could not be decoded as a valid image.",
            "تعذر قراءة الملف المرفق كصورة صالحة.",
        )

    ext = "jpg" if fmt in {"jpeg", "jpg"} else ("png" if fmt == "png" else "webp")
    safe_name = f"report_{uuid.uuid4().hex[:16]}.{ext}"
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    target = (UPLOAD_DIR / safe_name).resolve()
    if not str(target).startswith(str(UPLOAD_DIR.resolve()) + os.sep):
        raise bilingual_error(400, "Invalid upload path.", "مسار الملف غير صالح.")
    target.write_bytes(raw)
    return safe_name, target


@asynccontextmanager
async def lifespan(_app: FastAPI):
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    init_and_migrate_db()
    yield


app = FastAPI(title="SmartCity360 API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


def _build_filter_clause(
    q: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    district: str | None = None,
    source: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> tuple[str, list[Any]]:
    clauses: list[str] = ["1=1"]
    params: list[Any] = []

    if q:
        like = f"%{q.strip()}%"
        clauses.append("(description LIKE ? OR district LIKE ? OR address LIKE ? OR category LIKE ?)")
        params.extend([like, like, like, like])
    if category and category != "all":
        clauses.append("category = ?")
        params.append(category)
    if priority and priority != "all":
        clauses.append("priority = ?")
        params.append(priority)
    if status and status != "all":
        clauses.append("status = ?")
        params.append(status)
    if district and district != "all":
        clauses.append("district = ?")
        params.append(district)
    if source == "demo":
        clauses.append("is_demo = 1")
    elif source == "real":
        clauses.append("is_demo = 0")
    if date_from:
        clauses.append("created_at >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("created_at <= ?")
        params.append(date_to)

    return " AND ".join(clauses), params


@app.get("/api/health")
def health() -> dict[str, Any]:
    with get_conn() as conn:
        total = conn.execute("SELECT COUNT(*) AS c FROM reports").fetchone()["c"]
        demo_cnt = conn.execute("SELECT COUNT(*) AS c FROM reports WHERE is_demo = 1").fetchone()["c"]
    return {
        "status": "ok",
        "demo_mode": DEMO_MODE,
        "total_reports": int(total),
        "demo_reports": int(demo_cnt),
        "categories": CATEGORIES,
        "priority_levels": PRIORITY_LEVELS,
        "priority_meta": PRIORITY_META,
        "priority_disclaimer": PRIORITY_DISCLAIMER,
        "statuses": REPORT_STATUSES,
    }


@app.get("/api/health/models")
async def health_models() -> dict[str, Any]:
    nlp = await run_in_threadpool(get_nlp_model_status)
    priority = await run_in_threadpool(get_priority_model_status)
    vision = await run_in_threadpool(get_vision_models_status)
    models = [nlp, priority, *vision]
    return {
        "models": models,
        "loaded_count": sum(1 for m in models if m["status"] == "loaded"),
        "total_count": len(models),
    }


@app.get("/api/reports")
def list_reports(
    q: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    district: str | None = None,
    source: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    sort_by: str = Query("created_at", pattern="^(created_at|priority|status|nlp_confidence|nearby_count|id)$"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
) -> dict[str, Any]:
    where_sql, params = _build_filter_clause(q, category, priority, status, district, source, date_from, date_to)
    order_col = sort_by
    if sort_by == "priority":
        order_col = "CASE priority WHEN 'Critical' THEN 4 WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 ELSE 1 END"
    dir_sql = "ASC" if sort_dir.lower() == "asc" else "DESC"

    with get_conn() as conn:
        total = int(conn.execute(f"SELECT COUNT(*) AS c FROM reports WHERE {where_sql}", params).fetchone()["c"])
        offset = (page - 1) * page_size
        rows = conn.execute(
            f"SELECT * FROM reports WHERE {where_sql} ORDER BY {order_col} {dir_sql}, id DESC LIMIT ? OFFSET ?",
            [*params, page_size, offset],
        ).fetchall()
    return {
        "items": [serialize_report_row(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@app.get("/api/reports/map")
def list_map_reports(
    q: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    district: str | None = None,
    source: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    limit: int = Query(5000, ge=1, le=10000),
) -> dict[str, Any]:
    where_sql, params = _build_filter_clause(q, category, priority, status, district, source, date_from, date_to)
    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT id, description, category, priority, priority_source, status, lat, lng,
                   district, address, image_path, detections_json, nlp_confidence,
                   nlp_low_confidence, nearby_count, is_demo, created_at
            FROM reports
            WHERE {where_sql}
            ORDER BY created_at DESC
            LIMIT ?
            """,
            [*params, limit],
        ).fetchall()
    items = [
        {
            "id": int(r["id"]),
            "description": r["description"],
            "category": r["category"],
            "priority": r["priority"],
            "priority_source": r["priority_source"],
            "status": r["status"],
            "lat": float(r["lat"]),
            "lng": float(r["lng"]),
            "district": r["district"],
            "address": r["address"],
            "image_path": r["image_path"],
            "detection_count": len(json.loads(r["detections_json"] or "[]")),
            "nlp_confidence": float(r["nlp_confidence"]),
            "nlp_low_confidence": bool(r["nlp_low_confidence"]),
            "nearby_count": int(r["nearby_count"]),
            "is_demo": bool(r["is_demo"]),
            "created_at": r["created_at"],
        }
        for r in rows
    ]
    return {"items": items, "total": len(items)}


@app.get("/api/reports/stats")
def reports_stats(
    q: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    district: str | None = None,
    source: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict[str, Any]:
    where_sql, params = _build_filter_clause(q, category, priority, status, district, source, date_from, date_to)
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT id, category, priority, status, district, lat, lng, is_demo, created_at, resolved_at FROM reports WHERE {where_sql}",
            params,
        ).fetchall()

    total = len(rows)
    by_status = {s: 0 for s in REPORT_STATUSES}
    by_priority = {p: 0 for p in PRIORITY_LEVELS}
    by_category = {c: 0 for c in CATEGORIES.keys()}
    by_district: dict[str, int] = defaultdict(int)
    by_day: dict[str, int] = defaultdict(int)
    resolve_hours: list[float] = []
    grid_buckets: dict[tuple[float, float], list[Any]] = defaultdict(list)
    demo_count = 0

    for r in rows:
        if r["is_demo"]:
            demo_count += 1
        st = r["status"] if r["status"] in by_status else "open"
        by_status[st] += 1
        pr = r["priority"] if r["priority"] in by_priority else "Medium"
        by_priority[pr] += 1
        cat = r["category"] if r["category"] in by_category else "other"
        by_category[cat] += 1
        by_district[r["district"] or "Unknown"] += 1
        day_key = str(r["created_at"])[:10]
        by_day[day_key] += 1

        if r["resolved_at"] and r["created_at"]:
            try:
                c_dt = datetime.fromisoformat(str(r["created_at"]).replace("Z", "+00:00"))
                r_dt = datetime.fromisoformat(str(r["resolved_at"]).replace("Z", "+00:00"))
                diff_h = max(0.5, (r_dt - c_dt).total_seconds() / 3600.0)
                resolve_hours.append(diff_h)
            except Exception:
                pass

        glat = round(float(r["lat"]) / 0.008) * 0.008
        glng = round(float(r["lng"]) / 0.008) * 0.008
        grid_buckets[(glat, glng)].append(r)

    avg_resolve_hours = round(sum(resolve_hours) / len(resolve_hours), 1) if resolve_hours else 0.0
    sorted_days = sorted(by_day.items())[-14:]
    timeline = [{"date": d, "count": c} for d, c in sorted_days]
    top_districts = [
        {"district": d, "count": c}
        for d, c in sorted(by_district.items(), key=lambda kv: kv[1], reverse=True)[:8]
    ]

    hotspots = []
    for (glat, glng), bucket in sorted(grid_buckets.items(), key=lambda kv: len(kv[1]), reverse=True):
        if len(bucket) < 3:
            continue
        crit_cnt = sum(1 for item in bucket if item["priority"] == "Critical")
        high_cnt = sum(1 for item in bucket if item["priority"] == "High")
        avg_lat = sum(float(item["lat"]) for item in bucket) / len(bucket)
        avg_lng = sum(float(item["lng"]) for item in bucket) / len(bucket)
        hotspots.append(
            {
                "lat": round(avg_lat, 5),
                "lng": round(avg_lng, 5),
                "count": len(bucket),
                "critical_count": crit_cnt,
                "high_count": high_cnt,
                "district": bucket[0]["district"],
            }
        )
        if len(hotspots) >= 10:
            break

    return {
        "total": total,
        "demo_count": demo_count,
        "real_count": total - demo_count,
        "open": by_status["open"],
        "in_progress": by_status["in_progress"],
        "resolved": by_status["resolved"],
        "dismissed": by_status["dismissed"],
        "critical": by_priority["Critical"],
        "avg_resolve_hours": avg_resolve_hours,
        "by_status": by_status,
        "by_priority": by_priority,
        "by_category": by_category,
        "top_districts": top_districts,
        "timeline": timeline,
        "hotspots": hotspots,
    }


@app.get("/api/reports/export")
def export_reports_csv(
    q: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    district: str | None = None,
    source: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> StreamingResponse:
    where_sql, params = _build_filter_clause(q, category, priority, status, district, source, date_from, date_to)
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM reports WHERE {where_sql} ORDER BY created_at DESC LIMIT 5000", params
        ).fetchall()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "created_at",
            "district",
            "address",
            "category",
            "priority",
            "priority_source",
            "status",
            "nlp_confidence",
            "nearby_count",
            "is_demo",
            "lat",
            "lng",
            "description",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r["id"],
                r["created_at"],
                r["district"],
                r["address"],
                r["category"],
                r["priority"],
                r["priority_source"],
                r["status"],
                r["nlp_confidence"],
                r["nearby_count"],
                r["is_demo"],
                r["lat"],
                r["lng"],
                r["description"],
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="smartcity360_reports.csv"'},
    )


@app.get("/api/reports/{report_id}")
def get_report(report_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise bilingual_error(404, "Report not found.", "البلاغ غير موجود.")
        events = conn.execute(
            "SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC", (report_id,)
        ).fetchall()
    return serialize_report_row(row, events)


@app.post("/api/reports", status_code=201)
async def create_report(
    request: Request,
    description: str = Form(...),
    lat: float = Form(...),
    lng: float = Form(...),
    district: str = Form("Downtown Cairo"),
    address: str = Form(""),
    confidence_threshold: float = Form(DETECTION_CONFIDENCE_THRESHOLD),
    image: UploadFile | None = File(None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)

    if not description or len(description.strip()) < 4:
        raise bilingual_error(
            400,
            "Please provide a complaint description (at least 4 characters).",
            "يرجى كتابة وصف واضح للبلاغ (٤ أحرف على الأقل).",
        )
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise bilingual_error(400, "Invalid geographic coordinates.", "إحداثيات الموقع الجغرافي غير صالحة.")

    saved_name: str | None = None
    if image is not None and image.filename:
        saved_name, _ = await _validate_and_save_upload(image)

    return await run_in_threadpool(
        process_and_store_report,
        description=description,
        lat=lat,
        lng=lng,
        district=district,
        address=address,
        image_rel_path=saved_name,
        conf_threshold=confidence_threshold,
    )


@app.post("/api/reports/{report_id}/reanalyze")
async def reanalyze_report_vision(
    report_id: int,
    confidence_threshold: float = Query(DETECTION_CONFIDENCE_THRESHOLD, ge=0.05, le=0.95),
) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise bilingual_error(404, "Report not found.", "البلاغ غير موجود.")
        image_path = row["image_path"]
        if not image_path:
            raise bilingual_error(400, "This report has no attached image.", "لا توجد صورة مرفقة بهذا البلاغ.")

        abs_img = UPLOAD_DIR / Path(str(image_path)).name
        if not abs_img.exists():
            # Allow sample asset path under src/assets/images if demo
            alt = Path(__file__).resolve().parent.parent.parent / str(image_path).lstrip("/")
            if alt.exists():
                abs_img = alt
            else:
                raise bilingual_error(404, "Image file not found on disk.", "ملف الصورة غير موجود على الخادم.")

        vis_res = await run_in_threadpool(run_vision_inference, abs_img, confidence_threshold)
        prio_res = await run_in_threadpool(
            estimate_priority,
            category=row["category"],
            detections=vis_res["detections"],
            text=row["description"],
            has_image=True,
            nearby_count=int(row["nearby_count"]),
        )
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            UPDATE reports
            SET detections_json = ?, vision_status_json = ?, priority = ?, priority_source = ?,
                priority_probabilities_json = ?, contributing_factors_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                json.dumps(vis_res["detections"]),
                json.dumps(vis_res["model_statuses"]),
                prio_res["priority"],
                prio_res["priority_source"],
                json.dumps(prio_res["probabilities"]),
                json.dumps(prio_res["contributing_factors"]),
                now_iso,
                report_id,
            ),
        )
        updated = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        events = conn.execute(
            "SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC", (report_id,)
        ).fetchall()
    return serialize_report_row(updated, events)


@app.patch("/api/reports/{report_id}/status")
def update_report_status(report_id: int, body: StatusUpdateIn) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise bilingual_error(404, "Report not found.", "البلاغ غير موجود.")
        now_iso = datetime.now(timezone.utc).isoformat()
        resolved_at = now_iso if body.status == "resolved" else None
        conn.execute(
            "UPDATE reports SET status = ?, updated_at = ?, resolved_at = COALESCE(?, resolved_at) WHERE id = ?",
            (body.status, now_iso, resolved_at, report_id),
        )
        if body.status != "resolved":
            conn.execute("UPDATE reports SET resolved_at = NULL WHERE id = ?", (report_id,))
        note_en = sanitize_text(body.note_en or f"Status changed to {body.status}")
        note_ar = sanitize_text(body.note_ar or f"تم تغيير الحالة إلى {body.status}")
        conn.execute(
            """
            INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
            VALUES (?, 'status_changed', ?, ?, ?, ?)
            """,
            (report_id, body.status, note_en, note_ar, now_iso),
        )
        updated = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        events = conn.execute(
            "SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC", (report_id,)
        ).fetchall()
    return serialize_report_row(updated, events)


@app.post("/api/reports/bulk-status")
def bulk_update_status(body: BulkStatusUpdateIn) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    resolved_at = now_iso if body.status == "resolved" else None
    with get_conn() as conn:
        placeholders = ",".join("?" for _ in body.ids)
        conn.execute(
            f"UPDATE reports SET status = ?, updated_at = ?, resolved_at = ? WHERE id IN ({placeholders})",
            [body.status, now_iso, resolved_at, *body.ids],
        )
        for rid in body.ids:
            conn.execute(
                """
                INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
                VALUES (?, 'status_changed', ?, ?, ?, ?)
                """,
                (rid, body.status, f"Bulk update to {body.status}", f"تحديث جماعي إلى {body.status}", now_iso),
            )
    return {"updated": len(body.ids), "status": body.status}


@app.delete("/api/reports/{report_id}")
def delete_report(report_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT id, image_path FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise bilingual_error(404, "Report not found.", "البلاغ غير موجود.")
        conn.execute("DELETE FROM reports WHERE id = ?", (report_id,))
    return {"deleted": True, "id": report_id}


@app.post("/api/playground/nlp")
async def playground_nlp(body: NlpPlaygroundIn) -> dict[str, Any]:
    clean = sanitize_text(body.text)
    nlp_res = await run_in_threadpool(classify_complaint, clean)
    prio_res = await run_in_threadpool(
        estimate_priority,
        category=nlp_res["category"],
        detections=[],
        text=clean,
        has_image=False,
        nearby_count=0,
    )
    return {"nlp": nlp_res, "priority": prio_res}


@app.post("/api/playground/vision")
async def playground_vision(
    confidence_threshold: float = Form(DETECTION_CONFIDENCE_THRESHOLD),
    image: UploadFile = File(...),
) -> dict[str, Any]:
    saved_name, target = await _validate_and_save_upload(image)
    try:
        vis_res = await run_in_threadpool(run_vision_inference, target, confidence_threshold)
        return {**vis_res, "image_url": f"/uploads/{saved_name}"}
    finally:
        pass
