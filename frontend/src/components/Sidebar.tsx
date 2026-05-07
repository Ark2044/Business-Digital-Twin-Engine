"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  Building2,
  Clock,
  GitMerge,
  LayoutDashboard,
  ListFilter,
  Menu,
  Search,
  ScrollText,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  section?: string;
};

const NAV: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Data Ingestion", href: "/ingestion", icon: Upload },
  { label: "UBID Lookup", href: "/ubid", icon: Search },
  { label: "Entity Resolution", href: "/entity-resolution", icon: GitMerge },
  { label: "Business Query", href: "/query", icon: ListFilter },
  { label: "Audit Trail", href: "/audit", icon: ScrollText },
];

const REVIEW: NavItem[] = [
  { label: "Linkage Review", href: "/review/linkage", icon: GitMerge },
  { label: "Status Review", href: "/review/status", icon: Clock },
  { label: "Unmatched Events", href: "/review/unmatched", icon: AlertTriangle },
  { label: "Decision Log", href: "/review/decisions", icon: ShieldCheck },
];

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={clsx(
        "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition",
        active
          ? "bg-brand-50 text-brand-700"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <Icon
        className={clsx(
          "h-4 w-4",
          active ? "text-brand-600" : "text-slate-400 group-hover:text-slate-600",
        )}
      />
      {item.label}
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  const content = (
    <nav className="flex h-full flex-col gap-1 px-3 pb-6 pt-4">
      <div className="mb-2 flex items-center gap-2 px-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
          <Building2 className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold leading-tight tracking-tight text-slate-900">
            BDTE
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            Business Digital Twin
          </span>
        </div>
      </div>
      <div className="mb-1 mt-3 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Workspace
      </div>
      {NAV.map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item.href)} />
      ))}
      <div className="mb-1 mt-4 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Review Queues
      </div>
      {REVIEW.map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item.href)} />
      ))}
      <div className="mt-auto px-3 pt-6">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Gov. of Karnataka
          </div>
          <p className="mt-1 text-[11px] leading-tight text-slate-500">
            Karnataka State Data Centre · Internal Prototype
          </p>
        </div>
      </div>
    </nav>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-2.5 backdrop-blur md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-md bg-brand-600 text-white">
            <Building2 className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold">BDTE</span>
        </div>
      </div>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200 bg-white md:block">
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <div className="flex items-center justify-end px-3 pt-3">
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {content}
          </div>
        </div>
      )}
    </>
  );
}
