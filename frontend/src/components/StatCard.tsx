import type { LucideIcon } from "lucide-react";
import clsx from "clsx";

type Tone = "brand" | "emerald" | "amber" | "rose" | "slate";

const TONE: Record<Tone, { iconBg: string; iconText: string }> = {
  brand: { iconBg: "bg-brand-50", iconText: "text-brand-600" },
  emerald: { iconBg: "bg-emerald-50", iconText: "text-emerald-600" },
  amber: { iconBg: "bg-amber-50", iconText: "text-amber-600" },
  rose: { iconBg: "bg-rose-50", iconText: "text-rose-600" },
  slate: { iconBg: "bg-slate-100", iconText: "text-slate-600" },
};

export function StatCard({
  label,
  value,
  delta,
  icon: Icon,
  tone = "brand",
  hint,
}: {
  label: string;
  value: string | number;
  delta?: string;
  icon?: LucideIcon;
  tone?: Tone;
  hint?: string;
}) {
  const t = TONE[tone];
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {label}
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {value}
          </div>
          {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
        </div>
        {Icon && (
          <div className={clsx("rounded-lg p-2", t.iconBg)}>
            <Icon className={clsx("h-5 w-5", t.iconText)} />
          </div>
        )}
      </div>
      {delta && (
        <div className="mt-3 text-xs font-medium text-slate-600">{delta}</div>
      )}
    </div>
  );
}
