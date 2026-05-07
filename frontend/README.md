# BDTE Frontend

Next.js 14 app (App Router + TypeScript + Tailwind) for the Business Digital Twin Engine.

## Dev

```bash
cp .env.local.example .env.local  # adjust NEXT_PUBLIC_API_BASE if needed
npm install
npm run dev
```

Open http://localhost:3000 — backend is expected at `NEXT_PUBLIC_API_BASE` (default `http://localhost:8000`).

## Pages

- `/` Dashboard
- `/ingestion` Data Ingestion (batch JSON, CSV, data quality)
- `/ubid` UBID Lookup (+ `/ubid/[id]` detail)
- `/entity-resolution` Entity Resolution overview
- `/query` Business Query
- `/audit` Audit Trail
- `/review/linkage` Linkage Review Queue
- `/review/status` Status Review Queue
- `/review/unmatched` Unmatched Events Review
- `/review/decisions` Decision History
