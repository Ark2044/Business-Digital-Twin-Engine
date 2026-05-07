"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Edit3 } from "lucide-react";
import { Card } from "@/components/Card";
import { ConfidenceBar } from "@/components/ConfidenceBar";
import { EmptyState } from "@/components/EmptyState";
import { ErrorCard } from "@/components/ErrorCard";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { api, type StatusValue, type UBIDSummary } from "@/lib/api";

const REVIEWER_ID = "reviewer-1";

export default function StatusReviewPage() {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [data, setData] = useState<{ items: UBIDSummary[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<
    | { ubid: UBIDSummary; decision: "CONFIRM" | "OVERRIDE" }
    | null
  >(null);
  const [newStatus, setNewStatus] = useState<StatusValue>("ACTIVE");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.reviewStatus({ page, page_size: pageSize });
      setData({ items: r.items, total: r.total });
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!modal) return;
    setBusy(true);
    try {
      await api.decideStatus(modal.ubid.id, {
        decision: modal.decision,
        new_status: modal.decision === "OVERRIDE" ? newStatus : undefined,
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
        title="Status Review"
        subtitle="Validate low-confidence or conflicting activity classifications."
      />

      {error && (
        <div className="mb-4">
          <ErrorCard message={error} />
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-card">
          Loading…
        </div>
      ) : data && data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Clock}
            title="No status reviews pending"
            message="All classifications have high-confidence signals."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {data?.items.map((u) => (
            <Card key={u.id} bodyClassName="p-0">
              <div className="flex flex-wrap items-start gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/ubid/${u.id}`}
                      className="font-mono text-xs font-medium text-brand-700 hover:underline"
                    >
                      {u.id}
                    </Link>
                    <StatusBadge status={u.status} />
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-slate-900">
                    {u.canonical_name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {u.canonical_address ?? "—"} · {u.district ?? "—"} · PIN {u.pin ?? "—"}
                  </div>
                </div>
                <div className="w-48">
                  <ConfidenceBar value={u.status_confidence} label="status confidence" />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      setModal({ ubid: u, decision: "CONFIRM" });
                      setReason("");
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm
                  </button>
                  <button
                    onClick={() => {
                      setModal({ ubid: u, decision: "OVERRIDE" });
                      setNewStatus(u.status === "ACTIVE" ? "DORMANT" : "ACTIVE");
                      setReason("");
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Override
                  </button>
                </div>
              </div>
            </Card>
          ))}

          {data && data.total > pageSize && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 shadow-card">
              <div>
                Page <b>{page}</b> of{" "}
                <b>{Math.max(1, Math.ceil(data.total / pageSize))}</b> ·{" "}
                <span className="tabular-nums">{data.total}</span> pending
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
        title={modal?.decision === "CONFIRM" ? "Confirm status" : "Override status"}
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
              className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Submit
            </button>
          </>
        }
      >
        {modal && (
          <>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
              <div className="truncate">
                <span className="font-medium text-slate-700">UBID:</span>{" "}
                <code className="font-mono text-xs">{modal.ubid.id}</code>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-xs text-slate-500">Current:</span>
                <StatusBadge status={modal.ubid.status} />
              </div>
            </div>
            {modal.decision === "OVERRIDE" && (
              <label className="mt-3 block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  New status
                </span>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as StatusValue)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="DORMANT">DORMANT</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </label>
            )}
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Reason</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                placeholder={
                  modal.decision === "CONFIRM"
                    ? "Confirming because electricity usage shows steady activity."
                    : "Override to CLOSED because licence has been cancelled."
                }
              />
            </label>
          </>
        )}
      </Modal>
    </>
  );
}
