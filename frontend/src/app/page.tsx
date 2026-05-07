import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  GitMerge,
  Link as LinkIcon,
  ScrollText,
  XCircle,
} from "lucide-react";
import { Card } from "@/components/Card";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { api, type AnalyticsSummary, type ReviewDecision } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";

export const dynamic = "force-dynamic";

async function loadData(): Promise<{
  summary: AnalyticsSummary | null;
  decisions: ReviewDecision[];
  error: string | null;
}> {
  try {
    const [summary, decisions] = await Promise.all([
      api.analyticsSummary(),
      api.reviewDecisions({ page: 1, page_size: 8 }).then((r) => r.items).catch(() => []),
    ]);
    return { summary, decisions, error: null };
  } catch (e) {
    return {
      summary: null,
      decisions: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export default async function DashboardPage() {
  const { summary, decisions, error } = await loadData();

  if (error || !summary) {
    return (
      <>
        <PageHeader
          title="Dashboard"
          subtitle="Macro view of the BDTE data graph and review backlog."
        />
        <ErrorCard message={error ?? "No data available."} />
      </>
    );
  }

  const totalBiz = summary.totals.businesses || 1;
  const statusEntries: Array<{ key: "ACTIVE" | "DORMANT" | "CLOSED"; label: string; color: string }> = [
    { key: "ACTIVE", label: "Active", color: "bg-emerald-500" },
    { key: "DORMANT", label: "Dormant", color: "bg-amber-500" },
    { key: "CLOSED", label: "Closed", color: "bg-rose-500" },
  ];
  const sectorMax = Math.max(1, ...summary.by_sector.slice(0, 6).map((s) => s.count));
  const districtMax = Math.max(1, ...summary.by_district.slice(0, 6).map((s) => s.count));

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Macro view of the BDTE data graph and review backlog."
        actions={
          <Link
            href="/query"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-700"
          >
            Run a query
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard
          label="Businesses"
          value={summary.totals.businesses}
          icon={Building2}
          tone="brand"
          hint={`${summary.totals.source_records} source records`}
        />
        <StatCard
          label="Active"
          value={summary.by_status.ACTIVE ?? 0}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Dormant"
          value={summary.by_status.DORMANT ?? 0}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          label="Closed"
          value={summary.by_status.CLOSED ?? 0}
          icon={XCircle}
          tone="rose"
        />
        <StatCard
          label="Linkage Queue"
          value={summary.totals.review_linkage_pending}
          icon={GitMerge}
          tone="brand"
          hint="pending review"
        />
        <StatCard
          label="Unmatched Events"
          value={summary.totals.unmatched_events}
          icon={AlertTriangle}
          tone="amber"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Status Distribution" subtitle="Across all UBIDs">
          <div className="space-y-3">
            {statusEntries.map((s) => {
              const count = summary.by_status[s.key] ?? 0;
              const pct = (count / totalBiz) * 100;
              return (
                <div key={s.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${s.color}`} />
                      <span className="font-medium text-slate-700">{s.label}</span>
                    </div>
                    <span className="tabular-nums text-slate-500">
                      {count} · {pct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full ${s.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
            <div>
              <div className="font-medium text-slate-700">Cross-department</div>
              <div className="text-slate-500">Multi-dept vs single-dept</div>
            </div>
            <div className="text-right tabular-nums">
              <div className="font-semibold text-slate-900">
                {summary.cross_department.multi_department}
              </div>
              <div className="text-slate-500">
                / {summary.cross_department.single_department}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Top Sectors" subtitle="NIC/NSIC codes">
          <div className="space-y-2.5">
            {summary.by_sector.slice(0, 6).map((s) => {
              const pct = (s.count / sectorMax) * 100;
              return (
                <div key={s.sector_code ?? "unknown"} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {s.sector_code ?? "Unknown"}
                    </span>
                    <span className="tabular-nums text-slate-500">{s.count}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-brand-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title="Top Districts" subtitle="Business density">
          <div className="space-y-2.5">
            {summary.by_district.slice(0, 6).map((s) => {
              const pct = (s.count / districtMax) * 100;
              return (
                <div key={s.district ?? "unknown"} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {s.district ?? "Unknown"}
                    </span>
                    <span className="tabular-nums text-slate-500">{s.count}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-indigo-400"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          title="Data Quality"
          subtitle="Issues flagged during ingestion"
          className="lg:col-span-1"
        >
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {Object.entries(summary.data_quality).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">
                  {k.replaceAll("_", " ")}
                </dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                  {v as number}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card
          title="Recent Decisions"
          subtitle="Reviewer activity"
          className="lg:col-span-2"
          actions={
            <Link
              href="/review/decisions"
              className="text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              View all
            </Link>
          }
          bodyClassName="p-0"
        >
          {decisions.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-500">
              No decisions yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {decisions.map((d) => (
                <li
                  key={d.id}
                  className="flex items-start justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <ScrollText className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-medium text-slate-800">
                        {d.task_type}
                      </span>
                      <StatusBadge status={d.decision} />
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">
                      <LinkIcon className="mr-1 inline h-3 w-3" />
                      {d.task_ref_id} · by {d.reviewer_id}
                      {d.reason ? ` — ${d.reason}` : ""}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[11px] text-slate-500">
                    {formatDateTime(d.created_at)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Thresholds" subtitle="Current classification policy">
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Auto-link
              </div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                ≥ {(summary.thresholds.auto_link * 100).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Review floor
              </div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                ≥ {(summary.thresholds.review_low * 100).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Active window
              </div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {summary.thresholds.active_window_months} mo
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Dormant window
              </div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {summary.thresholds.dormant_window_months} mo
              </div>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
