from __future__ import annotations

import uuid
from datetime import datetime
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.utcnow()


# ---------------------------------------------------------------------------
# Source systems
# ---------------------------------------------------------------------------
SOURCE_SYSTEMS = (
    "SHOPS_ESTABLISHMENTS",
    "FACTORIES",
    "LABOUR",
    "KSPCB",
)

EVENT_TYPES = (
    "REGISTRATION",
    "RENEWAL",
    "INSPECTION",
    "CONSENT",
    "UTILITY",
    "FILING",
    "PENALTY",
    "CLOSURE",
)

STATUSES = ("ACTIVE", "DORMANT", "CLOSED")


# ---------------------------------------------------------------------------
# UBID
# ---------------------------------------------------------------------------
class UBID(Base):
    __tablename__ = "ubids"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # KA-UBID-000001
    anchor_type: Mapped[str] = mapped_column(String(16), default="INTERNAL")  # PAN/GSTIN/INTERNAL
    anchor_value: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)

    canonical_name: Mapped[str] = mapped_column(String(255))
    canonical_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pin: Mapped[Optional[str]] = mapped_column(String(8), nullable=True, index=True)
    district: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    sector_code: Mapped[Optional[str]] = mapped_column(String(16), nullable=True, index=True)
    legal_form: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    status: Mapped[str] = mapped_column(String(16), default="ACTIVE", index=True)
    status_confidence: Mapped[float] = mapped_column(Float, default=0.5)
    status_evidence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # JSON string

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)

    source_records: Mapped[List["SourceRecord"]] = relationship(
        "SourceRecord", back_populates="ubid", foreign_keys="SourceRecord.ubid_id"
    )
    events: Mapped[List["Event"]] = relationship(
        "Event", back_populates="ubid", foreign_keys="Event.ubid_id"
    )


# ---------------------------------------------------------------------------
# SourceRecord
# ---------------------------------------------------------------------------
class SourceRecord(Base):
    __tablename__ = "source_records"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=_uuid)
    source_system: Mapped[str] = mapped_column(String(32), index=True)
    source_record_id: Mapped[str] = mapped_column(String(64), index=True)

    raw_name: Mapped[str] = mapped_column(String(255))
    normalized_name: Mapped[str] = mapped_column(String(255), index=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pin: Mapped[Optional[str]] = mapped_column(String(8), nullable=True, index=True)
    district: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    pan: Mapped[Optional[str]] = mapped_column(String(16), nullable=True, index=True)
    gstin: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, index=True)
    cin: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    udyam: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    sector_code: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    legal_form: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    ingested_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    data_quality_flags: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # JSON list

    ubid_id: Mapped[Optional[str]] = mapped_column(
        String(32), ForeignKey("ubids.id"), nullable=True, index=True
    )
    ubid: Mapped[Optional["UBID"]] = relationship("UBID", back_populates="source_records", foreign_keys=[ubid_id])


# ---------------------------------------------------------------------------
# Event
# ---------------------------------------------------------------------------
class Event(Base):
    __tablename__ = "events"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=_uuid)
    source_system: Mapped[str] = mapped_column(String(32), index=True)
    source_record_id: Mapped[str] = mapped_column(String(64), index=True)
    ubid_id: Mapped[Optional[str]] = mapped_column(
        String(32), ForeignKey("ubids.id"), nullable=True, index=True
    )

    timestamp: Mapped[datetime] = mapped_column(DateTime, index=True)
    event_type: Mapped[str] = mapped_column(String(32), index=True)
    amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    metadata_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    ubid: Mapped[Optional["UBID"]] = relationship("UBID", back_populates="events", foreign_keys=[ubid_id])


# ---------------------------------------------------------------------------
# MatchCandidate
# ---------------------------------------------------------------------------
class MatchCandidate(Base):
    __tablename__ = "match_candidates"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=_uuid)
    ubid_id: Mapped[Optional[str]] = mapped_column(
        String(32), ForeignKey("ubids.id"), nullable=True, index=True
    )
    source_record_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("source_records.id"), index=True
    )
    confidence: Mapped[float] = mapped_column(Float)
    features_json: Mapped[str] = mapped_column(Text)  # JSON
    suggested_action: Mapped[str] = mapped_column(String(16))  # AUTO_LINK/REVIEW/REJECT
    status: Mapped[str] = mapped_column(String(16), default="PENDING", index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


# ---------------------------------------------------------------------------
# ReviewDecision
# ---------------------------------------------------------------------------
class ReviewDecision(Base):
    __tablename__ = "review_decisions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=_uuid)
    task_type: Mapped[str] = mapped_column(String(32), index=True)
    task_ref_id: Mapped[str] = mapped_column(String(64), index=True)
    reviewer_id: Mapped[str] = mapped_column(String(64), index=True)
    decision: Mapped[str] = mapped_column(String(16))
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, index=True)


# ---------------------------------------------------------------------------
# AuditLog
# ---------------------------------------------------------------------------
class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor: Mapped[str] = mapped_column(String(64), index=True)
    action: Mapped[str] = mapped_column(String(64), index=True)
    entity_type: Mapped[str] = mapped_column(String(32), index=True)
    entity_id: Mapped[str] = mapped_column(String(64), index=True)
    details_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, index=True)


# ---------------------------------------------------------------------------
# UnmatchedEvent
# ---------------------------------------------------------------------------
class UnmatchedEvent(Base):
    __tablename__ = "unmatched_events"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=_uuid)
    event_id: Mapped[str] = mapped_column(String(40), ForeignKey("events.id"), index=True)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
