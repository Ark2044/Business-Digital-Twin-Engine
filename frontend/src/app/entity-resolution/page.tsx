import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  GitMerge,
  Scale,
  XCircle,
} from "lucide-react";
import { Card } from "@/components/Card";
import { ConfidenceBar } from "@/components/ConfidenceBar";
import { ErrorCard } from "@/components/ErrorCard";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { api, type AnalyticsSummary, type MatchCandidate } from "@/lib/api";
import { formatConfidence } from "@/lib/format";

export const dynamic = "force-dynamic";

async function load(): Promise<{
  summary: AnalyticsSummary | null;
  queue: MatchCandidate[];
  error: string | null;
}> {
  try {
    const [summary, queue] = await Promise.all([
      api.analyticsSummary(),
      api
        .reviewLinkage({ page: 1, page_size: 6 })
        .then((r) => r.items)
        .catch(() => []),
    ]);
    return { summary, queue, error: null };
  } catch (e) {
    return {
      summary: null,
      queue: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export default async function EntityResolutionPage() {
  const { summary, queue, error } = await load();

  if (error || !summary) {
    return (
      <>
        <PageHeader title="Entity Resolution" />
        <ErrorCard message={error ?? "Unavailable"} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Entity Resolution"
        subtitle="Explainable linkage between records across departments."
        actions={
          <Link
            href="/review/linkage"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-700"
          >
            Open review queue
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Pending review"
          value={summary.totals.review_linkage_pending}
          icon={GitMerge}
          tone="amber"
        />
        <StatCard
          label="Businesses"
          value={summary.totals.businesses}
          tone="brand"
        />
        <StatCard
          label="Multi-dept linked"
          value={summary.cross_department.multi_department}
          icon={CheckCircle2}
          tone="emerald"
          hint={`of ${summary.totals.businesses}`}
        />
        <StatCard
          label="Single-dept only"
          value={summary.cross_department.single_department}
          icon={XCircle}
          tone="slate"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card
          title="Threshold Policy"
          subtitle="Applied to every candidate pair"
          className="lg:col-span-2"
        >
          <div className="space-y-4">
            <ThresholdRow
              label="Auto-link"
              description="Confidence at or above this value automatically merges records without human review."
              value={summary.thresholds.auto_link}
              bar="bg-emerald-500"
            />
            <ThresholdRow
              label="Review floor"
              description="Between this floor and the auto-link threshold, candidates are queued for reviewer decision."
              value={summary.thresholds.review_low}
              bar="bg-amber-500"
            />
            <ThresholdRow
              label="Auto-reject"
              description="Confidence below the review floor is treated as a separate entity and a new UBID is created."
              value={0}
              barLabel={`< ${(summary.thresholds.review_low * 100).toFixed(0)}%`}
              bar="bg-rose-500"
            />
          </div>
          <div className="mt-5 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
              <Scale className="h-3.5 w-3.5" />
              Feature weights
            </div>
            Exact PAN / GSTIN match short-circuits to 98%. Otherwise: name similarity{" "}
            <b>0.45</b>, address <b>0.25</b>, PIN <b>0.15</b>, sector <b>0.15</b>;
            boost when name ≥ 90% and PIN matches.
          </div>
        </Card>

        <Card title="Data Quality" subtitle="Signals feeding resolution">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {Object.entries(summary.data_quality).map(([k, v]) => (
              <div
                key={k}
                className="rounded-lg border border-slate-100 bg-slate-50 p-2.5"
              >
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">
                  {k.replaceAll("_", " ")}
                </dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">
                  {v as number}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="mt-6">
        <Card
          title="Top candidates awaiting review"
          subtitle="From the linkage review queue"
          actions={
            <Link
              href="/review/linkage"
              className="text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              View all →
            </Link>
          }
          bodyClassName="p-0"
        >
          {queue.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-500">
              Linkage queue is empty.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {queue.map((c) => (
                <li key={c.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">
                        {c.source_record?.raw_name ?? c.source_record_id}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-slate-500">
                        <span>
                          <b className="font-mono text-slate-700">
                            {c.source_record?.source_system}
                          </b>{" "}
                          · {c.source_record_id}
                        </span>
                        <span>→ {c.ubid?.id ?? "NEW"}</span>
                        {c.ubid && (
                          <span className="truncate">
                            ({c.ubid.canonical_name})
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="w-48">
                      <ConfidenceBar
                        value={c.confidence}
                        label={`${c.suggested_action.replaceAll("_", " ")}`}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function ThresholdRow({
  label,
  description,
  value,
  bar,
  barLabel,
}: {
  label: string;
  description: string;
  value: number;
  bar: string;
  barLabel?: string;
}) {
  const pct = value * 100;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-sm">
        <div className="font-medium text-slate-800">{label}</div>
        <div className="tabular-nums text-slate-600">
          {barLabel ?? `≥ ${formatConfidence(value)}`}
        </div>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}
