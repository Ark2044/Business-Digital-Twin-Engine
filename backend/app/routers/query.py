from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import (
    Event,
    MatchCandidate,
    SourceRecord,
    UBID,
    UnmatchedEvent,
)
from ..normalize import validate_gstin, validate_pan
from ..schemas import AnalyticsSummary, Paginated, QueryFilter
from ..serialization import ubid_to_dict

router = APIRouter(tags=["query"])


@router.post("/query", response_model=Paginated)
def run_query(payload: QueryFilter, db: Session = Depends(get_db)) -> Paginated:
    stmt = select(UBID)
    if payload.status:
        stmt = stmt.where(UBID.status == payload.status.upper())
    if payload.pin:
        stmt = stmt.where(UBID.pin == payload.pin)
    if payload.district:
        stmt = stmt.where(UBID.district == payload.district)
    if payload.sector:
        stmt = stmt.where(UBID.sector_code == payload.sector)

    # Restrict by source_system: UBIDs that have at least one such SourceRecord.
    if payload.source_system:
        sub = (
            select(SourceRecord.ubid_id)
            .where(SourceRecord.source_system == payload.source_system)
            .where(SourceRecord.ubid_id.is_not(None))
        )
        stmt = stmt.where(UBID.id.in_(sub))

    all_ubids = list(db.execute(stmt).scalars())

    # Post-filter on event-based conditions.
    cutoff = None
    if payload.no_inspection_within_months:
        cutoff = datetime.utcnow() - timedelta(days=int(30.44 * payload.no_inspection_within_months))
    before = payload.last_inspection_before

    filtered: List[UBID] = []
    meta_map: Dict[str, Dict[str, Any]] = {}
    for u in all_ubids:
        events = list(
            db.execute(
                select(Event)
                .where(Event.ubid_id == u.id)
                .order_by(Event.timestamp.desc())
            ).scalars()
        )
        last_inspection = next((e.timestamp for e in events if e.event_type == "INSPECTION"), None)
        last_renewal = next(
            (e.timestamp for e in events if e.event_type in ("RENEWAL", "REGISTRATION")),
            None,
        )

        if cutoff is not None:
            if last_inspection and last_inspection >= cutoff:
                continue  # has inspection too recent
        if before is not None:
            if not last_inspection or last_inspection >= before:
                continue

        filtered.append(u)
        source_systems = sorted(
            {r.source_system for r in u.source_records if r.source_system}
        )
        meta_map[u.id] = {
            "last_inspection": last_inspection.isoformat() if last_inspection else None,
            "last_renewal": last_renewal.isoformat() if last_renewal else None,
            "event_count": len(events),
            "source_systems": source_systems,
        }

    total = len(filtered)
    start = (payload.page - 1) * payload.page_size
    end = start + payload.page_size
    page_rows = filtered[start:end]
    items = []
    for u in page_rows:
        meta = meta_map[u.id]
        item = ubid_to_dict(u)  # flat UBIDSummary shape
        item["last_inspection"] = meta["last_inspection"]
        item["last_renewal"] = meta["last_renewal"]
        item["event_count"] = meta["event_count"]
        item["source_systems"] = meta["source_systems"]
        items.append(item)
    return Paginated(items=items, total=total, page=payload.page, page_size=payload.page_size)


