from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from .models import AuditLog, Event, MatchCandidate, SourceRecord, UBID, UnmatchedEvent


def _parse_json(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def source_record_to_dict(r: SourceRecord) -> Dict[str, Any]:
    return {
        "id": r.id,
        "source_system": r.source_system,
        "source_record_id": r.source_record_id,
        "raw_name": r.raw_name,
        "normalized_name": r.normalized_name,
        "address": r.address,
        "pin": r.pin,
        "district": r.district,
        "pan": r.pan,
        "gstin": r.gstin,
        "cin": r.cin,
        "udyam": r.udyam,
        "sector_code": r.sector_code,
        "legal_form": r.legal_form,
        "ingested_at": r.ingested_at,
        "data_quality_flags": _parse_json(r.data_quality_flags, []),
        "ubid_id": r.ubid_id,
    }


def event_to_dict(e: Event) -> Dict[str, Any]:
    return {
        "id": e.id,
        "source_system": e.source_system,
        "source_record_id": e.source_record_id,
        "ubid_id": e.ubid_id,
        "timestamp": e.timestamp,
        "event_type": e.event_type,
        "amount": e.amount,
        "metadata": _parse_json(e.metadata_json, None),
    }


def ubid_to_dict(u: UBID) -> Dict[str, Any]:
    return {
        "id": u.id,
        "anchor_type": u.anchor_type,
        "anchor_value": u.anchor_value,
        "canonical_name": u.canonical_name,
        "canonical_address": u.canonical_address,
        "pin": u.pin,
        "district": u.district,
        "sector_code": u.sector_code,
        "legal_form": u.legal_form,
        "status": u.status,
        "status_confidence": u.status_confidence,
        "status_evidence": _parse_json(u.status_evidence, []),
        "created_at": u.created_at,
        "updated_at": u.updated_at,
    }


def match_candidate_to_dict(m: MatchCandidate) -> Dict[str, Any]:
    return {
        "id": m.id,
        "ubid_id": m.ubid_id,
        "source_record_id": m.source_record_id,
        "confidence": m.confidence,
        "features": _parse_json(m.features_json, {}),
        "suggested_action": m.suggested_action,
        "status": m.status,
        "created_at": m.created_at,
    }


def audit_log_to_dict(a: AuditLog) -> Dict[str, Any]:
    return {
        "id": a.id,
        "actor": a.actor,
        "action": a.action,
        "entity_type": a.entity_type,
        "entity_id": a.entity_id,
        "details": _parse_json(a.details_json, {}),
        "created_at": a.created_at,
    }


def unmatched_event_to_dict(ue: UnmatchedEvent) -> Dict[str, Any]:
    return {
        "id": ue.id,
        "event_id": ue.event_id,
        "reason": ue.reason,
        "created_at": ue.created_at,
        "resolved": ue.resolved,
    }
