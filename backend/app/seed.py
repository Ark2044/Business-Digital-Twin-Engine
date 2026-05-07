from __future__ import annotations

import json
import random
import string
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from faker import Faker
from sqlalchemy import select
from sqlalchemy.orm import Session

from .activity import apply_classification
from .audit import write_audit
from .db import Base, SessionLocal, engine
from .models import (
    AuditLog,
    Event,
    MatchCandidate,
    ReviewDecision,
    SourceRecord,
    UBID,
    UnmatchedEvent,
)
from .normalize import data_quality_flags, normalize_text
from .ubid import resolve_and_link

fake = Faker("en_IN")
Faker.seed(42)
random.seed(42)

# -------------------------------------------------------------------------
# Static pools
# -------------------------------------------------------------------------
DISTRICTS = [
    ("Bengaluru Urban", ["560001", "560002", "560020", "560058", "560076", "560100"]),
    ("Bengaluru Rural", ["562110", "562114", "562122"]),
    ("Mysuru", ["570001", "570008", "570017"]),
    ("Mangaluru", ["575001", "575003"]),
    ("Hubballi", ["580020", "580023"]),
    ("Belagavi", ["590001", "590006"]),
    ("Tumakuru", ["572101"]),
]

SECTORS = [
    "C10",  # Food manufacturing
    "C13",  # Textiles
    "C20",  # Chemicals
    "C26",  # Electronics
    "G47",  # Retail
    "I55",  # Hotels
    "J62",  # IT Services
    "C25",  # Metal products
    "C29",  # Motor vehicles
    "F41",  # Construction
]

LEGAL_FORMS = [
    "PRIVATE LIMITED",
    "PARTNERSHIP",
    "PROPRIETORSHIP",
    "LLP",
    "PUBLIC LIMITED",
]

SUFFIXES = ["PRIVATE LIMITED", "PVT LTD", "PVT. LTD.", "LLP", "& CO", "AND SONS", ""]

NAME_PREFIXES = [
    "Shree", "Sri", "Karnataka", "Bangalore", "Mysore", "Shiva", "Ganesh",
    "Raj", "Prime", "Apex", "Global", "United", "Indian", "Green",
    "Sunrise", "Summit", "Nova", "Elite", "Crystal", "Pinnacle",
]

NAME_ROOTS = [
    "Textiles", "Engineering", "Industries", "Enterprises", "Foods",
    "Chemicals", "Electronics", "Traders", "Systems", "Motors",
    "Constructions", "Impex", "Mills", "Works", "Tech",
]

STREETS = [
    "M.G. Road", "MG Rd", "MG Road",
    "Brigade Road", "Brigade Rd",
    "Residency Road", "Residency Rd",
    "Kasturba Road", "Kasturba Rd",
    "Hosur Road", "Hosur Rd",
    "Whitefield Main Road", "Whitefield Main Rd",
    "Bannerghatta Road", "Bannerghatta Rd",
]


# -------------------------------------------------------------------------
# Helpers
# -------------------------------------------------------------------------
def _rand_pan() -> str:
    return (
        "".join(random.choices(string.ascii_uppercase, k=5))
        + "".join(random.choices(string.digits, k=4))
        + random.choice(string.ascii_uppercase)
    )


def _rand_gstin(pan: Optional[str] = None) -> str:
    state = "29"  # Karnataka
    pan_part = pan or (
        "".join(random.choices(string.ascii_uppercase, k=5))
        + "".join(random.choices(string.digits, k=4))
        + random.choice(string.ascii_uppercase)
    )
    entity_no = random.choice("123456789")
    checksum = random.choice(string.ascii_uppercase + string.digits)
    return f"{state}{pan_part}{entity_no}Z{checksum}"


def _rand_cin() -> str:
    return f"U{random.randint(10000, 99999)}KA{random.randint(1990, 2023)}PTC{random.randint(100000, 999999)}"


def _rand_udyam() -> str:
    return f"UDYAM-KA-{random.randint(1, 30):02d}-{random.randint(1000000, 9999999)}"


def _mk_business_name() -> str:
    prefix = random.choice(NAME_PREFIXES)
    root = random.choice(NAME_ROOTS)
    suffix = random.choice(SUFFIXES)
    parts = [prefix, root, suffix] if suffix else [prefix, root]
    return " ".join(parts).strip()


def _mutate_name(name: str, intensity: int = 1) -> str:
    """Introduce minor variations to simulate cross-department inconsistencies."""
    out = name
    if intensity == 0:
        return out
    mutations = [
        lambda s: s.replace("PRIVATE LIMITED", "PVT LTD"),
        lambda s: s.replace("PVT LTD", "PVT. LTD."),
        lambda s: s.replace("AND", "&"),
        lambda s: s.replace("& CO", "AND CO"),
        lambda s: s + ".",
        lambda s: s.upper(),
        lambda s: s.title(),
        lambda s: s.replace("  ", " "),
    ]
    for _ in range(intensity):
        out = random.choice(mutations)(out)
    return out


