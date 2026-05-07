import { confidenceTone, formatConfidence } from "@/lib/format";
import clsx from "clsx";

export function ConfidenceBar({
  value,
  label,
  showValue = true,
  className,
}: {
  value: number;
  label?: string;
  showValue?: boolean;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value || 0));
  const tone = confidenceTone(pct);
  return (
    <div className={clsx("flex flex-col gap-1", className)}>
      {(label || showValue) && (
        <div className="flex items-center justify-between text-xs">
          {label && <span className="text-slate-600">{label}</span>}
          {showValue && (
            <span className={clsx("font-medium tabular-nums", tone.text)}>
              {formatConfidence(pct)}
            </span>
          )}
        </div>
      )}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={clsx("h-full rounded-full transition-all", tone.bar)}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
    </div>
  );
}
