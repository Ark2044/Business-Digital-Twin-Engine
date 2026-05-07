from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..activity import apply_classification
from ..audit import write_audit
from ..config import settings
from ..db import get_db
from ..models import Event, SourceRecord, UBID, UnmatchedEvent
from ..schemas import EventIn, EventOut
from ..serialization import event_to_dict, ubid_to_dict

router = APIRouter(tags=["events"])


@router.get("/events/ubid/{ubid_id}", response_model=List[EventOut])
def timeline(
    ubid_id: str,
    years: Optional[int] = None,
    db: Session = Depends(get_db),
) -> List[EventOut]:
    u = db.get(UBID, ubid_id)
    if not u:
        raise HTTPException(404, "UBID not found")
    cutoff = datetime.utcnow() - timedelta(days=365 * (years or settings.EVENT_TIMELINE_YEARS))
    rows = list(
        db.execute(
            select(Event)
            .where(Event.ubid_id == ubid_id)
            .where(Event.timestamp >= cutoff)
            .order_by(Event.timestamp.desc())
        ).scalars()
    )
    return [EventOut(**event_to_dict(e)) for e in rows]


@router.post("/events", response_model=EventOut)
def ingest_event(payload: EventIn, db: Session = Depends(get_db)) -> EventOut:
    event = Event(
        source_system=payload.source_system,
        source_record_id=payload.source_record_id,
        timestamp=payload.timestamp,
        event_type=payload.event_type,
        amount=payload.amount,
        metadata_json=json.dumps(payload.metadata) if payload.metadata else None,
    )

    # Try to map to a UBID via source_record.
    src = db.execute(
        select(SourceRecord)
        .where(SourceRecord.source_system == payload.source_system)
        .where(SourceRecord.source_record_id == payload.source_record_id)
    ).scalars().first()

    if src and src.ubid_id:
        event.ubid_id = src.ubid_id
        db.add(event)
        db.flush()
        write_audit(
            db,
            actor="algorithm",
            action="EVENT_INGESTED",
            entity_type="Event",
            entity_id=event.id,
            details={"ubid_id": event.ubid_id, "event_type": event.event_type},
        )
        # Re-classify the affected UBID.
        apply_classification(db, event.ubid_id)
    else:
        db.add(event)
        db.flush()
        db.add(
            UnmatchedEvent(
                event_id=event.id,
                reason="No matching source record for (source_system, source_record_id)",
            )
        )
        write_audit(
            db,
            actor="algorithm",
            action="EVENT_UNMATCHED",
            entity_type="Event",
            entity_id=event.id,
            details={
                "source_system": payload.source_system,
                "source_record_id": payload.source_record_id,
            },
        )

    db.commit()
    db.refresh(event)
    return EventOut(**event_to_dict(event))


@router.post("/classify/{ubid_id}")
def reclassify(ubid_id: str, db: Session = Depends(get_db)):
    u = db.get(UBID, ubid_id)
    if not u:
        raise HTTPException(404, "UBID not found")
    res = apply_classification(db, ubid_id)
    db.commit()
    if not res:
        raise HTTPException(500, "Classification failed")
    write_audit(
        db,
        actor="algorithm",
        action="RECLASSIFY",
        entity_type="UBID",
        entity_id=ubid_id,
        details={"status": res.status, "confidence": res.confidence},
    )
    db.commit()
    return {
        "ubid_id": ubid_id,
        "status": res.status,
        "confidence": res.confidence,
        "evidence": res.evidence,
    }
