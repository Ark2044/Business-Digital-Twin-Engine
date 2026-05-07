from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from thefuzz import fuzz

from .config import settings
from .models import SourceRecord, UBID


@dataclass
class CandidateScore:
    ubid: UBID
    confidence: float
    features: Dict[str, Any]


def _sim(a: Optional[str], b: Optional[str], scorer=fuzz.token_set_ratio) -> float:
    if not a or not b:
        return 0.0
    return scorer(a, b) / 100.0


def score_pair(
    record: Dict[str, Any],
    candidate: Dict[str, Any],
) -> Tuple[float, Dict[str, Any]]:
    """Score a record against a candidate (both dicts with normalized fields).

    Returns (confidence, features).
    """
    rec_name = record.get("normalized_name") or record.get("name") or ""
    cand_name = candidate.get("canonical_name") or candidate.get("normalized_name") or ""
    rec_addr = record.get("address") or ""
    cand_addr = candidate.get("canonical_address") or candidate.get("address") or ""

    name_sim = _sim(rec_name, cand_name, fuzz.token_set_ratio)
    address_sim = _sim(rec_addr, cand_addr, fuzz.partial_ratio)

    pan_a = (record.get("pan") or "").strip().upper()
    pan_b = (candidate.get("pan") or candidate.get("anchor_value") or "").strip().upper()
    # anchor_value might be a GSTIN; only trust pan match when candidate anchor_type=PAN.
    cand_anchor_type = candidate.get("anchor_type")
    pan_match = 1 if pan_a and pan_b and pan_a == pan_b and (cand_anchor_type in (None, "PAN") or candidate.get("pan")) else 0

    gstin_a = (record.get("gstin") or "").strip().upper()
    gstin_b = (candidate.get("gstin") or "").strip().upper()
    if not gstin_b and cand_anchor_type == "GSTIN":
        gstin_b = (candidate.get("anchor_value") or "").strip().upper()
    gstin_match = 1 if gstin_a and gstin_b and gstin_a == gstin_b else 0

    pin_a = (record.get("pin") or "").strip()
    pin_b = (candidate.get("pin") or "").strip()
    pin_match = 1 if pin_a and pin_b and pin_a == pin_b else 0

    sec_a = (record.get("sector_code") or "").strip()
    sec_b = (candidate.get("sector_code") or "").strip()
    sector_match = 1 if sec_a and sec_b and sec_a == sec_b else 0

    # Hard anchor overrides: PAN/GSTIN identity → near-certain match.
    if pan_match or gstin_match:
        confidence = 0.98
    else:
        base = (
            0.45 * name_sim
            + 0.25 * address_sim
            + 0.15 * pin_match
            + 0.15 * sector_match
        )
        # Boost when name is nearly identical AND same PIN (strong non-anchor signal).
        if name_sim > 0.9 and pin_match:
            base = min(1.0, base + 0.1)
        # Slight penalty when PINs explicitly differ.
        if pin_a and pin_b and pin_a != pin_b:
            base -= 0.05
        confidence = max(0.0, min(1.0, base))

    features = {
        "name_sim": round(name_sim, 3),
        "address_sim": round(address_sim, 3),
        "pan_match": pan_match,
        "gstin_match": gstin_match,
        "pin_match": pin_match,
        "sector_match": sector_match,
    }
    return round(confidence, 3), features


def suggest_action(confidence: float, auto_link: float, review_low: float) -> str:
    if confidence >= auto_link:
        return "AUTO_LINK"
    if confidence >= review_low:
        return "REVIEW"
    return "REJECT"


def _candidate_ubids(session: Session, record: Dict[str, Any]) -> List[UBID]:
    """Blocking: find plausible UBID candidates via PAN, GSTIN, or PIN + name prefix."""
    filters = []
    pan = (record.get("pan") or "").strip().upper() or None
    gstin = (record.get("gstin") or "").strip().upper() or None
    pin = (record.get("pin") or "").strip() or None
    normalized_name = record.get("normalized_name") or ""

    if pan:
        filters.append(UBID.anchor_value == pan)
    if gstin:
        filters.append(UBID.anchor_value == gstin)

    stmt = select(UBID)
    if filters:
        # Either anchor-match or PIN+name block — we UNION logically by running in Python.
        anchor_matches = session.execute(stmt.where(or_(*filters))).scalars().all()
    else:
        anchor_matches = []

    pin_matches: List[UBID] = []
    if pin and normalized_name:
        prefix = normalized_name[:3]
        pin_matches = (
            session.execute(
                stmt.where(UBID.pin == pin).where(UBID.canonical_name.like(f"{prefix}%"))
            )
            .scalars()
            .all()
        )

    # Fallback: fuzzy-match on name across small-ish set if nothing turned up.
    if not anchor_matches and not pin_matches and normalized_name:
        prefix = normalized_name[:3]
        pin_matches = (
            session.execute(stmt.where(UBID.canonical_name.like(f"{prefix}%")))
            .scalars()
            .all()
        )

    # Deduplicate.
    seen = {}
    for u in anchor_matches + pin_matches:
        seen[u.id] = u
    return list(seen.values())


def resolve_record(
    session: Session,
    record: Dict[str, Any],
) -> List[CandidateScore]:
    """Return candidate scores sorted desc by confidence."""
    candidates = _candidate_ubids(session, record)
    scored: List[CandidateScore] = []
    for ubid in candidates:
        cand_dict = {
            "canonical_name": ubid.canonical_name,
            "canonical_address": ubid.canonical_address,
            "pin": ubid.pin,
            "sector_code": ubid.sector_code,
            "anchor_type": ubid.anchor_type,
            "anchor_value": ubid.anchor_value,
            # Enrich with best-of linked records' identifiers for comparison
            "pan": next(
                (r.pan for r in ubid.source_records if r.pan),
                None,
            )
            if ubid.source_records
            else None,
            "gstin": next(
                (r.gstin for r in ubid.source_records if r.gstin),
                None,
            )
            if ubid.source_records
            else None,
        }
        conf, feats = score_pair(record, cand_dict)
        scored.append(CandidateScore(ubid=ubid, confidence=conf, features=feats))

    scored.sort(key=lambda s: s.confidence, reverse=True)
    return scored


def classify_candidate(confidence: float) -> str:
    return suggest_action(confidence, settings.AUTO_LINK_THRESHOLD, settings.REVIEW_LOW)
