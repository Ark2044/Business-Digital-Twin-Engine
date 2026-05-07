"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Link2 } from "lucide-react";
import { Card } from "@/components/Card";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { ErrorCard } from "@/components/ErrorCard";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { api, type UnmatchedEventItem } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const REVIEWER_ID = "reviewer-1";

export default function UnmatchedEventsPage() {
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [data, setData] = useState<{ items: UnmatchedEventItem[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<UnmatchedEventItem | null>(null);
  const [ubidId, setUbidId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.unmatchedEvents({ page, page_size: pageSize });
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
    if (!target) return;
    if (!/^KA-UBID-/.test(ubidId.trim())) {
      setError("UBID must be in the form KA-UBID-000000.");
      return;
    }
    setBusy(true);
    try {
      await api.linkUnmatchedEvent(target.event.id, {
        ubid_id: ubidId.trim(),
        reviewer_id: REVIEWER_ID,
        reason,
      });
      setTarget(null);
      setUbidId("");
      setReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<UnmatchedEventItem>[] = [
    {
      key: "source",
      header: "Source",
      render: (r) => (
        <div>
          <div className="text-sm font-medium text-slate-800">
            {r.event.source_system.replaceAll("_", " ")}
          </div>
          <code className="text-xs text-slate-500">{r.event.source_record_id}</code>
        </div>
      ),
    },
    {
      key: "event",
      header: "Event",
      render: (r) => (
        <div>
          <div className="text-sm font-medium text-slate-800">{r.event.event_type}</div>
          <div className="text-xs text-slate-500">
            {formatDateTime(r.event.timestamp)}
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => (r.event.amount === null ? "—" : `₹ ${r.event.amount.toFixed(2)}`),
    },
    {
      key: "reason",
      header: "Reason",
      render: (r) => <span className="text-xs text-slate-600">{r.reason}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <button
          onClick={() => {
            setTarget(r);
            setUbidId("");
            setReason("");
            setError(null);
          }}
          className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
        >
          <Link2 className="h-3.5 w-3.5" />
          Link to UBID
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Unmatched Events"
        subtitle="Events that could not be mapped to any UBID automatically."
      />

      {error && (
        <div className="mb-4">
          <ErrorCard message={error} />
        </div>
      )}

      {data && data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="No unmatched events"
            message="All ingested events have been mapped."
          />
        </Card>
      ) : (
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={loading}
          page={page}
          pageSize={pageSize}
          total={data?.total ?? 0}
          onPageChange={setPage}
        />
      )}

      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title="Link event to UBID"
        footer={
          <>
            <button
              onClick={() => setTarget(null)}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              Link
            </button>
          </>
        }
      >
        {target && (
          <>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              <div>
                <b>Event:</b> {target.event.event_type} from{" "}
                {target.event.source_system} on{" "}
                {formatDateTime(target.event.timestamp)}
              </div>
              <div className="mt-1">
                <b>Source record:</b>{" "}
                <code className="font-mono">{target.event.source_record_id}</code>
              </div>
            </div>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Target UBID</span>
              <input
                type="text"
                value={ubidId}
                onChange={(e) => setUbidId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                placeholder="KA-UBID-000001"
              />
            </label>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Reason</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                placeholder="Reviewer manually confirmed the business identity."
              />
            </label>
          </>
        )}
      </Modal>
    </>
  );
}
