from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .audit import write_audit
from .config import settings
from .entity_resolution import (
    CandidateScore,
    classify_candidate,
    resolve_record,
)
from .models import MatchCandidate, SourceRecord, UBID


def _next_sequence(session: Session) -> int:
    # Count is cheap at our scale; UBID IDs are dense.
    total = session.execute(select(func.count(UBID.id))).scalar() or 0
    return int(total) + 1


def generate_ubid_id(session: Session) -> str:
    return f"KA-UBID-{_next_sequence(session):06d}"


def _create_new_ubid(session: Session, record: SourceRecord) -> UBID:
    anchor_type = "INTERNAL"
    anchor_value: Optional[str] = None
    if record.pan:
        anchor_type, anchor_value = "PAN", record.pan.strip().upper()
    elif record.gstin:
        anchor_type, anchor_value = "GSTIN", record.gstin.strip().upper()

    ubid = UBID(
        id=generate_ubid_id(session),
        anchor_type=anchor_type,
        anchor_value=anchor_value,
        canonical_name=record.normalized_name or record.raw_name,
        canonical_address=record.address,
        pin=record.pin,
        district=record.district,
        sector_code=record.sector_code,
        legal_form=record.legal_form,
        status="ACTIVE",
        status_confidence=0.5,
    )
    session.add(ubid)
    session.flush()
    return ubid


def _attach_record(session: Session, record: SourceRecord, ubid: UBID) -> None:
    record.ubid_id = ubid.id
    # Upgrade anchor opportunistically (PAN wins over GSTIN wins over INTERNAL).
    if ubid.anchor_type == "INTERNAL":
        if record.pan:
            ubid.anchor_type = "PAN"
            ubid.anchor_value = record.pan.strip().upper()
        elif record.gstin:
            ubid.anchor_type = "GSTIN"
            ubid.anchor_value = record.gstin.strip().upper()
    elif ubid.anchor_type == "GSTIN" and record.pan:
        ubid.anchor_type = "PAN"
        ubid.anchor_value = record.pan.strip().upper()
    ubid.updated_at = datetime.utcnow()


def _record_to_dict(record: SourceRecord) -> Dict[str, Any]:
    return {
        "normalized_name": record.normalized_name,
        "address": record.address,
        "pin": record.pin,
        "pan": record.pan,
        "gstin": record.gstin,
        "sector_code": record.sector_code,
    }


def resolve_and_link(
    session: Session,
    record: SourceRecord,
    actor: str = "algorithm",
) -> Tuple[str, Optional[UBID], Optional[MatchCandidate]]:
    """Run ER for a freshly inserted SourceRecord.

    Returns (outcome, ubid, match_candidate) where outcome is one of:
      AUTO_LINKED, NEW_UBID, QUEUED_REVIEW.
    """
    scored = resolve_record(session, _record_to_dict(record))

    best = scored[0] if scored else None
    action = classify_candidate(best.confidence) if best else "REJECT"

    if best and action == "AUTO_LINK":
        _attach_record(session, record, best.ubid)
        mc = MatchCandidate(
            ubid_id=best.ubid.id,
            source_record_id=record.id,
            confidence=best.confidence,
            features_json=json.dumps(best.features),
            suggested_action="AUTO_LINK",
            status="APPROVED",
        )
        session.add(mc)
        write_audit(
            session,
            actor=actor,
            action="AUTO_LINK",
            entity_type="UBID",
            entity_id=best.ubid.id,
            details={
                "source_record_id": record.id,
                "source_system": record.source_system,
                "confidence": best.confidence,
                "features": best.features,
            },
        )
        return "AUTO_LINKED", best.ubid, mc

    if best and action == "REVIEW":
        mc = MatchCandidate(
            ubid_id=best.ubid.id,
            source_record_id=record.id,
            confidence=best.confidence,
            features_json=json.dumps(best.features),
            suggested_action="REVIEW",
            status="PENDING",
        )
        session.add(mc)
        # Do NOT attach yet — wait for reviewer.
        write_audit(
            session,
            actor=actor,
            action="QUEUED_REVIEW",
            entity_type="SourceRecord",
            entity_id=record.id,
            details={
                "candidate_ubid": best.ubid.id,
                "confidence": best.confidence,
                "features": best.features,
            },
        )
        return "QUEUED_REVIEW", best.ubid, mc

    # No candidate or below reject threshold → new UBID.
    ubid = _create_new_ubid(session, record)
    record.ubid_id = ubid.id
    write_audit(
        session,
        actor=actor,
        action="NEW_UBID",
        entity_type="UBID",
        entity_id=ubid.id,
        details={
            "source_record_id": record.id,
            "source_system": record.source_system,
            "anchor_type": ubid.anchor_type,
            "anchor_value": ubid.anchor_value,
            "best_candidate_confidence": best.confidence if best else None,
        },
    )
    return "NEW_UBID", ubid, None


