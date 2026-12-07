from __future__ import annotations

import json
import math
import random
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from config.settings import DATABASE_PATH, DEMO_MODE, NEARBY_RADIUS_KM, NEARBY_WINDOW_DAYS, PRIORITY_LEVELS

SCHEMA_VERSION = 2

CANONICAL_PRIORITY_MAP = {
    "low": "Low",
    "medium": "Medium",
    "high": "High",
    "critical": "Critical",
}


@contextmanager
def get_conn(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    target = db_path or DATABASE_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_and_migrate_db(db_path: Path | None = None, seed_demo: bool | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                description TEXT NOT NULL,
                normalized_text TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL,
                nlp_raw_label TEXT NOT NULL DEFAULT 'Other',
                nlp_confidence REAL NOT NULL DEFAULT 0.0,
                nlp_low_confidence INTEGER NOT NULL DEFAULT 0,
                nlp_top3_json TEXT NOT NULL DEFAULT '[]',
                nlp_source TEXT NOT NULL DEFAULT 'unavailable',
                priority TEXT NOT NULL DEFAULT 'Medium',
                priority_source TEXT NOT NULL DEFAULT 'rule_baseline',
                priority_probabilities_json TEXT NOT NULL DEFAULT '{}',
                contributing_factors_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'open',
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                district TEXT NOT NULL DEFAULT 'Downtown Cairo',
                address TEXT NOT NULL DEFAULT '',
                image_path TEXT,
                image_width INTEGER,
                image_height INTEGER,
                detections_json TEXT NOT NULL DEFAULT '[]',
                vision_status_json TEXT NOT NULL DEFAULT '{}',
                nearby_count INTEGER NOT NULL DEFAULT 0,
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                resolved_at TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS report_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                report_id INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                status TEXT NOT NULL,
                note_en TEXT NOT NULL DEFAULT '',
                note_ar TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports(created_at DESC);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reports_priority ON reports(priority);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_reports_district ON reports(district);")

        # Ensure legacy 3-level rows (e.g. 'high', 'medium', 'low') or older schemas migrate cleanly
        existing_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(reports)").fetchall()
        }
        migrations: list[tuple[str, str]] = [
            ("priority_source", "ALTER TABLE reports ADD COLUMN priority_source TEXT NOT NULL DEFAULT 'rule_baseline'"),
            ("priority_probabilities_json", "ALTER TABLE reports ADD COLUMN priority_probabilities_json TEXT NOT NULL DEFAULT '{}'"),
            ("contributing_factors_json", "ALTER TABLE reports ADD COLUMN contributing_factors_json TEXT NOT NULL DEFAULT '[]'"),
            ("nlp_top3_json", "ALTER TABLE reports ADD COLUMN nlp_top3_json TEXT NOT NULL DEFAULT '[]'"),
            ("nlp_source", "ALTER TABLE reports ADD COLUMN nlp_source TEXT NOT NULL DEFAULT 'unavailable'"),
            ("nlp_low_confidence", "ALTER TABLE reports ADD COLUMN nlp_low_confidence INTEGER NOT NULL DEFAULT 0"),
            ("vision_status_json", "ALTER TABLE reports ADD COLUMN vision_status_json TEXT NOT NULL DEFAULT '{}'"),
            ("is_demo", "ALTER TABLE reports ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0"),
            ("resolved_at", "ALTER TABLE reports ADD COLUMN resolved_at TEXT"),
        ]
        for col_name, ddl in migrations:
            if col_name not in existing_cols:
                conn.execute(ddl)

        # Normalize priority casing / 3-level legacy values -> 4-level canonical values
        rows = conn.execute("SELECT id, priority, priority_probabilities_json FROM reports").fetchall()
        for r in rows:
            raw_p = str(r["priority"] or "Medium").strip()
            canonical = CANONICAL_PRIORITY_MAP.get(raw_p.lower(), "Medium")
            if canonical not in PRIORITY_LEVELS:
                canonical = "Medium"
            if canonical != raw_p:
                conn.execute("UPDATE reports SET priority = ? WHERE id = ?", (canonical, r["id"]))

        applied = conn.execute("SELECT version FROM schema_migrations WHERE version = ?", (SCHEMA_VERSION,)).fetchone()
        if not applied:
            conn.execute(
                "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
                (SCHEMA_VERSION, datetime.now(timezone.utc).isoformat()),
            )

        should_seed = DEMO_MODE if seed_demo is None else seed_demo
        if should_seed:
            count = conn.execute("SELECT COUNT(*) AS c FROM reports").fetchone()["c"]
            if count == 0:
                seed_demo_reports(conn)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def count_nearby_reports(
    conn: sqlite3.Connection,
    lat: float,
    lng: float,
    radius_km: float = NEARBY_RADIUS_KM,
    window_days: int = NEARBY_WINDOW_DAYS,
    exclude_id: int | None = None,
) -> int:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=window_days)).isoformat()
    # Bounding box prefilter for speed
    lat_delta = radius_km / 111.0
    lng_delta = radius_km / max(20.0, 111.0 * math.cos(math.radians(lat)))
    rows = conn.execute(
        """
        SELECT id, lat, lng FROM reports
        WHERE created_at >= ?
          AND lat BETWEEN ? AND ?
          AND lng BETWEEN ? AND ?
        """,
        (cutoff, lat - lat_delta, lat + lat_delta, lng - lng_delta, lng + lng_delta),
    ).fetchall()
    total = 0
    for row in rows:
        if exclude_id is not None and row["id"] == exclude_id:
            continue
        if haversine_km(lat, lng, float(row["lat"]), float(row["lng"])) <= radius_km:
            total += 1
    return total


