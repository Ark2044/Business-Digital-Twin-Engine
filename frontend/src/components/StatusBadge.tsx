import { statusColor } from "@/lib/format";
import clsx from "clsx";

export function StatusBadge({
  status,
  className,
}: {
  status: string | null | undefined;
  className?: string;
}) {
  const c = statusColor(status);
  const label = status ?? "UNKNOWN";
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
        c.bg,
        c.text,
        c.border,
        className,
      )}
    >
      <span className={clsx("h-1.5 w-1.5 rounded-full", c.dot)} />
      {label}
    </span>
  );
}
