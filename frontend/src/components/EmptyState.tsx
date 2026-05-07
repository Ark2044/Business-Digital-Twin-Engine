import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  title = "No results",
  message,
  icon: Icon = Inbox,
  action,
}: {
  title?: string;
  message?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="rounded-full bg-slate-100 p-3">
        <Icon className="h-5 w-5 text-slate-500" />
      </div>
      <div className="text-sm font-medium text-slate-900">{title}</div>
      {message && <div className="max-w-md text-xs text-slate-500">{message}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
