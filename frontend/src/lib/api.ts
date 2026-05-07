// Typed API client for the BDTE FastAPI backend.

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") || "http://localhost:8000";

export type StatusValue = "ACTIVE" | "DORMANT" | "CLOSED";

export type SourceSystem =
  | "SHOPS_ESTABLISHMENTS"
  | "FACTORIES"
  | "LABOUR"
  | "KSPCB";

export interface SourceRecord {
  id: string;
  source_system: SourceSystem | string;
  source_record_id: string;
  raw_name: string;
  normalized_name: string;
  address: string | null;
  pin: string | null;
  district: string | null;
  pan: string | null;
  gstin: string | null;
  cin: string | null;
  udyam: string | null;
  sector_code: string | null;
  legal_form: string | null;
  ingested_at: string | null;
  data_quality_flags: string[] | null;
  ubid_id: string | null;
}

export interface EventItem {
  id: string;
  source_system: string;
  source_record_id: string;
  ubid_id: string | null;
  timestamp: string;
  event_type: string;
  amount: number | null;
  metadata: Record<string, unknown> | null;
}

export interface LinkageEvidence {
  source_record_id: string;
  confidence: number;
  features: {
    name_sim?: number;
    address_sim?: number;
    pin_match?: number;
    pan_match?: number;
    gstin_match?: number;
    sector_match?: number;
  };
}

export interface UBIDSummary {
  id: string;
  anchor_type: "PAN" | "GSTIN" | "INTERNAL" | string;
  anchor_value: string | null;
  canonical_name: string;
  canonical_address: string | null;
  pin: string | null;
  district: string | null;
  sector_code: string | null;
  legal_form: string | null;
  status: StatusValue;
  status_confidence: number;
  created_at: string | null;
  updated_at: string | null;
  linked_record_count?: number;
}

export interface UBIDDetail extends UBIDSummary {
  linked_records: SourceRecord[];
  events: EventItem[];
  linkage_evidence: LinkageEvidence[];
  status_evidence: Array<{
    event_id?: string;
    event_type?: string;
    timestamp?: string;
    reason: string;
    weight?: number;
  }>;
}

export interface MatchCandidate {
  id: string;
  source_record_id: string;
  source_record: SourceRecord;
  ubid_id: string | null;
  ubid: UBIDSummary | null;
  confidence: number;
  features: {
    name_sim?: number;
    address_sim?: number;
    pin_match?: number;
    pan_match?: number;
    gstin_match?: number;
    sector_match?: number;
  };
  suggested_action: "AUTO_LINK" | "REVIEW" | "REJECT";
  status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
}

export interface ReviewDecision {
  id: string;
  task_type: "LINKAGE" | "STATUS" | "UNMATCHED_EVENT";
  task_ref_id: string;
  reviewer_id: string;
  decision: string;
  reason: string | null;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface UnmatchedEventItem {
  id: string;
  event: EventItem;
  reason: string;
  resolved: boolean;
  created_at: string;
}

export interface AnalyticsSummary {
  totals: {
    businesses: number;
    source_records: number;
    events: number;
    review_linkage_pending: number;
    review_status_pending: number;
    unmatched_events: number;
  };
  by_status: Record<string, number>;
  by_sector: Array<{ sector_code: string | null; count: number }>;
  by_district: Array<{ district: string | null; count: number }>;
  cross_department: {
    multi_department: number;
    single_department: number;
  };
  thresholds: {
    auto_link: number;
    review_low: number;
    active_window_months: number;
    dormant_window_months: number;
  };
  data_quality: {
    invalid_pan: number;
    invalid_gstin: number;
    missing_pan: number;
    missing_gstin: number;
    missing_address: number;
    missing_pin: number;
  };
  status_trend_12m: Array<{ month: string; active: number; dormant: number; closed: number }>;
}

export interface PagedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface QueryFilter {
  status?: StatusValue | "";
  pin?: string;
  district?: string;
  sector?: string;
  last_inspection_before?: string;
  source_system?: string;
  page?: number;
  page_size?: number;
}

export interface IngestSummary {
  ingested: number;
  auto_linked: number;
  queued_for_review: number;
  new_ubids: number;
  dq_issues: number;
  errors?: string[];
}

export interface QualityMetrics {
  by_source: Array<{
    source_system: string;
    total: number;
    missing_pan: number;
    missing_gstin: number;
    invalid_pan: number;
    invalid_gstin: number;
    missing_address: number;
    missing_pin: number;
    duplicates: number;
  }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = await res.text().catch(() => null);
    }
    let msg: string = `${res.status} ${res.statusText}`;
    if (body && typeof body === "object" && "detail" in body) {
      msg = String((body as { detail: unknown }).detail);
    } else if (typeof body === "string" && body) {
      msg = body;
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as unknown as T;
  return (await res.json()) as T;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "",
  );
  if (entries.length === 0) return "";
  return (
    "?" +
    entries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&")
  );
}

