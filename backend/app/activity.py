from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import Event, UBID


@dataclass
class ClassificationResult:
    status: str
    confidence: float
    evidence: List[Dict[str, Any]]


def _months_ago(months: int) -> datetime:
    # Approximate: 30.44 days/month is fine for windowing.
    return datetime.utcnow() - timedelta(days=int(30.44 * months))


def _event_to_evidence(e: Event, contribution: str) -> Dict[str, Any]:
    return {
        "event_id": e.id,
        "event_type": e.event_type,
        "source_system": e.source_system,
        "timestamp": e.timestamp.isoformat() if e.timestamp else None,
        "amount": e.amount,
        "contribution": contribution,
    }


def classify_ubid(
    session: Session,
    ubid_id: str,
) -> Optional[ClassificationResult]:
    ubid = session.get(UBID, ubid_id)
    if not ubid:
        return None

    events: List[Event] = list(
        session.execute(
            select(Event).where(Event.ubid_id == ubid_id).order_by(Event.timestamp.desc())
        ).scalars()
    )

    active_cutoff = _months_ago(settings.ACTIVE_WINDOW_MONTHS)
    dormant_cutoff = _months_ago(settings.DORMANT_WINDOW_MONTHS)
    utility_cutoff = _months_ago(settings.UTILITY_RECENCY_MONTHS)

    # 1) Explicit CLOSURE
    closure = next((e for e in events if e.event_type == "CLOSURE"), None)
    if closure:
        evidence = [_event_to_evidence(closure, "Explicit closure event → CLOSED")]
        # Check for contradicting post-closure signals.
        post_close_activity = [
            e
            for e in events
            if e.timestamp
            and e.timestamp > closure.timestamp
            and e.event_type in ("UTILITY", "RENEWAL", "FILING", "INSPECTION")
        ]
        if post_close_activity:
            for e in post_close_activity[:3]:
                evidence.append(
                    _event_to_evidence(
                        e, "Post-closure activity — conflicting signal"
                    )
                )
            # Lower confidence when conflicting signals exist.
            return ClassificationResult("CLOSED", 0.75, evidence)
        return ClassificationResult("CLOSED", 0.99, evidence)

    if not events:
        return ClassificationResult(
            "DORMANT",
            0.4,
            [{"contribution": "No events on record — defaulting to DORMANT (low confidence)"}],
        )

    # 2) Recent RENEWAL or REGISTRATION or UTILITY (above threshold)
    active_signals: List[Event] = []
    for e in events:
        if not e.timestamp:
            continue
        if e.event_type in ("RENEWAL", "REGISTRATION") and e.timestamp >= active_cutoff:
            active_signals.append(e)
        elif (
            e.event_type == "UTILITY"
            and e.timestamp >= utility_cutoff
            and (e.amount or 0) >= settings.UTILITY_ACTIVE_THRESHOLD
        ):
            active_signals.append(e)
        elif e.event_type == "FILING" and e.timestamp >= active_cutoff:
            active_signals.append(e)
        elif e.event_type == "INSPECTION" and e.timestamp >= active_cutoff:
            active_signals.append(e)

    if active_signals:
        # Distinct source systems strengthen confidence.
        distinct_sources = {e.source_system for e in active_signals}
        confidence = min(0.99, 0.7 + 0.07 * len(distinct_sources) + 0.03 * min(len(active_signals), 5))
        evidence = [
            _event_to_evidence(e, f"{e.event_type} within active window → ACTIVE")
            for e in active_signals[:5]
        ]
        return ClassificationResult("ACTIVE", round(confidence, 3), evidence)

    # 3) No activity for dormant window → DORMANT
    latest = events[0]
    if latest.timestamp and latest.timestamp < dormant_cutoff:
        evidence = [
            _event_to_evidence(
                latest,
                f"Last activity older than dormant window ({settings.DORMANT_WINDOW_MONTHS}m) → DORMANT",
            )
        ]
        return ClassificationResult("DORMANT", 0.85, evidence)

    # 4) Some activity but not strong enough to mark ACTIVE → low-confidence ACTIVE
    evidence = [
        _event_to_evidence(e, "Weak/older signal")
        for e in events[:3]
    ]
    return ClassificationResult("ACTIVE", 0.55, evidence)


def apply_classification(session: Session, ubid_id: str) -> Optional[ClassificationResult]:
    result = classify_ubid(session, ubid_id)
    if not result:
        return None
    ubid = session.get(UBID, ubid_id)
    if not ubid:
        return None
    ubid.status = result.status
    ubid.status_confidence = result.confidence
    ubid.status_evidence = json.dumps(result.evidence)
    ubid.updated_at = datetime.utcnow()
    return result


def reclassify_all(session: Session) -> Dict[str, int]:
    counts = {"ACTIVE": 0, "DORMANT": 0, "CLOSED": 0}
    ubid_ids = [u.id for u in session.execute(select(UBID)).scalars()]
    for uid in ubid_ids:
        r = apply_classification(session, uid)
        if r:
            counts[r.status] = counts.get(r.status, 0) + 1
    session.commit()
    return counts
