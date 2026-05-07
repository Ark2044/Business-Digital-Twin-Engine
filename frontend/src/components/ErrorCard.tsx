import { AlertTriangle } from "lucide-react";

export function ErrorCard({
  title = "Something went wrong",
  message,
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <div className="font-semibold">{title}</div>
        {message && <div className="mt-0.5 text-xs text-rose-700">{message}</div>}
        <div className="mt-1 text-xs text-rose-600">
          Check that the backend is running at{" "}
          <code className="rounded bg-white/60 px-1">
            {process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000"}
          </code>
          .
        </div>
      </div>
    </div>
  );
}
