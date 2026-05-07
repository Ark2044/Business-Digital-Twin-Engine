from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


# ---------------------------------------------------------------------------
# Common
# ---------------------------------------------------------------------------
class Paginated(BaseModel):
    items: List[Any]
    total: int
    page: int
    page_size: int


# ---------------------------------------------------------------------------
# SourceRecord
# ---------------------------------------------------------------------------
class SourceRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_system: str
    source_record_id: str
    raw_name: str
    normalized_name: str
    address: Optional[str] = None
    pin: Optional[str] = None
    district: Optional[str] = None
    pan: Optional[str] = None
    gstin: Optional[str] = None
    cin: Optional[str] = None
    udyam: Optional[str] = None
    sector_code: Optional[str] = None
    legal_form: Optional[str] = None
    ingested_at: datetime
    data_quality_flags: Optional[List[str]] = None
    ubid_id: Optional[str] = None


# ---------------------------------------------------------------------------
# Event
# ---------------------------------------------------------------------------
class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_system: str
    source_record_id: str
    ubid_id: Optional[str] = None
    timestamp: datetime
    event_type: str
    amount: Optional[float] = None
    metadata: Optional[Dict[str, Any]] = None


class EventIn(BaseModel):
    source_system: str
    source_record_id: str
    timestamp: datetime
    event_type: str
    amount: Optional[float] = None
    metadata: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# UBID
# ---------------------------------------------------------------------------
class UBIDOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    anchor_type: str
    anchor_value: Optional[str] = None
    canonical_name: str
    canonical_address: Optional[str] = None
    pin: Optional[str] = None
    district: Optional[str] = None
    sector_code: Optional[str] = None
    legal_form: Optional[str] = None
    status: str
    status_confidence: float
    status_evidence: Optional[List[Dict[str, Any]]] = None
    created_at: datetime
    updated_at: datetime


class UBIDDetailOut(UBIDOut):
    linked_records: List[SourceRecordOut] = []
    events: List[EventOut] = []
    linkage_evidence: List[Dict[str, Any]] = []


class UBIDSearchResult(BaseModel):
    ubid: UBIDOut
    confidence: float = 1.0
    matched_on: List[str] = []


# ---------------------------------------------------------------------------
# Match candidate
# ---------------------------------------------------------------------------
class MatchCandidateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    ubid_id: Optional[str] = None
    source_record_id: str
    confidence: float
    features: Dict[str, Any]
    suggested_action: str
    status: str
    created_at: datetime
    source_record: Optional[SourceRecordOut] = None
    ubid: Optional[UBIDOut] = None


# ---------------------------------------------------------------------------
# Review
# ---------------------------------------------------------------------------
class ReviewDecisionIn(BaseModel):
    decision: str = Field(..., description="APPROVE/REJECT/OVERRIDE/SPLIT/MERGE")
    reviewer_id: str = "reviewer-anon"
    reason: Optional[str] = None
    override_status: Optional[str] = None  # For status overrides


class ReviewDecisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    task_type: str
    task_ref_id: str
    reviewer_id: str
    decision: str
    reason: Optional[str] = None
    created_at: datetime


class UnmatchedEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    event_id: str
    reason: Optional[str] = None
    created_at: datetime
    resolved: bool
    event: Optional[EventOut] = None


class LinkUnmatchedIn(BaseModel):
    ubid_id: str
    reviewer_id: str = "reviewer-anon"
    reason: Optional[str] = None


# ---------------------------------------------------------------------------
# Audit
# ---------------------------------------------------------------------------
class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor: str
    action: str
    entity_type: str
    entity_id: str
    details: Optional[Dict[str, Any]] = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Ingestion
# ---------------------------------------------------------------------------
class IngestRow(BaseModel):
    source_record_id: str
    name: str
    address: Optional[str] = None
    pin: Optional[str] = None
    district: Optional[str] = None
    pan: Optional[str] = None
    gstin: Optional[str] = None
    cin: Optional[str] = None
    udyam: Optional[str] = None
    sector_code: Optional[str] = None
    legal_form: Optional[str] = None


class IngestRequest(BaseModel):
    source_system: str
    rows: List[IngestRow]


class IngestSummary(BaseModel):
    received: int
    ingested: int
    auto_linked: int
    queued_for_review: int
    new_ubids: int
    dq_issues: int


# ---------------------------------------------------------------------------
# Query
# ---------------------------------------------------------------------------
class QueryFilter(BaseModel):
    status: Optional[str] = None
    pin: Optional[str] = None
    district: Optional[str] = None
    sector: Optional[str] = None
    source_system: Optional[str] = None
    last_inspection_before: Optional[datetime] = None
    no_inspection_within_months: Optional[int] = None
    has_conflict: Optional[bool] = None
    page: int = 1
    page_size: int = 50


class QueryResultItem(BaseModel):
    ubid: UBIDOut
    last_inspection: Optional[datetime] = None
    last_renewal: Optional[datetime] = None
    event_count: int = 0


# ---------------------------------------------------------------------------
# Analytics
# ---------------------------------------------------------------------------
class AnalyticsSummary(BaseModel):
    totals: Dict[str, int]
    by_status: Dict[str, int]
    by_sector: List[Dict[str, Any]]
    by_district: List[Dict[str, Any]]
    cross_department: Dict[str, int]  # multi_department, single_department
    thresholds: Dict[str, float]
    data_quality: Dict[str, int]
    status_trend_12m: List[Dict[str, Any]]


class DataQualityMetric(BaseModel):
    source_system: str
    total_records: int
    missing_pan: int
    missing_gstin: int
    invalid_pan: int
    invalid_gstin: int
    missing_address: int
    duplicates: int
