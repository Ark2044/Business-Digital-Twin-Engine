# BDTE Backend

FastAPI + SQLite + SQLAlchemy service for the Business Digital Twin Engine.

## Quick start

```bash
# From the backend/ directory
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt

uvicorn app.main:app --reload --port 8000
```

Open http://localhost:8000/docs for the auto-generated Swagger UI.

On first start the database is created at `backend/bdte.db` and seeded with ~80 synthetic Karnataka businesses spread across 4 departments (Shops & Establishments, Factories, Labour, KSPCB) with deliberate variations so the entity-resolution, review-queue and activity-classification flows all have real data to display.

## Admin

- `POST /api/admin/reseed` — wipe and regenerate synthetic data.

## Key endpoints

| Route | Purpose |
|-------|---------|
| `POST /api/ingest/batch` | Ingest JSON rows for a source system |
| `POST /api/ingest/csv`   | Ingest a CSV file |
| `GET  /api/ingest/quality` | Data-quality metrics per source |
| `GET  /api/ubid` | List UBIDs with filters |
| `GET  /api/ubid/search` | Search by PAN/GSTIN/name/PIN/source record |
| `GET  /api/ubid/{id}` | UBID detail (records, events, linkage evidence) |
| `POST /api/ubid/{id}/unmerge/{rec_id}` | Split a record off a UBID |
| `GET  /api/review/linkage` | Pending match candidates |
| `POST /api/review/linkage/{cid}` | Approve/Reject a merge |
| `GET  /api/review/status` | UBIDs with low-confidence status |
| `POST /api/review/status/{id}` | Override or confirm status |
| `GET  /api/review/unmatched-events` | Unmatched events queue |
| `POST /api/review/unmatched-events/{id}` | Link event to a UBID |
| `GET  /api/review/decisions` | Reviewer decision history |
| `GET  /api/events/ubid/{id}` | Event timeline for a UBID |
| `POST /api/events` | Ingest a single event |
| `POST /api/classify/{id}` | Re-run activity classifier |
| `POST /api/query` | Run complex queries |
| `GET  /api/analytics/summary` | Macro analytics |
| `GET  /api/audit` | Audit-log listing |
