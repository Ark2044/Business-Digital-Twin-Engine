"use client";

import { useCallback, useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { Card } from "@/components/Card";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { api, type ReviewDecision } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const TASK_TYPES = ["", "LINKAGE", "STATUS", "UNMATCHED_EVENT"] as const;

export default function DecisionLogPage() {
  const [taskType, setTaskType] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [data, setData] = useState<{ items: ReviewDecision[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.reviewDecisions({
        page,
        page_size: pageSize,
        task_type: taskType || undefined,
        reviewer_id: reviewerId || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      setData({ items: r.items, total: r.total });
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [page, taskType, reviewerId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: Column<ReviewDecision>[] = [
    {
      key: "created_at",
      header: "When",
      render: (r) => (
        <span className="text-xs text-slate-600">{formatDateTime(r.created_at)}</span>
      ),
    },
    {
      key: "task_type",
      header: "Task",
      render: (r) => (
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
          {r.task_type}
        </span>
      ),
    },
    {
      key: "task_ref_id",
      header: "Reference",
      render: (r) => <code className="font-mono text-xs">{r.task_ref_id}</code>,
    },
    {
      key: "decision",
      header: "Decision",
      render: (r) => <StatusBadge status={r.decision} />,
    },
    {
      key: "reviewer_id",
      header: "Reviewer",
      render: (r) => <span className="text-xs text-slate-700">{r.reviewer_id}</span>,
    },
    {
      key: "reason",
      header: "Reason",
      render: (r) => (
        <span className="text-xs text-slate-600">{r.reason ?? "—"}</span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Decision Log"
        subtitle="Complete history of reviewer actions across all queues."
      />

      <Card title="Filters" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Task type</span>
            <select
              value={taskType}
              onChange={(e) => {
                setTaskType(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {TASK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t || "Any"}
                </option>
              ))}
            </select>
          </label>
          <Field label="Reviewer ID" value={reviewerId} onChange={(v) => { setReviewerId(v); setPage(1); }} />
          <Field
            label="From"
            type="date"
            value={from}
            onChange={(v) => {
              setFrom(v);
              setPage(1);
            }}
          />
          <Field
            label="To"
            type="date"
            value={to}
            onChange={(v) => {
              setTo(v);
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
