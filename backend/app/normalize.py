from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, List, Optional

PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
PIN_RE = re.compile(r"^[0-9]{6}$")

_ABBREV: Dict[str, str] = {
    "PVT.": "PRIVATE",
    "PVT": "PRIVATE",
    "LTD.": "LIMITED",
    "LTD": "LIMITED",
    "LLP.": "LLP",
    "CO.": "COMPANY",
    "CO": "COMPANY",
    "&": "AND",
    "RD.": "ROAD",
    "RD": "ROAD",
    "ST.": "STREET",
    "ST": "STREET",
    "BLDG.": "BUILDING",
    "BLDG": "BUILDING",
    "NGR": "NAGAR",
    "NGR.": "NAGAR",
    "APT.": "APARTMENT",
    "APT": "APARTMENT",
    "OPP.": "OPPOSITE",
    "OPP": "OPPOSITE",
    "NR.": "NEAR",
    "NR": "NEAR",
    "CROSS": "CROSS",
    "MAIN": "MAIN",
}


def normalize_text(s: Optional[str]) -> str:
    """Uppercase, strip, collapse whitespace, NFKC, expand common abbreviations."""
    if not s:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = s.strip().upper()
    s = re.sub(r"\s+", " ", s)
    # Tokenize and expand abbreviations.
    tokens = re.split(r"(\s+|,)", s)
    out_tokens: List[str] = []
    for t in tokens:
        if not t or t.isspace() or t == ",":
            out_tokens.append(t)
            continue
        stripped = t.rstrip(".")
        if stripped in _ABBREV:
            out_tokens.append(_ABBREV[stripped])
        elif t in _ABBREV:
            out_tokens.append(_ABBREV[t])
        else:
            out_tokens.append(t)
    out = "".join(out_tokens)
    # Remove trailing punctuation noise and re-collapse.
    out = re.sub(r"\s+,", ",", out)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def validate_pan(p: Optional[str]) -> bool:
    if not p:
        return False
    return bool(PAN_RE.match(p.strip().upper()))


def validate_gstin(g: Optional[str]) -> bool:
    if not g:
        return False
    return bool(GSTIN_RE.match(g.strip().upper()))


def validate_pin(p: Optional[str]) -> bool:
    if not p:
        return False
    return bool(PIN_RE.match(str(p).strip()))


def data_quality_flags(record: Dict[str, Any]) -> List[str]:
    """Return a list of issue codes for an ingest row / record."""
    flags: List[str] = []

    name = (record.get("name") or record.get("raw_name") or "").strip()
    if not name:
        flags.append("MISSING_NAME")

    if not record.get("address"):
        flags.append("MISSING_ADDRESS")

    pin = record.get("pin")
    if not pin:
        flags.append("MISSING_PIN")
    elif not validate_pin(pin):
        flags.append("INVALID_PIN")

    pan = record.get("pan")
    if not pan:
        flags.append("MISSING_PAN")
    elif not validate_pan(pan):
        flags.append("INVALID_PAN")

    gstin = record.get("gstin")
    if gstin and not validate_gstin(gstin):
        flags.append("INVALID_GSTIN")

    if not record.get("sector_code"):
        flags.append("MISSING_SECTOR")

    return flags
