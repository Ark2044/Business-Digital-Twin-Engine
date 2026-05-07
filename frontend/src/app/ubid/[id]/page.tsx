"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  GitBranch,
  Hash,
  History,
  RefreshCw,
  ShieldCheck,
  Split,
  Unlink,
  Zap,
} from "lucide-react";
import { Card } from "@/components/Card";
import { ConfidenceBar } from "@/components/ConfidenceBar";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { ErrorCard } from "@/components/ErrorCard";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import {
  api,
  type EventItem,
  type SourceRecord,
  type UBIDDetail,
} from "@/lib/api";
import {
  formatConfidence,
  formatDate,
  formatDateTime,
} from "@/lib/format";

type Tab = "overview" | "records" | "timeline" | "status" | "linkage";

const EVENT_ICON: Record<string, typeof FileCheck2> = {
  REGISTRATION: FileCheck2,
  RENEWAL: RefreshCw,
  INSPECTION: ClipboardList,
  CONSENT: ShieldCheck,
  UTILITY: Zap,
  FILING: FileText,
  PENALTY: AlertTriangle,
  CLOSURE: Unlink,
};

export default function UbidDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<UBIDDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [unmergeTarget, setUnmergeTarget] = useState<SourceRecord | null>(null);
  const [unmergeReason, setUnmergeReason] = useState("");
  const [unmergeBusy, setUnmergeBusy] = useState(false);

  const [classifying, setClassifying] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const d = await api.getUbid(id);
      setData(d);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function doReclassify() {
    setClassifying(true);
    try {
      await api.classify(id);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setClassifying(false);
    }
  }

  async function doUnmerge() {
    if (!unmergeTarget) return;
    setUnmergeBusy(true);
    try {
      await api.unmergeRecord(id, unmergeTarget.source_record_id, "reviewer-1", unmergeReason);
      setUnmergeTarget(null);
      setUnmergeReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUnmergeBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <>
        <PageHeader title="UBID" subtitle="Loading…" />
        <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader title="UBID" subtitle={id} />
        <ErrorCard message={error ?? "Not found"} />
      </>
    );
  }

  const TABS: Array<{ key: Tab; label: string; count?: number }> = [
    { key: "overview", label: "Overview" },
    { key: "records", label: "Linked Records", count: data.linked_records.length },
    { key: "timeline", label: "Event Timeline", count: data.events.length },
    { key: "status", label: "Status Evidence", count: data.status_evidence?.length ?? 0 },
    { key: "linkage", label: "Linkage Evidence", count: data.linkage_evidence?.length ?? 0 },
  ];

  const recordColumns: Column<SourceRecord>[] = [
    { key: "source_system", header: "Source", render: (r) => r.source_system.replaceAll("_", " ") },
    { key: "source_record_id", header: "Record ID", render: (r) => <code className="font-mono text-xs">{r.source_record_id}</code> },
    { key: "raw_name", header: "Name" },
    { key: "pan", header: "PAN", render: (r) => r.pan ? <code className="font-mono text-xs">{r.pan}</code> : "—" },
    { key: "gstin", header: "GSTIN", render: (r) => r.gstin ? <code className="font-mono text-xs">{r.gstin}</code> : "—" },
    { key: "pin", header: "PIN", render: (r) => r.pin ?? "—" },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <button
          onClick={() => setUnmergeTarget(r)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
        >
          <Split className="h-3.5 w-3.5" />
          Unmerge
        </button>
      ),
    },
  ];

  return (
    <>
      <div className="mb-4">
        <Link
          href="/ubid"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to lookup
        </Link>
      </div>

      <PageHeader
        title={data.canonical_name}
        subtitle={data.canonical_address ?? "—"}
        actions={
          <>
            <button
              onClick={doReclassify}
              disabled={classifying}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={"h-3.5 w-3.5 " + (classifying ? "animate-spin" : "")} />
              {classifying ? "Reclassifying…" : "Reclassify"}
            </button>
          </>
        }
      />

      {/* Identity header card */}
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                UBID
              </div>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-lg font-semibold text-slate-900">
                <Hash className="h-4 w-4 text-brand-600" />
                {data.id}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Pill icon={Building2} label="Legal form" value={data.legal_form ?? "—"} />
                <Pill label="Sector" value={data.sector_code ?? "—"} />
                <Pill label="District" value={data.district ?? "—"} />
                <Pill label="PIN" value={data.pin ?? "—"} />
              </div>
            </div>
            <div className="flex min-w-[200px] flex-col items-end gap-2">
              <StatusBadge status={data.status} />
              <ConfidenceBar
                value={data.status_confidence}
                label="Status confidence"
                className="w-48"
              />
            </div>
          </div>
        </Card>
        <Card>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Anchor
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
              {data.anchor_type}
            </span>
            {data.anchor_value && (
              <code className="truncate font-mono text-xs text-slate-700">
                {data.anchor_value}
              </code>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <KV label="Created" value={formatDate(data.created_at)} />
            <KV label="Updated" value={formatDate(data.updated_at)} />
            <KV label="Linked records" value={String(data.linked_records.length)} />
            <KV label="Events" value={String(data.events.length)} />
          </div>
        </Card>
      </div>

      <div className="mb-4 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition " +
              (tab === t.key
                ? "bg-brand-50 text-brand-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")
            }
          >
            {t.label}
            {t.count !== undefined && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-600">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Identity">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <KV label="Canonical name" value={data.canonical_name} />
              <KV label="Legal form" value={data.legal_form ?? "—"} />
              <KV label="Sector" value={data.sector_code ?? "—"} />
              <KV label="PIN" value={data.pin ?? "—"} />
              <KV label="District" value={data.district ?? "—"} />
              <KV
                label="Address"
                value={data.canonical_address ?? "—"}
                wide
              />
            </dl>
          </Card>
          <Card title="Sources">
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set(data.linked_records.map((r) => r.source_system))).map(
                (s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700"
                  >
                    <Building2 className="h-3 w-3 text-slate-500" />
                    {s.replaceAll("_", " ")}
                  </span>
                ),
              )}
            </div>
            <div className="mt-4 text-xs text-slate-500">
              This UBID is anchored on{" "}
              <span className="font-semibold text-slate-700">{data.anchor_type}</span>.{" "}
              {data.anchor_type === "INTERNAL"
                ? "No authoritative identifier was available — internal UBID generated. PAN/GSTIN can be attached later."
                : "Records were linked via exact identifier match."}
            </div>
          </Card>
        </div>
      )}

      {tab === "records" && (
        <DataTable
          columns={recordColumns}
          rows={data.linked_records}
          rowKey={(r) => r.id}
          empty={<EmptyState title="No linked records" />}
        />
      )}

      {tab === "timeline" && <Timeline events={data.events} />}

      {tab === "status" && (
        <Card
          title="Status Evidence"
          subtitle="Key events and rules that drove the current classification."
        >
          {data.status_evidence && data.status_evidence.length > 0 ? (
            <ul className="space-y-2">
              {data.status_evidence.map((e, i) => (
                <li
                  key={i}
                  className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-800">
                      {e.event_type ?? "Rule"}{" "}
                      <span className="ml-1 text-[11px] font-normal text-slate-500">
                        {formatDateTime(e.timestamp)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">{e.reason}</div>
                  </div>
                  {typeof e.weight === "number" && (
                    <span className="tabular-nums text-xs font-medium text-slate-500">
                      weight {e.weight.toFixed(2)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No status evidence recorded" />
          )}
        </Card>
      )}

      {tab === "linkage" && (
        <Card
          title="Linkage Evidence"
          subtitle="Feature-level similarity used to merge each source record."
        >
          {data.linkage_evidence && data.linkage_evidence.length > 0 ? (
            <ul className="space-y-3">
              {data.linkage_evidence.map((e, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-slate-100 bg-white p-3"
                >
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-slate-400" />
                      <code className="font-mono text-xs font-medium text-slate-800">
                        {e.source_record_id}
                      </code>
                    </div>
                    <span className="tabular-nums text-xs font-medium text-slate-700">
                      overall {formatConfidence(e.confidence)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {Object.entries(e.features).map(([k, v]) => (
                      <ConfidenceBar
                        key={k}
                        value={typeof v === "number" ? v : 0}
                        label={k.replaceAll("_", " ")}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No linkage evidence" />
          )}
        </Card>
      )}

      <Modal
        open={!!unmergeTarget}
        onClose={() => setUnmergeTarget(null)}
        title="Unmerge source record"
        footer={
          <>
            <button
              onClick={() => setUnmergeTarget(null)}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={doUnmerge}
              disabled={unmergeBusy}
              className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Split className="h-3.5 w-3.5" />
              Confirm unmerge
            </button>
          </>
        }
      >
        {unmergeTarget && (
          <>
            <p className="text-sm text-slate-700">
              Split <code className="font-mono text-xs">{unmergeTarget.source_record_id}</code>{" "}
              off this UBID into its own new UBID?
            </p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Reason</span>
              <textarea
                value={unmergeReason}
                onChange={(e) => setUnmergeReason(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                placeholder="e.g., Different PAN detected, should not have been merged."
              />
            </label>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <History className="h-3.5 w-3.5" />
              This action will be recorded in the audit trail.
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

function Pill({
  icon: Icon,
  label,
  value,
}: {
  icon?: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5">
      {Icon && <Icon className="h-3 w-3 text-slate-500" />}
      <span className="text-slate-500">{label}:</span>
      <span className="font-medium text-slate-800">{value}</span>
    </span>
  );
}

function KV({
  label,
  value,
  wide,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-slate-800">{value}</dd>
    </div>
  );
}

function Timeline({ events }: { events: EventItem[] }) {
  if (events.length === 0) {
    return (
      <Card>
        <EmptyState title="No events" />
      </Card>
    );
  }
  const sorted = [...events].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
  return (
    <Card title="Event Timeline" subtitle="Newest first">
      <ol className="relative ml-3 border-l border-slate-200">
        {sorted.map((e) => {
          const Icon = EVENT_ICON[e.event_type] ?? FileText;
          return (
            <li key={e.id} className="mb-4 ml-5">
              <span className="absolute -left-2.5 grid h-5 w-5 place-items-center rounded-full border border-slate-200 bg-white">
                <Icon className="h-3 w-3 text-brand-600" />
              </span>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-slate-800">{e.event_type}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                  {e.source_system.replaceAll("_", " ")}
                </span>
                {e.amount !== null && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 tabular-nums">
                    ₹ {e.amount.toFixed(2)}
                  </span>
                )}
                <span className="text-xs text-slate-500">
                  {formatDateTime(e.timestamp)}
                </span>
              </div>
              {e.metadata && Object.keys(e.metadata).length > 0 && (
                <div className="mt-1 text-xs text-slate-600">
                  {Object.entries(e.metadata)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(" · ")}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
