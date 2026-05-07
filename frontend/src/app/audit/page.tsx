"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ScrollText } from "lucide-react";
import { Card } from "@/components/Card";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { api, type AuditLogEntry } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/EmptyState";

export default function AuditPage() {
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [entityId, setEntityId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [page, setPage] = useState(1);
  const pageSize = 30;
  const [data, setData] = useState<{ items: AuditLogEntry[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.audit({
        page,
        page_size: pageSize,
        action: action || undefined,
        actor: actor || undefined,
        entity_id: entityId || undefined,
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
  }, [page, action, actor, entityId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <>
      <PageHeader
        title="Audit Trail"
        subtitle="Every algorithmic and reviewer action, with full reasoning."
      />

      <Card title="Filters" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Field label="Action" value={action} onChange={(v) => { setAction(v); setPage(1); }} placeholder="LINK / UNMERGE / STATUS_OVERRIDE…" />
          <Field label="Actor" value={actor} onChange={(v) => { setActor(v); setPage(1); }} placeholder="reviewer-1 / algorithm" />
          <Field label="Entity ID" value={entityId} onChange={(v) => { setEntityId(v); setPage(1); }} placeholder="KA-UBID-000001" />
          <Field label="From" type="date" value={from} onChange={(v) => { setFrom(v); setPage(1); }} />
          <Field label="To" type="date" value={to} onChange={(v) => { setTo(v); setPage(1); }} />
        </div>
      </Card>

      {error && (
        <div className="mb-4">
          <ErrorCard message={error} />
        </div>
      )}

      {data && data.items.length === 0 ? (
        <Card>
          <EmptyState icon={ScrollText} title="No audit entries match these filters" />
        </Card>
      ) : (
        <Card bodyClassName="p-0">
          <ul className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="h-14 animate-pulse bg-slate-50/50" />
              ))
            ) : (
              data?.items.map((e) => {
                const isOpen = expanded.has(e.id);
                return (
                  <li key={e.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700">
                            {e.action}
                          </span>
                          <span className="text-slate-700">
                            {e.entity_type}:{" "}
                            <code className="font-mono text-xs">{e.entity_id}</code>
                          </span>
                          <span className="text-xs text-slate-500">
                            by <b className="text-slate-700">{e.actor}</b>
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {formatDateTime(e.created_at)}
                        </div>
                      </div>
                      <button
                        onClick={() => toggle(e.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isOpen ? (
                          <>
                            Hide <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            Details <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                    {isOpen && e.details && (
                      <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-slate-100 bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                        {JSON.stringify(e.details, null, 2)}
                      </pre>
                    )}
                  </li>
                );
              })
            )}
          </ul>
          {data && data.total > 0 && (
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-xs text-slate-600">
              <div>
                Page <b>{page}</b> of <b>{totalPages}</b> ·{" "}
                <span className="tabular-nums">{data.total}</span> entries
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
                  onClick={() => setPage(Math.min(totalPages, page + 1))}
                  disabled={page >= totalPages}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
    </label>
  );
}
