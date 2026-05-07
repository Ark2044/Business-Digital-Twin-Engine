"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  GitMerge,
  X,
} from "lucide-react";
import { Card } from "@/components/Card";
import { ConfidenceBar } from "@/components/ConfidenceBar";
import { EmptyState } from "@/components/EmptyState";
import { ErrorCard } from "@/components/ErrorCard";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { api, type MatchCandidate } from "@/lib/api";
import { formatConfidence } from "@/lib/format";

const REVIEWER_ID = "reviewer-1";

export default function LinkageReviewPage() {
  const [minConf, setMinConf] = useState(0.5);
  const [maxConf, setMaxConf] = useState(0.95);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [data, setData] = useState<{ items: MatchCandidate[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<{
    candidate: MatchCandidate;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.reviewLinkage({
        page,
        page_size: pageSize,
        min_confidence: minConf,
        max_confidence: maxConf,
      });
      setData({ items: r.items, total: r.total });
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [page, minConf, maxConf]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  }

  async function submit() {
    if (!modal) return;
    setBusy(true);
    try {
      await api.decideLinkage(modal.candidate.id, {
        decision: modal.decision,
        reviewer_id: REVIEWER_ID,
        reason,
      });
      setModal(null);
      setReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Linkage Review Queue"
        subtitle="Resolve ambiguous matches by approving or rejecting merges."
      />

      <Card className="mb-4" title="Filters">
        <div className="grid gap-4 sm:grid-cols-2">
          <RangeField
            label="Min confidence"
            value={minConf}
            onChange={(v) => {
              setMinConf(v);
              setPage(1);
            }}
          />
          <RangeField
            label="Max confidence"
            value={maxConf}
            onChange={(v) => {
              setMaxConf(v);
              setPage(1);
            }}
          />
        </div>
      </Card>

      {error && (
        <div className="mb-4">
          <ErrorCard message={error} />
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-card">
          Loading queue…
        </div>
      ) : data && data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={GitMerge}
            title="Queue is empty"
            message="All candidate matches within this confidence range have been processed."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {data?.items.map((c) => {
            const isOpen = expanded.has(c.id);
            return (
              <Card key={c.id} bodyClassName="p-0">
                <div className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <GitMerge className="h-4 w-4 text-brand-600" />
                      <div className="truncate text-sm font-medium text-slate-900">
                        {c.source_record?.raw_name ?? "(Unnamed)"}
                      </div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {c.suggested_action.replaceAll("_", " ")}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <span>
                        <b className="text-slate-700">{c.source_record?.source_system}</b>{" "}
                        · <code className="font-mono">{c.source_record_id}</code>
                      </span>
                      <span>
                        →{" "}
                        {c.ubid ? (
                          <Link
                            href={`/ubid/${c.ubid.id}`}
                            className="font-mono font-medium text-brand-700 hover:underline"
                          >
                            {c.ubid.id}
                          </Link>
                        ) : (
                          <span className="italic">New UBID</span>
                        )}{" "}
                        {c.ubid?.canonical_name && (
                          <span className="truncate">({c.ubid.canonical_name})</span>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="w-48">
                    <ConfidenceBar value={c.confidence} label="overall" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setModal({ candidate: c, decision: "APPROVE" })}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() => setModal({ candidate: c, decision: "REJECT" })}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      onClick={() => toggle(c.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <ComparisonColumn
                        title="Source record"
                        entries={[
                          ["Name", c.source_record?.raw_name ?? "—"],
                          ["Normalized", c.source_record?.normalized_name ?? "—"],
                          ["Address", c.source_record?.address ?? "—"],
                          ["PIN", c.source_record?.pin ?? "—"],
                          ["District", c.source_record?.district ?? "—"],
                          ["PAN", c.source_record?.pan ?? "—"],
                          ["GSTIN", c.source_record?.gstin ?? "—"],
                          ["Sector", c.source_record?.sector_code ?? "—"],
                        ]}
                      />
                      <ComparisonColumn
                        title={c.ubid ? "Candidate UBID" : "New UBID (no current match)"}
                        entries={
                          c.ubid
                            ? [
                                ["Name", c.ubid.canonical_name ?? "—"],
                                ["Address", c.ubid.canonical_address ?? "—"],
                                ["PIN", c.ubid.pin ?? "—"],
                                ["District", c.ubid.district ?? "—"],
                                ["Anchor", `${c.ubid.anchor_type} ${c.ubid.anchor_value ?? ""}`],
                                ["Status", c.ubid.status],
                                ["Sector", c.ubid.sector_code ?? "—"],
                              ]
                            : [["Note", "No existing UBID scored above threshold."]]
                        }
                      />
                    </div>
                    <div className="mt-4">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Feature similarity
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        {Object.entries(c.features).map(([k, v]) => (
                          <ConfidenceBar
                            key={k}
                            value={typeof v === "number" ? v : 0}
                            label={k.replaceAll("_", " ")}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}

          {data && data.total > pageSize && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 shadow-card">
              <div>
                Page <b>{page}</b> of{" "}
                <b>{Math.max(1, Math.ceil(data.total / pageSize))}</b> ·{" "}
                <span className="tabular-nums">{data.total}</span> candidates
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page <= 1}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  onClick={() =>
                    setPage(Math.min(Math.ceil(data.total / pageSize), page + 1))
                  }
                  disabled={page >= Math.ceil(data.total / pageSize)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.decision === "APPROVE" ? "Approve merge" : "Reject merge"}
        footer={
          <>
            <button
              onClick={() => setModal(null)}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={busy}
              className={
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 " +
                (modal?.decision === "APPROVE"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700")
              }
            >
              {modal?.decision === "APPROVE" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              Confirm
            </button>
          </>
        }
      >
        {modal && (
          <>
            <p className="text-sm text-slate-700">
              {modal.decision === "APPROVE"
                ? "Merge this source record into the suggested UBID."
                : "Reject the suggested merge and create a separate UBID."}
            </p>
            <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              <div>
                <b>Confidence:</b>{" "}
                <span className="tabular-nums">
                  {formatConfidence(modal.candidate.confidence)}
                </span>
              </div>
              <div className="mt-1 truncate">
                <b>Record:</b> {modal.candidate.source_record?.raw_name}
              </div>
            </div>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Reason</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                placeholder="e.g., Same PAN, different spelling of name."
              />
            </label>
          </>
        )}
      </Modal>
    </>
  );
}

function RangeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-sm">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="tabular-nums text-slate-600">
          {formatConfidence(value)}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-brand-600"
      />
    </label>
  );
}

function ComparisonColumn({
  title,
  entries,
}: {
  title: string;
  entries: Array<[string, string]>;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </div>
      <dl className="space-y-1.5 text-sm">
        {entries.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="shrink-0 text-xs text-slate-500">{k}</dt>
            <dd className="truncate text-right text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