@router.get("/analytics/summary", response_model=AnalyticsSummary)
def analytics_summary(db: Session = Depends(get_db)) -> AnalyticsSummary:
    ubids = list(db.execute(select(UBID)).scalars())
    total_businesses = len(ubids)

    # ------ totals ------
    total_source_records = int(
        db.execute(select(func.count(SourceRecord.id))).scalar() or 0
    )
    total_events = int(db.execute(select(func.count(Event.id))).scalar() or 0)
    review_linkage_pending = int(
        db.execute(
            select(func.count(MatchCandidate.id)).where(MatchCandidate.status == "PENDING")
        ).scalar()
        or 0
    )
    review_status_pending = int(
        db.execute(
            select(func.count(UBID.id)).where(UBID.status_confidence < 0.8)
        ).scalar()
        or 0
    )
    unmatched_events = int(
        db.execute(
            select(func.count(UnmatchedEvent.id)).where(UnmatchedEvent.resolved.is_(False))
        ).scalar()
        or 0
    )

    totals = {
        "businesses": total_businesses,
        "source_records": total_source_records,
        "events": total_events,
        "review_linkage_pending": review_linkage_pending,
        "review_status_pending": review_status_pending,
        "unmatched_events": unmatched_events,
    }

    # ------ by_status ------
    by_status = dict(Counter(u.status for u in ubids))

    # ------ by_sector / by_district (lists of {key, count} desc) ------
    sec_counter = Counter((u.sector_code or None) for u in ubids)
    by_sector = [
        {"sector_code": k, "count": v}
        for k, v in sorted(sec_counter.items(), key=lambda kv: kv[1], reverse=True)
    ]
    dist_counter = Counter((u.district or None) for u in ubids)
    by_district = [
        {"district": k, "count": v}
        for k, v in sorted(dist_counter.items(), key=lambda kv: kv[1], reverse=True)
    ]

    # ------ cross_department ------
    multi = 0
    single = 0
    for ubid_id, n in db.execute(
        select(SourceRecord.ubid_id, func.count(distinct(SourceRecord.source_system)))
        .where(SourceRecord.ubid_id.is_not(None))
        .group_by(SourceRecord.ubid_id)
    ).all():
        if (n or 0) >= 2:
            multi += 1
        elif (n or 0) == 1:
            single += 1
    cross_department = {"multi_department": multi, "single_department": single}

    # ------ thresholds ------
    thresholds = {
        "auto_link": float(settings.AUTO_LINK_THRESHOLD),
        "review_low": float(settings.REVIEW_LOW),
        "active_window_months": float(settings.ACTIVE_WINDOW_MONTHS),
        "dormant_window_months": float(settings.DORMANT_WINDOW_MONTHS),
    }

    # ------ data_quality (aggregate across all source records) ------
    all_records = list(db.execute(select(SourceRecord)).scalars())
    dq = {
        "invalid_pan": sum(1 for r in all_records if r.pan and not validate_pan(r.pan)),
        "invalid_gstin": sum(1 for r in all_records if r.gstin and not validate_gstin(r.gstin)),
        "missing_pan": sum(1 for r in all_records if not r.pan),
        "missing_gstin": sum(1 for r in all_records if not r.gstin),
        "missing_address": sum(1 for r in all_records if not r.address),
        "missing_pin": sum(1 for r in all_records if not r.pin),
    }

    # ------ status_trend_12m: UBIDs created by month × current status ------
    now = datetime.utcnow()
    months: List[str] = []
    first = now.replace(day=1)
    # Walk back 11 months to build [oldest, ..., current].
    for i in range(11, -1, -1):
        m = first
        for _ in range(i):
            prev_month = (m.replace(day=1) - timedelta(days=1)).replace(day=1)
            m = prev_month
        months.append(f"{m.year}-{m.month:02d}")

    trend_map: Dict[str, Dict[str, int]] = {
        m: {"active": 0, "dormant": 0, "closed": 0} for m in months
    }
    for u in ubids:
        if not u.created_at:
            continue
        key = f"{u.created_at.year}-{u.created_at.month:02d}"
        if key not in trend_map:
            continue
        bucket = (u.status or "ACTIVE").lower()
        if bucket in trend_map[key]:
            trend_map[key][bucket] += 1
    status_trend_12m = [
        {"month": m, **trend_map[m]} for m in months
    ]

    return AnalyticsSummary(
        totals=totals,
        by_status=by_status,
        by_sector=by_sector,
        by_district=by_district,
        cross_department=cross_department,
        thresholds=thresholds,
        data_quality=dq,
        status_trend_12m=status_trend_12m,
    )
