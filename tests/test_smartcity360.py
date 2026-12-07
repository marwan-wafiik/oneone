from __future__ import annotations

import io
import sqlite3
from pathlib import Path

import joblib
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline

from app.backend.main import app
from app.database.db import init_and_migrate_db
from app.services import nlp_service, priority_service
from app.services.priority_service import align_feature_vector, build_priority_features, estimate_priority
from app.services.text_utils import normalize_arabic
from config.settings import MODEL_LABEL_TO_CATEGORY, PRIORITY_LEVELS


def test_nlp_label_mapping_completeness():
    expected = {
        "Road Damage": "road_damage",
        "Waste Accumulation": "waste_accumulation",
        "Street Lighting": "street_lighting",
        "Water Problems": "water_drainage",
        "Traffic Issues": "sidewalk_obstruction",
        "Other": "other",
    }
    assert MODEL_LABEL_TO_CATEGORY == expected


def test_arabic_normalization_consistency():
    raw = "أَكْـــوَام زِبَالةٍ وَمُخَلَّفَاتٌ أمام المدرسة ١٢٣"
    norm = normalize_arabic(raw)
    assert "أ" not in norm
    assert "ة" not in norm
    assert "١" not in norm
    assert "123" in norm


def test_priority_feature_alignment_respects_bundle_order():
    feats = build_priority_features(
        category="road_damage",
        detections=[{"confidence": 0.72, "area_ratio": 0.14}],
        text="حفرة خطيرة جدا أمام المدرسة",
        has_image=True,
        nearby_count=3,
    )
    bundle_order = ["nearby_count", "unknown_extra_feature", "has_image", "max_confidence", "category_road_damage"]
    vec = align_feature_vector(feats, bundle_order)
    assert vec == [3.0, 0.0, 1.0, 0.72, 1.0]


def test_four_level_priority_end_to_end_and_db_migration(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(db_file))
    conn.execute(
        """
        CREATE TABLE reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            description TEXT NOT NULL,
            normalized_text TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL,
            nlp_raw_label TEXT NOT NULL DEFAULT 'Other',
            nlp_confidence REAL NOT NULL DEFAULT 0.0,
            priority TEXT NOT NULL DEFAULT 'medium',
            status TEXT NOT NULL DEFAULT 'open',
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            district TEXT NOT NULL DEFAULT 'Dokki',
            address TEXT NOT NULL DEFAULT '',
            image_path TEXT,
            image_width INTEGER,
            image_height INTEGER,
            detections_json TEXT NOT NULL DEFAULT '[]',
            nearby_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "INSERT INTO reports (description, category, priority, lat, lng, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("test legacy high", "road_damage", "high", 30.04, 31.23, "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"),
    )
    conn.commit()
    conn.close()

    init_and_migrate_db(db_path=db_file, seed_demo=False)
    conn2 = sqlite3.connect(str(db_file))
    migrated_priority = conn2.execute("SELECT priority FROM reports WHERE id = 1").fetchone()[0]
    conn2.close()
    assert migrated_priority == "High"

    # Rule baseline returns one of the 4 levels + probabilities
    prio = estimate_priority("water_drainage", [], "انفجار ماسورة مياه وغرق الشارع عاجل خطر", False, 5)
    assert prio["priority"] in PRIORITY_LEVELS
    assert set(prio["probabilities"].keys()) == set(PRIORITY_LEVELS)
    assert prio["priority_source"] == "rule_baseline"


def test_nlp_pipeline_roundtrip_with_synthetic_joblib(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    texts = [
        normalize_arabic("حفرة في الشارع"),
        normalize_arabic("تراكم قمامة"),
        normalize_arabic("عمود نور مطفأ"),
        normalize_arabic("تسريب مياه صرف"),
        normalize_arabic("تكدس مروري واشغال رصيف"),
        normalize_arabic("شكوى عامة"),
    ]
    labels = ["Road Damage", "Waste Accumulation", "Street Lighting", "Water Problems", "Traffic Issues", "Other"]
    pipe = Pipeline([
        ("vec", FeatureUnion([("w", TfidfVectorizer(ngram_range=(1, 2))), ("c", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)))])),
        ("clf", LogisticRegression(class_weight="balanced", max_iter=200)),
    ])
    pipe.fit(texts, labels)
    model_path = tmp_path / "tfidf_pipeline.joblib"
    joblib.dump(pipe, model_path)

    monkeypatch.setattr(nlp_service, "NLP_MODEL_PATH", model_path)
    nlp_service._NLP_CACHE["pipeline"] = None
    res = nlp_service.classify_complaint("تكدس مروري واشغال رصيف")
    assert res["source"] == "ml"
    assert res["category"] == "sidewalk_obstruction"
    assert len(res["top_3"]) == 3


def test_api_upload_validation_and_unavailable_models(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("config.settings.DATABASE_PATH", tmp_path / "api_test.db")
    monkeypatch.setattr("app.database.db.DATABASE_PATH", tmp_path / "api_test.db")
    monkeypatch.setattr("app.backend.main.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("app.services.report_processor.UPLOAD_DIR", tmp_path / "uploads")
    init_and_migrate_db(db_path=tmp_path / "api_test.db", seed_demo=False)

    with TestClient(app) as client:
        models_resp = client.get("/api/health/models")
        assert models_resp.status_code == 200
        data = models_resp.json()
        assert data["total_count"] == 4
        for m in data["models"]:
            assert m["status"] in {"loaded", "unavailable"}

        # Reject invalid non-image upload
        bad_resp = client.post(
            "/api/reports",
            data={"description": "بلاغ طريق مكسور", "lat": "30.05", "lng": "31.23", "district": "Dokki"},
            files={"image": ("bad.jpg", b"not-an-image", "image/jpeg")},
        )
        assert bad_resp.status_code == 400
        assert "en" in bad_resp.json()["detail"] and "ar" in bad_resp.json()["detail"]

        # Accept valid image upload even when YOLO weights are missing
        buf = io.BytesIO()
        Image.new("RGB", (64, 64), color=(120, 120, 120)).save(buf, format="JPEG")
        buf.seek(0)
        ok_resp = client.post(
            "/api/reports",
            data={"description": "تراكم القمامة في الشارع منذ يومين", "lat": "30.05", "lng": "31.23", "district": "Dokki"},
            files={"image": ("valid.jpg", buf.getvalue(), "image/jpeg")},
        )
        assert ok_resp.status_code == 201
        created = ok_resp.json()
        assert created["priority"] in PRIORITY_LEVELS
        assert created["vision_status"]["road"] == "unavailable"