def _mk_address(pin: str) -> str:
    no = random.randint(1, 400)
    street = random.choice(STREETS)
    area = random.choice(["Indiranagar", "Koramangala", "Jayanagar", "HSR Layout",
                          "BTM Layout", "Malleshwaram", "Rajajinagar", "Whitefield"])
    return f"#{no}, {street}, {area}, Bengaluru - {pin}"


def _mutate_address(addr: str) -> str:
    reps = [
        ("Road", "Rd"),
        ("Rd", "Road"),
        ("Street", "St"),
        ("Nagar", "Ngr"),
        ("Building", "Bldg"),
        ("Opposite", "Opp."),
        (", Bengaluru", ", Bangalore"),
    ]
    for _ in range(random.randint(0, 2)):
        old, new = random.choice(reps)
        if old in addr:
            addr = addr.replace(old, new, 1)
    return addr


# -------------------------------------------------------------------------
# Core seed
# -------------------------------------------------------------------------
def _wipe(session: Session) -> None:
    # Order matters for FKs.
    for table in (
        UnmatchedEvent,
        Event,
        MatchCandidate,
        ReviewDecision,
        AuditLog,
        SourceRecord,
        UBID,
    ):
        session.query(table).delete()
    session.commit()


def _make_source_record(
    business: Dict[str, Any],
    source_system: str,
    seq: int,
) -> SourceRecord:
    # Decide which fields to include (vary by department).
    include_pan = True
    include_gstin = True
    include_cin = False
    include_udyam = False

    if source_system == "SHOPS_ESTABLISHMENTS":
        include_gstin = random.random() > 0.3
        include_pan = random.random() > 0.15
    elif source_system == "FACTORIES":
        include_udyam = True
        include_pan = random.random() > 0.05
    elif source_system == "LABOUR":
        include_pan = random.random() > 0.4
        include_gstin = random.random() > 0.5
    elif source_system == "KSPCB":
        include_cin = business.get("legal_form") in ("PRIVATE LIMITED", "PUBLIC LIMITED")
        include_pan = random.random() > 0.2

    name = _mutate_name(business["name"], intensity=random.randint(0, 2))
    addr = _mutate_address(business["address"])
    normalized = normalize_text(name)

    # Occasionally inject a bad PAN to drive DQ flags.
    pan_val = business.get("pan") if include_pan else None
    if pan_val and random.random() < 0.05:
        pan_val = pan_val[:-1] + "0"  # break last-char alpha requirement

    record = SourceRecord(
        source_system=source_system,
        source_record_id=f"{source_system[:3]}-{seq:05d}",
        raw_name=name,
        normalized_name=normalized,
        address=addr,
        pin=business.get("pin"),
        district=business.get("district"),
        pan=pan_val,
        gstin=business.get("gstin") if include_gstin else None,
        cin=_rand_cin() if include_cin else None,
        udyam=_rand_udyam() if include_udyam else None,
        sector_code=business.get("sector_code") if random.random() > 0.15 else random.choice(SECTORS),
        legal_form=business.get("legal_form"),
    )
    dq = data_quality_flags(
        {
            "name": record.raw_name,
            "address": record.address,
            "pin": record.pin,
            "pan": record.pan,
            "gstin": record.gstin,
            "sector_code": record.sector_code,
        }
    )
    record.data_quality_flags = json.dumps(dq)
    return record


