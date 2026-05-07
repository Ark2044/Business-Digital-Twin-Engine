"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";

export interface Column<T> {
  key: string;
  header: string;
  className?: string;
  render?: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  width?: string;
}

export function DataTable<T>({
  columns,
  rows,
  loading,
  empty,
  rowKey = (_, i) => String(i),
  onRowClick,
  page,
  pageSize,
  total,
  onPageChange,
}: {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  empty?: ReactNode;
  rowKey?: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
}) {
  const showPager = page !== undefined && pageSize !== undefined && total !== undefined && onPageChange;
  const totalPages = showPager ? Math.max(1, Math.ceil((total as number) / (pageSize as number))) : 1;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-full text-sm">
          <thead className="sticky top-0 border-b border-slate-200 bg-slate-50/80 backdrop-blur">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={clsx(
                    "px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500",
                    c.align === "right"
                      ? "text-right"
                      : c.align === "center"
                        ? "text-center"
                        : "text-left",
                    c.className,
                  )}
                  style={c.width ? { width: c.width } : undefined}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-slate-100">
                  {columns.map((c) => (
                    <td key={c.key} className="px-4 py-3">
                      <div className="h-3 w-full max-w-[160px] animate-pulse rounded bg-slate-200" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>{empty ?? <EmptyState />}</td>
              </tr>
            ) : (
              rows.map((row, i) => (
                <tr
                  key={rowKey(row, i)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={clsx(
                    "border-b border-slate-100 last:border-0 transition",
                    onRowClick ? "cursor-pointer hover:bg-slate-50" : "",
                  )}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={clsx(
                        "px-4 py-3 align-middle text-slate-700",
                        c.align === "right"
                          ? "text-right tabular-nums"
                          : c.align === "center"
                            ? "text-center"
                            : "",
                        c.className,
                      )}
                    >
                      {c.render ? c.render(row) : ((row as unknown as Record<string, unknown>)[c.key] as ReactNode)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {showPager && rows.length > 0 && (
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-xs text-slate-600">
          <div>
            Page <span className="font-medium">{page}</span> of{" "}
            <span className="font-medium">{totalPages}</span> ·{" "}
            <span className="tabular-nums">{total}</span> total
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => onPageChange?.(Math.max(1, (page as number) - 1))}
              disabled={(page as number) <= 1}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              onClick={() => onPageChange?.(Math.min(totalPages, (page as number) + 1))}
              disabled={(page as number) >= totalPages}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
