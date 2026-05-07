"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, Play, Sparkles } from "lucide-react";
import { Card } from "@/components/Card";
import { DataTable, type Column } from "@/components/DataTable";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import {
  api,
  type QueryFilter,
  type StatusValue,
  type UBIDSummary,
} from "@/lib/api";
import { downloadCsv, formatDate, toCsv } from "@/lib/format";

type ResultRow = UBIDSummary & {
  last_inspection?: string | null;
  source_systems?: string[];
};

const STATUSES = ["", "ACTIVE", "DORMANT", "CLOSED"] as const;
const SOURCE_SYSTEMS = ["", "SHOPS_ESTABLISHMENTS", "FACTORIES", "LABOUR", "KSPCB"] as const;

export default function QueryPage() {
  const [status, setStatus] = useState<string>("");
  const [pin, setPin] = useState("");
  const [district, setDistrict] = useState("");
  const [sector, setSector] = useState("");
  const [lastInspectionBefore, setLastInspectionBefore] = useState("");
  const [sourceSystem, setSourceSystem] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [data, setData] = useState<{ items: ResultRow[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function currentFilters(): QueryFilter {
    return {
      status: (status || undefined) as StatusValue | undefined,
      pin: pin || undefined,
      district: district || undefined,
      sector: sector || undefined,
      last_inspection_before: lastInspectionBefore || undefined,
      source_system: sourceSystem || undefined,
      page,
      page_size: pageSize,
    };
  }

  async function run(p: number = page) {
    setLoading(true);
    try {
      const r = await api.runQuery({ ...currentFilters(), page: p });
      setData({ items: r.items as ResultRow[], total: r.total });
      setPage(p);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  function loadExample() {
    setStatus("ACTIVE");
    setSourceSystem("FACTORIES");
    setPin("560058");
    setDistrict("");
    setSector("");
    const d = new Date();
    d.setMonth(d.getMonth() - 18);
    setLastInspectionBefore(d.toISOString().slice(0, 10));
    setPage(1);
  }

  async function exportCsv() {
    if (!data || data.items.length === 0) return;
    const rows = data.items.map((r) => ({
      ubid: r.id,
      name: r.canonical_name,
      status: r.status,
      status_confidence: r.status_confidence,
      anchor: `${r.anchor_type}:${r.anchor_value ?? ""}`,
      pin: r.pin ?? "",
      district: r.district ?? "",
      sector: r.sector_code ?? "",
      legal_form: r.legal_form ?? "",
      last_inspection: r.last_inspection ?? "",
      source_systems: (r.source_systems ?? []).join("|"),
    }));
    downloadCsv(`bdte-query-${Date.now()}.csv`, toCsv(rows));
  }

  const columns: Column<ResultRow>[] = [
    {
      key: "id",
      header: "UBID",
      render: (r) => (
        <Link
          href={`/ubid/${r.id}`}
          className="font-mono text-xs font-medium text-brand-700 hover:underline"
        >
          {r.id}
        </Link>
      ),
    },
    {
      key: "canonical_name",
      header: "Business",
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.canonical_name}</div>
          {r.canonical_address && (
            <div className="text-xs text-slate-500">{r.canonical_address}</div>
          )}
        </div>
      ),
    },
    { key: "district", header: "District", render: (r) => r.district ?? "—" },
    { key: "pin", header: "PIN", render: (r) => r.pin ?? "—" },
    { key: "sector_code", header: "Sector", render: (r) => r.sector_code ?? "—" },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "last_inspection",
      header: "Last inspection",
      render: (r) => formatDate(r.last_inspection),
    },
    {
      key: "source_systems",
      header: "Sources",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {(r.source_systems ?? []).map((s) => (
            <span
              key={s}
              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
            >
              {s.replaceAll("_", " ")}
            </span>
          ))}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Business Query"
        subtitle="Build targeted queries across the unified graph."
        actions={
          <button
            onClick={loadExample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-600" />
            Load example: Active factories, PIN 560058, no inspection in 18 mo
          </button>
        }
      />

      <Card title="Filters" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s || "Any"}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Source</span>
            <select
              value={sourceSystem}
              onChange={(e) => setSourceSystem(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {SOURCE_SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {s ? s.replaceAll("_", " ") : "Any"}
                </option>
              ))}
            </select>
          </label>
          <Field label="PIN" value={pin} onChange={setPin} />
          <Field label="District" value={district} onChange={setDistrict} />
          <Field label="Sector" value={sector} onChange={setSector} />
          <Field
            label="No inspection since"
            type="date"
            value={lastInspectionBefore}
            onChange={setLastInspectionBefore}
          />
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => run(1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {loading ? "Running…" : "Run query"}
          </button>
          <button
            onClick={exportCsv}
            disabled={!data || data.items.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </Card>

      {error && (
        <div className="mb-4">
          <ErrorCard message={error} />
        </div>
      )}

      {data && (
        <DataTable
          columns={columns}
          rows={data.items}
          rowKey={(r) => r.id}
          loading={loading}
          page={page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={(p) => run(p)}
        />
      )}
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
    </label>
  );
}
