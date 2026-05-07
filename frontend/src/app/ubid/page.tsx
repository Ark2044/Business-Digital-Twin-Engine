"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/Card";
import { DataTable, type Column } from "@/components/DataTable";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { api, type UBIDSummary } from "@/lib/api";
import { formatConfidence } from "@/lib/format";

const STATUSES = ["", "ACTIVE", "DORMANT", "CLOSED"] as const;

export default function UbidListPage() {
  const [status, setStatus] = useState<string>("");
  const [district, setDistrict] = useState("");
  const [sector, setSector] = useState("");
  const [pin, setPin] = useState("");

  // Search inputs (exact PAN / GSTIN / name)
  const [pan, setPan] = useState("");
  const [gstin, setGstin] = useState("");
  const [name, setName] = useState("");
  const [searchResults, setSearchResults] = useState<UBIDSummary[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [data, setData] = useState<{ items: UBIDSummary[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listUbids({ status, district, sector, pin, page, page_size: pageSize })
      .then((d) => {
        if (cancelled) return;
        setData({ items: d.items, total: d.total });
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setData({ items: [], total: 0 });
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [status, district, sector, pin, page]);

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    try {
      const r = await api.searchUbid({ pan, gstin, name, pin });
      setSearchResults(r.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setPan("");
    setGstin("");
    setName("");
    setSearchResults(null);
  }

  const columns: Column<UBIDSummary>[] = useMemo(
    () => [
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
        header: "Business Name",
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
        render: (r) => (
          <div className="flex items-center gap-2">
            <StatusBadge status={r.status} />
            <span className="text-[11px] tabular-nums text-slate-500">
              {formatConfidence(r.status_confidence)}
            </span>
          </div>
        ),
      },
      {
        key: "anchor",
        header: "Anchor",
        render: (r) => (
          <span className="inline-flex items-center gap-1 text-xs">
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
              {r.anchor_type}
            </span>
            {r.anchor_value && (
              <span className="truncate font-mono text-slate-500">{r.anchor_value}</span>
            )}
          </span>
        ),
      },
    ],
    [],
  );

  const rows = searchResults ?? data?.items ?? [];

  return (
    <>
      <PageHeader
        title="UBID Lookup"
        subtitle="Search businesses across the four departments by identity or location."
      />

      <Card title="Search" className="mb-4">
        <form onSubmit={onSearch} className="grid gap-3 sm:grid-cols-4">
          <Field label="PAN" value={pan} onChange={setPan} placeholder="ABCDE1234F" />
          <Field label="GSTIN" value={gstin} onChange={setGstin} placeholder="29ABCDE1234F1Z5" />
          <Field label="Business name" value={name} onChange={setName} />
          <Field label="PIN" value={pin} onChange={setPin} />
          <div className="sm:col-span-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              {searching ? "Searching…" : "Search"}
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={clearSearch}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <X className="h-4 w-4" /> Clear results
              </button>
            )}
          </div>
        </form>
      </Card>

      {!searchResults && (
        <Card title="Filters" className="mb-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Status</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s || "Any"}
                  </option>
                ))}
              </select>
            </label>
            <Field label="District" value={district} onChange={(v) => { setDistrict(v); setPage(1); }} />
            <Field label="Sector" value={sector} onChange={(v) => { setSector(v); setPage(1); }} />
            <Field label="PIN" value={pin} onChange={(v) => { setPin(v); setPage(1); }} />
          </div>
        </Card>
      )}

      {error && <div className="mb-4"><ErrorCard message={error} /></div>}

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        page={searchResults ? undefined : page}
        pageSize={searchResults ? undefined : pageSize}
        total={searchResults ? undefined : data?.total}
        onPageChange={searchResults ? undefined : setPage}
      />
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
    </label>
  );
}