DEMO_DISTRICTS: list[dict[str, Any]] = [
    {"en": "Nasr City", "ar": "مدينة نصر", "lat": 30.0561, "lng": 31.3301},
    {"en": "Maadi", "ar": "المعادي", "lat": 29.9602, "lng": 31.2569},
    {"en": "Heliopolis", "ar": "مصر الجديدة", "lat": 30.0911, "lng": 31.3292},
    {"en": "Zamalek", "ar": "الزمالك", "lat": 30.0609, "lng": 31.2197},
    {"en": "Dokki", "ar": "الدقي", "lat": 30.0385, "lng": 31.2127},
    {"en": "Mohandessin", "ar": "المهندسين", "lat": 30.0518, "lng": 31.2015},
    {"en": "Downtown Cairo", "ar": "وسط البلد", "lat": 30.0444, "lng": 31.2357},
    {"en": "Shubra", "ar": "شبرا", "lat": 30.0752, "lng": 31.2441},
    {"en": "New Cairo", "ar": "القاهرة الجديدة", "lat": 30.0131, "lng": 31.4913},
    {"en": "Haram", "ar": "الهرم", "lat": 29.9912, "lng": 31.1610},
    {"en": "Sayeda Zeinab", "ar": "السيدة زينب", "lat": 30.0315, "lng": 31.2412},
    {"en": "Helwan", "ar": "حلوان", "lat": 29.8403, "lng": 31.3342},
]

