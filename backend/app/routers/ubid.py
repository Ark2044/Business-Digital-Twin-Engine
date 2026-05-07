from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from thefuzz import fuzz

from ..db import get_db
from ..models import MatchCandidate, SourceRecord, UBID
from ..normalize import normalize_text
from ..schemas import Paginated, UBIDDetailOut, UBIDOut
from ..serialization import (
    event_to_dict,
    source_record_to_dict,
    ubid_to_dict,
)
from ..ubid import unmerge_record

router = APIRouter(prefix="/ubid", tags=["ubid"])


class UnmergeIn(BaseModel):
    reviewer_id: str = "reviewer-anon"
    reason: Optional[str] = None


@router.get("", response_model=Paginated)
def list_ubids(
    status: Optional[str] = None,
    district: Optional[str] = None,
    sector: Optional[str] = None,
    pin: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Paginated:
    stmt = select(UBID)
    if status:
        stmt = stmt.where(UBID.status == status.upper())
    if district:
        stmt = stmt.where(UBID.district == district)
    if sector:
        stmt = stmt.where(UBID.sector_code == sector)
    if pin:
        stmt = stmt.where(UBID.pin == pin)
    if q:
        qn = normalize_text(q)
        stmt = stmt.where(UBID.canonical_name.like(f"%{qn}%"))

    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar() or 0
    rows = list(
        db.execute(
            stmt.order_by(UBID.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
        ).scalars()
    )
    return Paginated(
        items=[ubid_to_dict(u) for u in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


@router.get("/search")
def search_ubid(
    pan: Optional[str] = None,
    gstin: Optional[str] = None,
    name: Optional[str] = None,
    pin: Optional[str] = None,
    source_system: Optional[str] = None,
    source_record_id: Optional[str] = None,
    db: Session = Depends(get_db),
) -> Dict[str, List[Dict[str, Any]]]:
    results: List[Dict[str, Any]] = []

    def _entry(u: UBID, confidence: float, matched_on: List[str]) -> Dict[str, Any]:
        item = ubid_to_dict(u)
        item["confidence"] = confidence
        item["matched_on"] = matched_on
        return item

    # 1) By (source_system, source_record_id).
    if source_system and source_record_id:
        rec = db.execute(
            select(SourceRecord)
            .where(SourceRecord.source_system == source_system)
            .where(SourceRecord.source_record_id == source_record_id)
        ).scalars().first()
        if rec and rec.ubid_id:
            u = db.get(UBID, rec.ubid_id)
            if u:
                results.append(_entry(u, 1.0, ["source_record_id"]))

    # 2) By PAN / GSTIN exact.
    if pan:
        pan_u = pan.strip().upper()
        for u in db.execute(select(UBID).where(UBID.anchor_value == pan_u)).scalars():
            results.append(_entry(u, 1.0, ["pan"]))
    if gstin:
        gst_u = gstin.strip().upper()
        for u in db.execute(select(UBID).where(UBID.anchor_value == gst_u)).scalars():
            results.append(_entry(u, 1.0, ["gstin"]))

    # 3) Fuzzy on name + pin.
    if name:
        norm = normalize_text(name)
        stmt = select(UBID)
        if pin:
            stmt = stmt.where(UBID.pin == pin)
        all_ubids = list(db.execute(stmt).scalars())
        scored: List[Dict[str, Any]] = []
        for u in all_ubids:
            sim = fuzz.token_set_ratio(norm, u.canonical_name or "") / 100.0
            if sim >= 0.6:
                scored.append(
                    _entry(u, round(sim, 3), ["name"] + (["pin"] if pin else []))
                )
        scored.sort(key=lambda r: r["confidence"], reverse=True)
        results.extend(scored[:10])

    # Deduplicate keeping highest confidence.
    seen: Dict[str, Dict[str, Any]] = {}
    for r in results:
        uid = r["id"]
        if uid not in seen or r["confidence"] > seen[uid]["confidence"]:
            seen[uid] = r
    items = sorted(seen.values(), key=lambda r: r["confidence"], reverse=True)
    return {"items": items}


@router.get("/{ubid_id}", response_model=UBIDDetailOut)
def get_ubid(ubid_id: str, db: Session = Depends(get_db)) -> UBIDDetailOut:
    u = db.get(UBID, ubid_id)
    if not u:
        raise HTTPException(404, "UBID not found")
    base = ubid_to_dict(u)

    source_records = [source_record_to_dict(r) for r in u.source_records]
    events = sorted(
        [event_to_dict(e) for e in u.events],
        key=lambda e: e["timestamp"] or "",
        reverse=True,
    )[:50]

    # Build linkage evidence from match candidates.
    cands = list(
        db.execute(
            select(MatchCandidate).where(MatchCandidate.ubid_id == ubid_id)
        ).scalars()
    )
    linkage_evidence = []
    for c in cands:
        try:
            feats = json.loads(c.features_json)
        except Exception:
            feats = {}
        linkage_evidence.append(
            {
                "candidate_id": c.id,
                "source_record_id": c.source_record_id,
                "confidence": c.confidence,
                "suggested_action": c.suggested_action,
                "status": c.status,
                "features": feats,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
        )

    return UBIDDetailOut(
        **base,
        linked_records=source_records,
        events=events,
        linkage_evidence=linkage_evidence,
    )


@router.post("/{ubid_id}/unmerge/{source_record_id}", response_model=UBIDOut)
def unmerge(
    ubid_id: str,
    source_record_id: str,
    payload: UnmergeIn = UnmergeIn(),
    db: Session = Depends(get_db),
) -> UBIDOut:
    try:
        new_ubid = unmerge_record(
            db,
            ubid_id,
            source_record_id,
            actor=payload.reviewer_id,
            reason=payload.reason,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    db.commit()
    db.refresh(new_ubid)
    return UBIDOut(**ubid_to_dict(new_ubid))