def _make_events(
    session: Session,
    ubid_id: str,
    source_records: List[SourceRecord],
    profile: str,
) -> List[Event]:
    """profile: 'active', 'dormant', 'closed'."""
    events: List[Event] = []
    now = datetime.utcnow()

    # Registration 3-5 years ago, issued by the "oldest" source system.
    reg_time = now - timedelta(days=random.randint(365 * 3, 365 * 5))
    first_src = source_records[0]
    events.append(
        Event(
            source_system=first_src.source_system,
            source_record_id=first_src.source_record_id,
            ubid_id=ubid_id,
            timestamp=reg_time,
            event_type="REGISTRATION",
            amount=None,
            metadata_json=json.dumps({"certificate": f"CERT-{random.randint(1000, 9999)}"}),
        )
    )

    if profile == "active":
        # Renewals yearly.
        for i in range(1, random.randint(3, 5)):
            events.append(
                Event(
                    source_system=first_src.source_system,
                    source_record_id=first_src.source_record_id,
                    ubid_id=ubid_id,
                    timestamp=reg_time + timedelta(days=365 * i + random.randint(-20, 20)),
                    event_type="RENEWAL",
                    metadata_json=json.dumps({"year": (reg_time + timedelta(days=365 * i)).year}),
                )
            )
        # Recent inspections.
        for _ in range(random.randint(1, 3)):
            days_ago = random.randint(30, 540)
            src = random.choice(source_records)
            events.append(
                Event(
                    source_system=src.source_system,
                    source_record_id=src.source_record_id,
                    ubid_id=ubid_id,
                    timestamp=now - timedelta(days=days_ago),
                    event_type="INSPECTION",
                    metadata_json=json.dumps({"result": random.choice(["PASS", "PASS", "MINOR_ISSUES"])}),
                )
            )
        # Utility readings.
        for _ in range(random.randint(3, 6)):
            days_ago = random.randint(5, 365)
            events.append(
                Event(
                    source_system="KSPCB",
                    source_record_id=source_records[0].source_record_id,
                    ubid_id=ubid_id,
                    timestamp=now - timedelta(days=days_ago),
                    event_type="UTILITY",
                    amount=round(random.uniform(80, 4000), 2),
                    metadata_json=json.dumps({"meter": "ELEC"}),
                )
            )
        # Filings.
        for _ in range(random.randint(1, 3)):
            days_ago = random.randint(30, 500)
            events.append(
                Event(
                    source_system="LABOUR",
                    source_record_id=source_records[0].source_record_id,
                    ubid_id=ubid_id,
                    timestamp=now - timedelta(days=days_ago),
                    event_type="FILING",
                    metadata_json=json.dumps({"form": "ESI/PF"}),
                )
            )

    elif profile == "dormant":
        # Push registration far enough back that even renewals are older
        # than DORMANT_WINDOW_MONTHS, so the classifier actually labels DORMANT.
        reg_time = now - timedelta(days=random.randint(365 * 5, 365 * 7))
        # Replace the REGISTRATION event we already appended above with one at
        # this older timestamp.
        if events:
            events[0].timestamp = reg_time
        min_age_days = 30 * 28  # > DORMANT_WINDOW_MONTHS (24 months) with margin
        for i in range(1, 4):
            renewal_time = reg_time + timedelta(days=365 * i)
            if renewal_time > now - timedelta(days=min_age_days):
                break
            events.append(
                Event(
                    source_system=first_src.source_system,
                    source_record_id=first_src.source_record_id,
                    ubid_id=ubid_id,
                    timestamp=renewal_time,
                    event_type="RENEWAL",
                )
            )
        # Some old inspection, well outside the active window.
        events.append(
            Event(
                source_system="LABOUR",
                source_record_id=first_src.source_record_id,
                ubid_id=ubid_id,
                timestamp=now - timedelta(days=random.randint(900, 1500)),
                event_type="INSPECTION",
                metadata_json=json.dumps({"result": "PASS"}),
            )
        )

    elif profile == "closed":
        # Some history then closure.
        for i in range(1, 3):
            events.append(
                Event(
                    source_system=first_src.source_system,
                    source_record_id=first_src.source_record_id,
                    ubid_id=ubid_id,
                    timestamp=reg_time + timedelta(days=365 * i),
                    event_type="RENEWAL",
                )
            )
        closure_time = now - timedelta(days=random.randint(30, 800))
        events.append(
            Event(
                source_system=random.choice([s.source_system for s in source_records]),
                source_record_id=first_src.source_record_id,
                ubid_id=ubid_id,
                timestamp=closure_time,
                event_type="CLOSURE",
                metadata_json=json.dumps({"reason": random.choice(["VOLUNTARY", "LICENCE_CANCELLED", "MERGED"])}),
            )
        )
        # 20% of closed get a weird conflicting utility post-closure.
        if random.random() < 0.2:
            events.append(
                Event(
                    source_system="KSPCB",
                    source_record_id=first_src.source_record_id,
                    ubid_id=ubid_id,
                    timestamp=closure_time + timedelta(days=random.randint(30, 200)),
                    event_type="UTILITY",
                    amount=round(random.uniform(60, 500), 2),
                    metadata_json=json.dumps({"meter": "ELEC", "note": "post-closure reading"}),
                )
            )

    # Consents for industrial sectors.
    if any(s.sector_code and s.sector_code.startswith("C") for s in source_records):
        events.append(
            Event(
                source_system="KSPCB",
                source_record_id=first_src.source_record_id,
                ubid_id=ubid_id,
                timestamp=reg_time + timedelta(days=random.randint(30, 500)),
                event_type="CONSENT",
                metadata_json=json.dumps({"type": "CFO", "validity_years": 5}),
            )
        )

    session.add_all(events)
    return events