export const api = {
  health: () => request<{ status: string }>("/api/health"),

  // Analytics
  analyticsSummary: () => request<AnalyticsSummary>("/api/analytics/summary"),

  // Ingestion
  ingestBatch: (payload: { source_system: string; rows: Record<string, unknown>[] }) =>
    request<IngestSummary>("/api/ingest/batch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ingestCsv: async (file: File, sourceSystem: string) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("source_system", sourceSystem);
    const res = await fetch(`${API_BASE}/api/ingest/csv`, {
      method: "POST",
      body: fd,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as IngestSummary;
  },
  ingestQuality: () => request<QualityMetrics>("/api/ingest/quality"),

  // UBID
  listUbids: (params: {
    status?: string;
    district?: string;
    sector?: string;
    pin?: string;
    page?: number;
    page_size?: number;
  }) =>
    request<PagedResponse<UBIDSummary>>(
      "/api/ubid" +
        qs({
          status: params.status,
          district: params.district,
          sector: params.sector,
          pin: params.pin,
          page: params.page ?? 1,
          page_size: params.page_size ?? 20,
        }),
    ),
  getUbid: (id: string) => request<UBIDDetail>(`/api/ubid/${encodeURIComponent(id)}`),
  searchUbid: (params: {
    pan?: string;
    gstin?: string;
    name?: string;
    pin?: string;
    source_system?: string;
    source_record_id?: string;
  }) => request<{ items: UBIDSummary[] }>("/api/ubid/search" + qs(params)),
  unmergeRecord: (ubidId: string, sourceRecordId: string, reviewerId = "reviewer-1", reason = "") =>
    request<{ new_ubid_id: string }>(
      `/api/ubid/${encodeURIComponent(ubidId)}/unmerge/${encodeURIComponent(sourceRecordId)}`,
      {
        method: "POST",
        body: JSON.stringify({ reviewer_id: reviewerId, reason }),
      },
    ),

  // Review
  reviewLinkage: (params: {
    page?: number;
    page_size?: number;
    min_confidence?: number;
    max_confidence?: number;
  }) =>
    request<PagedResponse<MatchCandidate>>(
      "/api/review/linkage" +
        qs({
          page: params.page ?? 1,
          page_size: params.page_size ?? 20,
          min_confidence: params.min_confidence,
          max_confidence: params.max_confidence,
        }),
    ),
  decideLinkage: (candidateId: string, payload: { decision: "APPROVE" | "REJECT"; reviewer_id: string; reason: string }) =>
    request<{ ok: boolean }>(
      `/api/review/linkage/${encodeURIComponent(candidateId)}`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  reviewStatus: (params: { page?: number; page_size?: number }) =>
    request<PagedResponse<UBIDSummary>>(
      "/api/review/status" + qs({ page: params.page ?? 1, page_size: params.page_size ?? 20 }),
    ),
  decideStatus: (
    ubidId: string,
    payload: {
      decision: "OVERRIDE" | "CONFIRM";
      new_status?: StatusValue;
      reviewer_id: string;
      reason: string;
    },
  ) =>
    request<{ ok: boolean }>(`/api/review/status/${encodeURIComponent(ubidId)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  unmatchedEvents: (params: { page?: number; page_size?: number }) =>
    request<PagedResponse<UnmatchedEventItem>>(
      "/api/review/unmatched-events" +
        qs({ page: params.page ?? 1, page_size: params.page_size ?? 20 }),
    ),
  linkUnmatchedEvent: (
    eventId: string,
    payload: { ubid_id: string; reviewer_id: string; reason: string },
  ) =>
    request<{ ok: boolean }>(
      `/api/review/unmatched-events/${encodeURIComponent(eventId)}/link`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  reviewDecisions: (params: {
    page?: number;
    page_size?: number;
    task_type?: string;
    reviewer_id?: string;
    from?: string;
    to?: string;
  }) =>
    request<PagedResponse<ReviewDecision>>(
      "/api/review/decisions" +
        qs({
          page: params.page ?? 1,
          page_size: params.page_size ?? 20,
          task_type: params.task_type,
          reviewer_id: params.reviewer_id,
          from: params.from,
          to: params.to,
        }),
    ),

  // Events
  eventsForUbid: (ubidId: string) =>
    request<{ items: EventItem[] }>(`/api/events/ubid/${encodeURIComponent(ubidId)}`),
  classify: (ubidId: string) =>
    request<{ status: StatusValue; confidence: number }>(
      `/api/classify/${encodeURIComponent(ubidId)}`,
      { method: "POST" },
    ),

  // Query
  runQuery: (filters: QueryFilter) =>
    request<PagedResponse<UBIDSummary & { last_inspection?: string | null; source_systems?: string[] }>>(
      "/api/query",
      { method: "POST", body: JSON.stringify(filters) },
    ),

  // Audit
  audit: (params: {
    page?: number;
    page_size?: number;
    action?: string;
    actor?: string;
    entity_id?: string;
    from?: string;
    to?: string;
  }) =>
    request<PagedResponse<AuditLogEntry>>(
      "/api/audit" +
        qs({
          page: params.page ?? 1,
          page_size: params.page_size ?? 20,
          action: params.action,
          actor: params.actor,
          entity_id: params.entity_id,
          from: params.from,
          to: params.to,
        }),
    ),
};
