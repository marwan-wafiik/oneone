from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

PriorityLevel = Literal["Low", "Medium", "High", "Critical"]
ReportStatus = Literal["open", "in_progress", "resolved", "dismissed"]


class NlpTopPrediction(BaseModel):
    raw_label: str
    category: str
    probability: float


class DetectionBox(BaseModel):
    model_key: str
    label: str
    confidence: float
    bbox_pixel: list[float]
    bbox_norm: list[float]
    area_ratio: float


class ContributingFactor(BaseModel):
    key: str
    label_en: str
    label_ar: str
    impact: float


class TimelineEvent(BaseModel):
    id: int
    event_type: str
    status: str
    note_en: str
    note_ar: str
    created_at: str


class ReportOut(BaseModel):
    id: int
    description: str
    normalized_text: str
    category: str
    nlp_raw_label: str
    nlp_confidence: float
    nlp_low_confidence: bool
    nlp_top3: list[NlpTopPrediction]
    nlp_source: str
    priority: PriorityLevel
    priority_source: str
    priority_probabilities: dict[str, float]
    contributing_factors: list[ContributingFactor]
    status: ReportStatus
    lat: float
    lng: float
    district: str
    address: str
    image_path: str | None = None
    image_width: int | None = None
    image_height: int | None = None
    detections: list[DetectionBox]
    vision_status: dict[str, str]
    nearby_count: int
    is_demo: bool
    created_at: str
    updated_at: str
    resolved_at: str | None = None
    timeline: list[TimelineEvent] = Field(default_factory=list)


class StatusUpdateIn(BaseModel):
    status: ReportStatus
    note_en: str | None = None
    note_ar: str | None = None


class BulkStatusUpdateIn(BaseModel):
    ids: list[int] = Field(..., min_length=1, max_length=200)
    status: ReportStatus


class NlpPlaygroundIn(BaseModel):
    text: str = Field(..., min_length=2, max_length=2000)
