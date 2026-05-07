"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileJson,
  FileUp,
  Gauge,
  Upload,
} from "lucide-react";
import { Card } from "@/components/Card";
import { DataTable, type Column } from "@/components/DataTable";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { api, type IngestSummary, type QualityMetrics } from "@/lib/api";

const SOURCE_SYSTEMS = [
  "SHOPS_ESTABLISHMENTS",
  "FACTORIES",
  "LABOUR",
  "KSPCB",
] as const;

const SAMPLE_ROWS = JSON.stringify(
  [
    {
      source_record_id: "SHO-99901",
      name: "Demo Textiles Pvt Ltd",
      address: "#42, MG Road, Bengaluru",
      pin: "560001",
      district: "Bengaluru Urban",
      pan: "ABCDE1234F",
      gstin: "29ABCDE1234F1Z5",
      sector_code: "C13",
      legal_form: "PRIVATE LIMITED",
    },
  ],
  null,
  2,
);

type Tab = "batch" | "csv" | "quality";

export default function IngestionPage() {
  const [tab, setTab] = useState<Tab>("batch");
  const [sourceSystem, setSourceSystem] = useState<string>(SOURCE_SYSTEMS[0]);
  const [rowsJson, setRowsJson] = useState<string>(SAMPLE_ROWS);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestSummary | null>(null);

  const [quality, setQuality] = useState<QualityMetrics | null>(null);
  const [qualityError, setQualityError] = useState<string | null>(null);
  const [qualityLoading, setQualityLoading] = useState(false);

  useEffect(() => {
    if (tab !== "quality") return;
    setQualityLoading(true);
    api
      .ingestQuality()
      .then((q) => {
        setQuality(q);
        setQualityError(null);
      })
      .catch((e: unknown) =>
        setQualityError(e instanceof Error ? e.message : String(e)),
      )
      .finally(() => setQualityLoading(false));
  }, [tab]);

  async function submitBatch() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const rows = JSON.parse(rowsJson);
      if (!Array.isArray(rows)) throw new Error("JSON must be an array of row objects.");
      const r = await api.ingestBatch({ source_system: sourceSystem, rows });
      setResult(r);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitCsv() {
    if (!file) {
      setError("Please select a CSV file first.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.ingestCsv(file, sourceSystem);
      setResult(r);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const qualityColumns: Column<QualityMetrics["by_source"][number]>[] = [
    { key: "source_system", header: "Source" },
    { key: "total", header: "Records", align: "right" },
    { key: "missing_pan", header: "Missing PAN", align: "right" },
    { key: "missing_gstin", header: "Missing GSTIN", align: "right" },
    { key: "invalid_pan", header: "Invalid PAN", align: "right" },
    { key: "invalid_gstin", header: "Invalid GSTIN", align: "right" },
    { key: "missing_address", header: "Missing Addr", align: "right" },
    { key: "missing_pin", header: "Missing PIN", align: "right" },
    { key: "duplicates", header: "Duplicates", align: "right" },
  ];

  return (
    <>
      <PageHeader
        title="Data Ingestion"
        subtitle="Ingest records from the four departments and monitor data quality."
      />

      <div className="mb-4 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        <TabButton active={tab === "batch"} onClick={() => setTab("batch")} icon={FileJson}>
          Batch JSON
        </TabButton>
        <TabButton active={tab === "csv"} onClick={() => setTab("csv")} icon={FileUp}>
          CSV Upload
        </TabButton>
        <TabButton active={tab === "quality"} onClick={() => setTab("quality")} icon={Gauge}>
          Data Quality
        </TabButton>
      </div>

      {(tab === "batch" || tab === "csv") && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2" title={tab === "batch" ? "Batch JSON" : "CSV Upload"}>
            <div className="grid gap-4">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Source system
                </span>
                <select
                  value={sourceSystem}
                  onChange={(e) => setSourceSystem(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                >
                  {SOURCE_SYSTEMS.map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>

              {tab === "batch" ? (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    Rows (JSON array)
                  </span>
                  <textarea
                    value={rowsJson}
                    onChange={(e) => setRowsJson(e.target.value)}
                    rows={14}
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                  />
                </label>
              ) : (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">
                    CSV File
                  </span>
                  <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
                    <Upload className="h-5 w-5 text-slate-400" />
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Columns expected: source_record_id, name, address, pin, district,
                    pan, gstin, sector_code, legal_form.
                  </p>
                </label>
              )}

              <div className="flex items-center gap-3">
                <button
                  onClick={tab === "batch" ? submitBatch : submitCsv}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  {busy ? "Ingesting…" : "Ingest"}
                </button>
                {error && (
                  <span className="text-xs text-rose-600">Error: {error}</span>
                )}
              </div>
            </div>
          </Card>

          <Card title="Result" subtitle="Outcome of the last ingestion">
            {!result ? (
              <p className="text-sm text-slate-500">No ingestion yet.</p>
            ) : (
              <div className="space-y-3">
                <StatCard
                  label="Ingested"
                  value={result.ingested}
                  icon={Database}
                  tone="brand"
                />
                <StatCard
                  label="Auto-linked"
                  value={result.auto_linked}
                  icon={CheckCircle2}
                  tone="emerald"
                />
                <StatCard
                  label="Queued for review"
                  value={result.queued_for_review}
                  tone="amber"
                />
                <StatCard
                  label="New UBIDs"
                  value={result.new_ubids}
                  tone="brand"
                />
                <StatCard
                  label="DQ issues"
                  value={result.dq_issues}
                  tone="rose"
                />
                {result.errors && result.errors.length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    <div className="mb-1 font-semibold">Errors:</div>
                    <ul className="list-inside list-disc space-y-0.5">
                      {result.errors.slice(0, 8).map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "quality" && (
        <>
          {qualityError ? (
            <ErrorCard message={qualityError} />
          ) : (
            <DataTable
              columns={qualityColumns}
              rows={quality?.by_source ?? []}
              loading={qualityLoading}
              rowKey={(r) => r.source_system}
            />
          )}
        </>
      )}
    </>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Upload;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition " +
        (active
          ? "bg-brand-50 text-brand-700"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")
      }
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}