def seed_database(n_businesses: int = 80) -> Dict[str, Any]:
    Base.metadata.create_all(engine)
    session = SessionLocal()
    try:
        _wipe(session)

        businesses: List[Dict[str, Any]] = []
        for _ in range(n_businesses):
            district, pins = random.choice(DISTRICTS)
            pin = random.choice(pins)
            name = _mk_business_name()
            has_pan = random.random() > 0.15
            has_gstin = has_pan and random.random() > 0.25
            pan = _rand_pan() if has_pan else None
            gstin = _rand_gstin(pan[:-1] + "Z" if pan else None) if has_gstin else None
            # Correct GSTIN embeds PAN; simplify by keeping pan-derived string when available.
            if has_gstin and pan:
                gstin = f"29{pan}{random.choice('123456789')}Z{random.choice(string.ascii_uppercase + string.digits)}"
            businesses.append(
                {
                    "name": name,
                    "address": _mk_address(pin),
                    "pin": pin,
                    "district": district,
                    "pan": pan,
                    "gstin": gstin,
                    "sector_code": random.choice(SECTORS),
                    "legal_form": random.choice(LEGAL_FORMS),
                }
            )

        profiles: List[str] = []
        for i in range(n_businesses):
            r = random.random()
            if r < 0.10:
                profiles.append("closed")
            elif r < 0.25:
                profiles.append("dormant")
            else:
                profiles.append("active")

        # Ingest source records across 1-4 departments with variations.
        seq_counters: Dict[str, int] = {
            "SHOPS_ESTABLISHMENTS": 0,
            "FACTORIES": 0,
            "LABOUR": 0,
            "KSPCB": 0,
        }

        ingest_summary = {
            "AUTO_LINKED": 0,
            "QUEUED_REVIEW": 0,
            "NEW_UBID": 0,
        }

        biz_to_records: List[List[SourceRecord]] = []
        for b in businesses:
            n_depts = random.choices([1, 2, 3, 4], weights=[1, 3, 4, 2])[0]
            depts = random.sample(
                ["SHOPS_ESTABLISHMENTS", "FACTORIES", "LABOUR", "KSPCB"], n_depts
            )
            records: List[SourceRecord] = []
            for dept in depts:
                seq_counters[dept] += 1
                rec = _make_source_record(b, dept, seq_counters[dept])
                session.add(rec)
                session.flush()  # get rec.id
                outcome, ubid, _ = resolve_and_link(session, rec, actor="algorithm")
                ingest_summary[outcome] = ingest_summary.get(outcome, 0) + 1
                records.append(rec)
            biz_to_records.append(records)

        session.flush()

        # Generate events based on profiles.
        for i, b in enumerate(businesses):
            records = biz_to_records[i]
            if not records:
                continue
            # Use the UBID of the first linked record as canonical for the business.
            attached = next((r for r in records if r.ubid_id), None)
            if not attached:
                continue
            _make_events(session, attached.ubid_id, records, profiles[i])

        session.flush()

        # Classify every UBID.
        status_counts = {"ACTIVE": 0, "DORMANT": 0, "CLOSED": 0}
        for ubid in session.execute(select(UBID)).scalars().all():
            res = apply_classification(session, ubid.id)
            if res:
                status_counts[res.status] = status_counts.get(res.status, 0) + 1

        # Create a few deliberate unmatched events — events whose source_record_id
        # doesn't exist in any ingested source record.
        for i in range(6):
            e = Event(
                source_system=random.choice(["SHOPS_ESTABLISHMENTS", "FACTORIES", "LABOUR", "KSPCB"]),
                source_record_id=f"UNKNOWN-{i:04d}",
                ubid_id=None,
                timestamp=datetime.utcnow() - timedelta(days=random.randint(1, 200)),
                event_type=random.choice(["INSPECTION", "UTILITY", "FILING"]),
                amount=random.uniform(50, 500) if i % 2 == 0 else None,
                metadata_json=json.dumps({"note": "synthetic unmatched"}),
            )
            session.add(e)
            session.flush()
            session.add(
                UnmatchedEvent(
                    event_id=e.id,
                    reason="No matching source_record_id across any department",
                )
            )

        write_audit(
            session,
            actor="system",
            action="SEED",
            entity_type="System",
            entity_id="seed",
            details={
                "businesses": n_businesses,
                "ingest": ingest_summary,
                "statuses": status_counts,
            },
        )
        session.commit()
        return {
            "businesses": n_businesses,
            "ingest": ingest_summary,
            "statuses": status_counts,
        }
    finally:
        session.close()


def seed_if_empty() -> Optional[Dict[str, Any]]:
    Base.metadata.create_all(engine)
    session = SessionLocal()
    try:
        total = session.execute(select(UBID)).first()
        if total:
            return None
    finally:
        session.close()
    return seed_database()
