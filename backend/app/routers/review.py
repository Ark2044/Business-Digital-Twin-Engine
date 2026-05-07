from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import write_audit
from ..db import get_db
from ..models import (
    Event,
    MatchCandidate,
    ReviewDecision,
    SourceRecord,
    UBID,
    UnmatchedEvent,
)
from ..schemas import (
    LinkUnmatchedIn,
    Paginated,
    ReviewDecisionIn,
    ReviewDecisionOut,
)
from ..serialization import (
    event_to_dict,
    match_candidate_to_dict,
    source_record_to_dict,
    ubid_to_dict,
    unmatched_event_to_dict,
)
from ..ubid import approve_candidate, reject_candidate

router = APIRouter(prefix="/review", tags=["review"])


# ------------------------------------------------------------------------
# Linkage review queue
# ------------------------------------------------------------------------
@router.get("/linkage", response_model=Paginated)
def list_linkage(
    min_confidence: float = 0.0,
    max_confidence: float = 1.0,
    status: str = "PENDING",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Paginated:
    stmt = (
        select(MatchCandidate)
        .where(MatchCandidate.status == status)
        .where(MatchCandidate.confidence >= min_confidence)
        .where(MatchCandidate.confidence <= max_confidence)
    )
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar() or 0
    rows = list(
        db.execute(
            stmt.order_by(MatchCandidate.confidence.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).scalars()
    )
    items = []
    for c in rows:
        d = match_candidate_to_dict(c)
        src = db.get(SourceRecord, c.source_record_id)
        if src:
            d["source_record"] = source_record_to_dict(src)
        if c.ubid_id:
            u = db.get(UBID, c.ubid_id)
            if u:
                d["ubid"] = ubid_to_dict(u)
        items.append(d)
    return Paginated(items=items, total=int(total), page=page, page_size=page_size)


@router.post("/linkage/{candidate_id}", response_model=ReviewDecisionOut)
def decide_linkage(
    candidate_id: str,
    payload: ReviewDecisionIn,
    db: Session = Depends(get_db),
) -> ReviewDecisionOut:
    cand = db.get(MatchCandidate, candidate_id)
    if not cand:
        raise HTTPException(404, "Candidate not found")
    if cand.status != "PENDING":
        raise HTTPException(400, f"Candidate already {cand.status}")

    decision = payload.decision.upper()
    try:
        if decision in ("APPROVE", "MERGE"):
            approve_candidate(db, cand, reviewer_id=payload.reviewer_id, reason=payload.reason)
        elif decision in ("REJECT",):
            reject_candidate(db, cand, reviewer_id=payload.reviewer_id, reason=payload.reason)
        else:
            raise HTTPException(400, f"Unsupported decision: {decision}")
    except ValueError as e:
        raise HTTPException(400, str(e))

    rd = ReviewDecision(
        task_type="LINKAGE",
        task_ref_id=candidate_id,
        reviewer_id=payload.reviewer_id,
        decision=decision,
        reason=payload.reason,
    )
    db.add(rd)
    db.commit()
    db.refresh(rd)
    return ReviewDecisionOut.model_validate(rd)


# ------------------------------------------------------------------------
# Status review queue
# ------------------------------------------------------------------------
@router.get("/status", response_model=Paginated)
def list_status_reviews(
    max_confidence: float = 0.8,
    status: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Paginated:
    stmt = select(UBID).where(UBID.status_confidence <= max_confidence)
    if status:
        stmt = stmt.where(UBID.status == status.upper())
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar() or 0
    rows = list(
        db.execute(
            stmt.order_by(UBID.status_confidence.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).scalars()
    )
    return Paginated(
        items=[ubid_to_dict(u) for u in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


@router.post("/status/{ubid_id}", response_model=ReviewDecisionOut)
def override_status(
    ubid_id: str,
    payload: ReviewDecisionIn,
    db: Session = Depends(get_db),
) -> ReviewDecisionOut:
    u = db.get(UBID, ubid_id)
    if not u:
        raise HTTPException(404, "UBID not found")
    decision = payload.decision.upper()
    if decision == "OVERRIDE":
        if not payload.override_status:
            raise HTTPException(400, "override_status required for OVERRIDE decision")
        new_status = payload.override_status.upper()
        if new_status not in ("ACTIVE", "DORMANT", "CLOSED"):
            raise HTTPException(400, "Invalid status")
        prev = u.status
        u.status = new_status
        u.status_confidence = 1.0
        u.updated_at = datetime.utcnow()
        write_audit(
            db,
            actor=payload.reviewer_id,
            action="STATUS_OVERRIDE",
            entity_type="UBID",
            entity_id=u.id,
            details={"from": prev, "to": new_status, "reason": payload.reason},
        )
    elif decision == "CONFIRM":
        u.status_confidence = min(1.0, max(u.status_confidence, 0.95))
        write_audit(
            db,
            actor=payload.reviewer_id,
            action="STATUS_CONFIRM",
            entity_type="UBID",
            entity_id=u.id,
            details={"status": u.status, "reason": payload.reason},
        )
    else:
        raise HTTPException(400, f"Unsupported decision: {decision}")

    rd = ReviewDecision(
        task_type="STATUS",
        task_ref_id=ubid_id,
        reviewer_id=payload.reviewer_id,
        decision=decision,
        reason=payload.reason,
    )
    db.add(rd)
    db.commit()
    db.refresh(rd)
    return ReviewDecisionOut.model_validate(rd)


# ------------------------------------------------------------------------
# Unmatched events queue
# ------------------------------------------------------------------------
@router.get("/unmatched-events", response_model=Paginated)
def list_unmatched(
    resolved: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Paginated:
    stmt = select(UnmatchedEvent).where(UnmatchedEvent.resolved == resolved)
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar() or 0
    rows = list(
        db.execute(
            stmt.order_by(UnmatchedEvent.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).scalars()
    )
    items = []
    for ue in rows:
        d = unmatched_event_to_dict(ue)
        ev = db.get(Event, ue.event_id)
        if ev:
            d["event"] = event_to_dict(ev)
        items.append(d)
    return Paginated(items=items, total=int(total), page=page, page_size=page_size)


@router.post("/unmatched-events/{event_id}/link", response_model=ReviewDecisionOut)
def link_unmatched(
    event_id: str,
    payload: LinkUnmatchedIn,
    db: Session = Depends(get_db),
) -> ReviewDecisionOut:
    # event_id here is the Event.id (frontend passes target.event.id).
    ue = db.execute(
        select(UnmatchedEvent).where(UnmatchedEvent.event_id == event_id)
    ).scalars().first()
    if not ue:
        raise HTTPException(404, "Unmatched event not found")
    if ue.resolved:
        raise HTTPException(400, "Already resolved")
    ubid = db.get(UBID, payload.ubid_id)
    if not ubid:
        raise HTTPException(404, "Target UBID not found")
    event = db.get(Event, ue.event_id)
    if not event:
        raise HTTPException(404, "Underlying event missing")

    event.ubid_id = ubid.id
    ue.resolved = True
    write_audit(
        db,
        actor=payload.reviewer_id,
        action="LINK_UNMATCHED_EVENT",
        entity_type="Event",
        entity_id=event.id,
        details={"ubid_id": ubid.id, "reason": payload.reason},
    )
    rd = ReviewDecision(
        task_type="UNMATCHED_EVENT",
        task_ref_id=ue.id,
        reviewer_id=payload.reviewer_id,
        decision="LINK",
        reason=payload.reason,
    )
    db.add(rd)
    db.commit()
    db.refresh(rd)
    return ReviewDecisionOut.model_validate(rd)


# ------------------------------------------------------------------------
# Decision history
# ------------------------------------------------------------------------
@router.get("/decisions", response_model=Paginated)
def decisions(
    task_type: Optional[str] = None,
    reviewer_id: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> Paginated:
    stmt = select(ReviewDecision)
    if task_type:
        stmt = stmt.where(ReviewDecision.task_type == task_type)
    if reviewer_id:
        stmt = stmt.where(ReviewDecision.reviewer_id == reviewer_id)
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar() or 0
    rows = list(
        db.execute(
            stmt.order_by(ReviewDecision.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).scalars()
    )
    items = [ReviewDecisionOut.model_validate(r).model_dump(mode="json") for r in rows]
    return Paginated(items=items, total=int(total), page=page, page_size=page_size)
