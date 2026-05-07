from __future__ import annotations

import io
import json
from typing import Any, Dict, List

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import write_audit
from ..db import get_db
from ..models import SOURCE_SYSTEMS, SourceRecord
from ..normalize import data_quality_flags, normalize_text, validate_gstin, validate_pan
from ..schemas import DataQualityMetric, IngestRequest, IngestSummary
from ..ubid import resolve_and_link

router = APIRouter(prefix="/ingest", tags=["ingestion"])


def _ingest_rows(
    session: Session,
    source_system: str,
    rows: List[Dict[str, Any]],
    actor: str = "algorithm",
) -> IngestSummary:
    if source_system not in SOURCE_SYSTEMS:
        raise HTTPException(400, f"Unknown source_system '{source_system}'")

    summary = {
        "received": len(rows),
        "ingested": 0,
        "auto_linked": 0,
        "queued_for_review": 0,
        "new_ubids": 0,
        "dq_issues": 0,
    }

    for row in rows:
        dq = data_quality_flags(row)
        if dq:
            summary["dq_issues"] += 1

        record = SourceRecord(
            source_system=source_system,
            source_record_id=str(row.get("source_record_id") or ""),
            raw_name=row.get("name") or "",
            normalized_name=normalize_text(row.get("name")),
            address=row.get("address"),
            pin=str(row["pin"]).strip() if row.get("pin") else None,
            district=row.get("district"),
            pan=(row.get("pan") or None),
            gstin=(row.get("gstin") or None),
            cin=row.get("cin"),
            udyam=row.get("udyam"),
            sector_code=row.get("sector_code"),
            legal_form=row.get("legal_form"),
            data_quality_flags=json.dumps(dq) if dq else None,
        )
        session.add(record)
        session.flush()

        outcome, ubid, _ = resolve_and_link(session, record, actor=actor)
        summary["ingested"] += 1
        if outcome == "AUTO_LINKED":
            summary["auto_linked"] += 1
        elif outcome == "QUEUED_REVIEW":
            summary["queued_for_review"] += 1
        elif outcome == "NEW_UBID":
            summary["new_ubids"] += 1

    write_audit(
        session,
        actor=actor,
        action="INGEST_BATCH",
        entity_type="SourceSystem",
        entity_id=source_system,
        details=dict(summary),
    )
    session.commit()
    return IngestSummary(**summary)


@router.post("/batch", response_model=IngestSummary)
def ingest_batch(payload: IngestRequest, db: Session = Depends(get_db)) -> IngestSummary:
    rows = [r.model_dump() for r in payload.rows]
    return _ingest_rows(db, payload.source_system, rows)


@router.post("/csv", response_model=IngestSummary)
async def ingest_csv(
    source_system: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> IngestSummary:
    content = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(content))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"Could not parse CSV: {exc}") from exc
    df = df.where(pd.notna(df), None)
    rows = df.to_dict(orient="records")
    return _ingest_rows(db, source_system, rows)


@router.get("/quality", response_model=List[DataQualityMetric])
def quality_metrics(db: Session = Depends(get_db)) -> List[DataQualityMetric]:
    out: List[DataQualityMetric] = []
    for src in SOURCE_SYSTEMS:
        records = list(db.execute(select(SourceRecord).where(SourceRecord.source_system == src)).scalars())
        total = len(records)
        missing_pan = sum(1 for r in records if not r.pan)
        missing_gstin = sum(1 for r in records if not r.gstin)
        invalid_pan = sum(1 for r in records if r.pan and not validate_pan(r.pan))
        invalid_gstin = sum(1 for r in records if r.gstin and not validate_gstin(r.gstin))
        missing_address = sum(1 for r in records if not r.address)

        # Count duplicate source_record_ids within this source.
        dup_q = (
            db.execute(
                select(SourceRecord.source_record_id, func.count("*"))
                .where(SourceRecord.source_system == src)
                .group_by(SourceRecord.source_record_id)
                .having(func.count("*") > 1)
            )
            .all()
        )
        duplicates = sum(c for _, c in dup_q)

        out.append(
            DataQualityMetric(
                source_system=src,
                total_records=total,
                missing_pan=missing_pan,
                missing_gstin=missing_gstin,
                invalid_pan=invalid_pan,
                invalid_gstin=invalid_gstin,
                missing_address=missing_address,
                duplicates=duplicates,
            )
        )
    return out