def approve_candidate(
    session: Session,
    candidate: MatchCandidate,
    reviewer_id: str,
    reason: Optional[str] = None,
) -> UBID:
    record = session.get(SourceRecord, candidate.source_record_id)
    ubid = session.get(UBID, candidate.ubid_id) if candidate.ubid_id else None
    if not record or not ubid:
        raise ValueError("Candidate is missing record or UBID")

    # Prevent merge when PAN/GSTIN conflict exists.
    if record.pan and ubid.anchor_type == "PAN" and ubid.anchor_value and record.pan.upper() != ubid.anchor_value:
        raise ValueError("PAN conflict — cannot merge")
    if record.gstin and ubid.anchor_type == "GSTIN" and ubid.anchor_value and record.gstin.upper() != ubid.anchor_value:
        raise ValueError("GSTIN conflict — cannot merge")

    _attach_record(session, record, ubid)
    candidate.status = "APPROVED"
    write_audit(
        session,
        actor=reviewer_id,
        action="APPROVE_MERGE",
        entity_type="UBID",
        entity_id=ubid.id,
        details={
            "candidate_id": candidate.id,
            "source_record_id": record.id,
            "reason": reason,
            "confidence": candidate.confidence,
        },
    )
    return ubid


def reject_candidate(
    session: Session,
    candidate: MatchCandidate,
    reviewer_id: str,
    reason: Optional[str] = None,
) -> UBID:
    """Reject the merge; create a new UBID for the record instead."""
    record = session.get(SourceRecord, candidate.source_record_id)
    if not record:
        raise ValueError("Record not found")
    candidate.status = "REJECTED"
    ubid = _create_new_ubid(session, record)
    record.ubid_id = ubid.id
    write_audit(
        session,
        actor=reviewer_id,
        action="REJECT_MERGE",
        entity_type="UBID",
        entity_id=ubid.id,
        details={
            "candidate_id": candidate.id,
            "source_record_id": record.id,
            "reason": reason,
            "confidence": candidate.confidence,
        },
    )
    return ubid


def unmerge_record(
    session: Session,
    ubid_id: str,
    source_record_id: str,
    actor: str = "reviewer-anon",
    reason: Optional[str] = None,
) -> UBID:
    """Split a record off of a UBID into its own new UBID."""
    ubid = session.get(UBID, ubid_id)
    record = session.get(SourceRecord, source_record_id)
    if not ubid or not record or record.ubid_id != ubid_id:
        raise ValueError("Record not attached to given UBID")

    remaining = [r for r in ubid.source_records if r.id != record.id]
    if not remaining:
        raise ValueError("Cannot split: UBID has only one linked record")

    new_ubid = _create_new_ubid(session, record)
    record.ubid_id = new_ubid.id
    write_audit(
        session,
        actor=actor,
        action="UNMERGE",
        entity_type="UBID",
        entity_id=ubid.id,
        details={
            "split_off_record_id": record.id,
            "new_ubid": new_ubid.id,
            "reason": reason,
        },
    )
    return new_ubid