DEMO_TEMPLATES: list[dict[str, Any]] = [
    {
        "category": "road_damage",
        "raw": "Road Damage",
        "texts": [
            "حفرة عميقة جداً في منتصف الشارع الرئيسي تسبب حوادث للسيارات ليلاً",
            "هبوط أرضي وتكسير في الأسفلت أمام مدخل الحي مما يعطل حركة السير",
            "شارع مكسر ومليان حفر خطيرة قدام مدرسة ابتدائية",
            "Deep asphalt pothole near the intersection causing sudden braking",
        ],
    },
    {
        "category": "waste_accumulation",
        "raw": "Waste Accumulation",
        "texts": [
            "تراكم كميات كبيرة من القمامة والمخلفات على الرصيف منذ خمسة أيام",
            "أكوام زبالة وروائح كريهة بجانب المستشفى والحاوية ممتلئة تماماً",
            "مخلفات بناء وقمامة تسد مدخل الشارع الجانبي",
            "Overflowing municipal waste pile blocking pedestrian walkway",
        ],
    },
    {
        "category": "street_lighting",
        "raw": "Street Lighting",
        "texts": [
            "أعمدة الإنارة مطفأة بالكامل في الشارع منذ أسبوع والمنطقة مظلمة ليلاً",
            "عمود نور مكسور وأسلاك كهرباء مكشوفة تشكل خطراً على الأطفال",
            "كشافات الإضاءة لا تعمل في الميدان وتحتاج صيانة عاجلة",
            "Four consecutive street lights out along the main avenue",
        ],
    },
    {
        "category": "water_drainage",
        "raw": "Water Problems",
        "texts": [
            "انفجار ماسورة مياه رئيسية وغرق الشارع بالكامل بالمياه",
            "طفح مياه الصرف الصحي والمجاري أمام العمارات السكنية",
            "بالوعة صرف مسدودة وتجمعات مياه تعوق مرور المشاة والسيارات",
            "Water main leak flooding the residential service lane",
        ],
    },
    {
        "category": "sidewalk_obstruction",
        "raw": "Traffic Issues",
        "texts": [
            "إشغال الرصيف بالكامل وتكدس مروري خانق أمام الموقف",
            "وقوف سيارات مخالف يغلق الحارة المرورية ويعطل الإسعاف",
            "توقف إشارة المرور يسبب زحاماً شديداً في التقاطع",
            "Sidewalk obstruction and double-parked vehicles blocking lane",
        ],
    },
    {
        "category": "other",
        "raw": "Other",
        "texts": [
            "لوحة إعلانية آيلة للسقوط فوق رصيف المشاة وتحتاج إزالة فورية",
            "شجرة كبيرة مائلة بعد الرياح وتهدد المارة",
            "Damaged pedestrian guardrail near the metro bridge",
        ],
    },
]


def seed_demo_reports(conn: sqlite3.Connection, count: int = 240) -> None:
    rng = random.Random(3602026)
    now = datetime.now(timezone.utc)
    # Hotspots to create realistic clusters
    hotspots = [
        (30.0561, 31.3301, "Nasr City"),
        (30.0444, 31.2357, "Downtown Cairo"),
        (29.9602, 31.2569, "Maadi"),
        (30.0385, 31.2127, "Dokki"),
    ]

    for i in range(count):
        if i % 3 == 0:
            h_lat, h_lng, d_name = hotspots[i % len(hotspots)]
            lat = h_lat + rng.uniform(-0.004, 0.004)
            lng = h_lng + rng.uniform(-0.004, 0.004)
            district = d_name
        else:
            d = DEMO_DISTRICTS[i % len(DEMO_DISTRICTS)]
            lat = d["lat"] + rng.uniform(-0.018, 0.018)
            lng = d["lng"] + rng.uniform(-0.018, 0.018)
            district = d["en"]

        tmpl = DEMO_TEMPLATES[rng.randrange(len(DEMO_TEMPLATES))]
        cat = tmpl["category"]
        desc = tmpl["texts"][rng.randrange(len(tmpl["texts"]))]
        age_hours = rng.randint(2, 42 * 24)
        created_dt = now - timedelta(hours=age_hours)

        status_roll = rng.random()
        if status_roll < 0.36:
            status = "open"
            resolved_dt = None
            updated_dt = created_dt
        elif status_roll < 0.62:
            status = "in_progress"
            resolved_dt = None
            updated_dt = created_dt + timedelta(hours=rng.randint(2, 36))
        elif status_roll < 0.92:
            status = "resolved"
            resolve_hrs = rng.randint(4, 96)
            resolved_dt = min(now, created_dt + timedelta(hours=resolve_hrs))
            updated_dt = resolved_dt
        else:
            status = "dismissed"
            resolved_dt = None
            updated_dt = created_dt + timedelta(hours=rng.randint(2, 48))

        p_roll = rng.random()
        if p_roll < 0.14:
            priority = "Critical"
            probs = {"Low": 0.03, "Medium": 0.08, "High": 0.24, "Critical": 0.65}
        elif p_roll < 0.40:
            priority = "High"
            probs = {"Low": 0.06, "Medium": 0.18, "High": 0.56, "Critical": 0.20}
        elif p_roll < 0.76:
            priority = "Medium"
            probs = {"Low": 0.18, "Medium": 0.57, "High": 0.20, "Critical": 0.05}
        else:
            priority = "Low"
            probs = {"Low": 0.68, "Medium": 0.23, "High": 0.07, "Critical": 0.02}

        nlp_conf = round(rng.uniform(0.54, 0.94), 4)
        top3 = [
            {"raw_label": tmpl["raw"], "category": cat, "probability": nlp_conf},
            {"raw_label": "Other", "category": "other", "probability": round((1.0 - nlp_conf) * 0.6, 4)},
            {"raw_label": "Traffic Issues", "category": "sidewalk_obstruction", "probability": round((1.0 - nlp_conf) * 0.4, 4)},
        ]
        nearby_cnt = rng.randint(0, 7) if i % 3 == 0 else rng.randint(0, 2)
        factors = [
            {
                "key": "category",
                "label_en": f"Category baseline ({cat})",
                "label_ar": f"الخطورة الأساسية للتصنيف ({cat})",
                "impact": 0.42,
            },
            {
                "key": "nearby_count",
                "label_en": f"{nearby_cnt} nearby reports in 250m",
                "label_ar": f"{nearby_cnt} بلاغات قريبة ضمن ٢٥٠م",
                "impact": round(min(0.32, nearby_cnt * 0.06), 3),
            },
        ]

        image_path = None
        detections: list[dict[str, Any]] = []
        if cat == "waste_accumulation" and i % 4 == 0:
            image_path = "/src/assets/images/sample_waste_street_1796590048473.jpg"
            detections = [
                {
                    "model_key": "waste",
                    "label": "Waste",
                    "confidence": round(rng.uniform(0.41, 0.79), 4),
                    "bbox_pixel": [92.0, 310.0, 520.0, 690.0],
                    "bbox_norm": [0.09, 0.41, 0.51, 0.90],
                    "area_ratio": 0.2058,
                }
            ]
        elif cat == "road_damage" and i % 4 == 0:
            image_path = "/src/assets/images/sample_road_pothole_1796590049006.jpg"
            detections = [
                {
                    "model_key": "road",
                    "label": "Road Damage",
                    "confidence": round(rng.uniform(0.44, 0.82), 4),
                    "bbox_pixel": [340.0, 355.0, 740.0, 620.0],
                    "bbox_norm": [0.33, 0.47, 0.72, 0.81],
                    "area_ratio": 0.1326,
                }
            ]

        cur = conn.execute(
            """
            INSERT INTO reports (
                description, normalized_text, category, nlp_raw_label, nlp_confidence,
                nlp_low_confidence, nlp_top3_json, nlp_source, priority, priority_source,
                priority_probabilities_json, contributing_factors_json, status, lat, lng,
                district, address, image_path, image_width, image_height, detections_json,
                vision_status_json, nearby_count, is_demo, created_at, updated_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                desc,
                desc,
                cat,
                tmpl["raw"],
                nlp_conf,
                0,
                json.dumps(top3),
                "demo_seed",
                priority,
                "rule_baseline",
                json.dumps(probs),
                json.dumps(factors),
                status,
                round(lat, 6),
                round(lng, 6),
                district,
                f"{district}, Greater Cairo, Egypt",
                image_path,
                1024 if image_path else None,
                768 if image_path else None,
                json.dumps(detections),
                json.dumps({"waste": "demo", "road": "demo"}),
                nearby_cnt,
                1,
                created_dt.isoformat(),
                updated_dt.isoformat(),
                resolved_dt.isoformat() if resolved_dt else None,
            ),
        )
        rid = cur.lastrowid
        conn.execute(
            """
            INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
            VALUES (?, 'created', 'open', 'Demo report seeded', 'بلاغ تجريبي مُهيأ مسبقاً', ?)
            """,
            (rid, created_dt.isoformat()),
        )
        if status != "open":
            conn.execute(
                """
                INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
                VALUES (?, 'status_changed', ?, ?, ?, ?)
                """,
                (rid, status, f"Status updated to {status}", f"تحديث الحالة إلى {status}", updated_dt.isoformat()),
            )
