import type {
  DashboardStats,
  GlobalFilters,
  Language,
  MapReportItem,
  ModelHealthInfo,
  ReportRecord,
  ReportStatus,
} from '../types/smartcity';

export class ApiError extends Error {
  en: string;
  ar: string;
  status: number;

  constructor(status: number, en: string, ar: string) {
    super(en);
    this.status = status;
    this.en = en;
    this.ar = ar;
  }

  localized(lang: Language): string {
    return lang === 'ar' ? this.ar : this.en;
  }
}

async function handleResponse<T>(resp: Response): Promise<T> {
  if (!resp.ok) {
    let en = `Request failed (${resp.status})`;
    let ar = `فشل الطلب (${resp.status})`;
    try {
      const data = await resp.json();
      if (data?.detail?.en) en = data.detail.en;
      if (data?.detail?.ar) ar = data.detail.ar;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(resp.status, en, ar);
  }
  return resp.json() as Promise<T>;
}

export function filtersToQueryString(filters: Partial<GlobalFilters>, extra?: Record<string, string | number>): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters.priority && filters.priority !== 'all') params.set('priority', filters.priority);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.district && filters.district !== 'all') params.set('district', filters.district);
  if (filters.source && filters.source !== 'all') params.set('source', filters.source);
  if (filters.date_from) params.set('date_from', filters.date_from);
  if (filters.date_to) params.set('date_to', filters.date_to);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchHealth() {
  const resp = await fetch('/api/health');
  return handleResponse<{
    status: string;
    demo_mode: boolean;
    total_reports: number;
    demo_reports: number;
  }>(resp);
}

export async function fetchModelsHealth() {
  const resp = await fetch('/api/health/models');
  return handleResponse<{
    models: ModelHealthInfo[];
    loaded_count: number;
    total_count: number;
  }>(resp);
}

export async function fetchStats(filters: GlobalFilters) {
  const resp = await fetch(`/api/reports/stats${filtersToQueryString(filters)}`);
  return handleResponse<DashboardStats>(resp);
}

export async function fetchMapReports(filters: GlobalFilters, limit = 5000) {
  const resp = await fetch(`/api/reports/map${filtersToQueryString(filters, { limit })}`);
  return handleResponse<{ items: MapReportItem[]; total: number }>(resp);
}

export async function fetchReportsPage(
  filters: GlobalFilters,
  options: { page: number; pageSize: number; sortBy: string; sortDir: 'asc' | 'desc' }
) {
  const resp = await fetch(
    `/api/reports${filtersToQueryString(filters, {
      page: options.page,
      page_size: options.pageSize,
      sort_by: options.sortBy,
      sort_dir: options.sortDir,
    })}`
  );
  return handleResponse<{
    items: ReportRecord[];
    total: number;
    page: number;
    page_size: number;
    total_pages: number;
  }>(resp);
}

export async function fetchReportDetail(id: number) {
  const resp = await fetch(`/api/reports/${id}`);
  return handleResponse<ReportRecord>(resp);
}

export async function submitReport(payload: {
  description: string;
  lat: number;
  lng: number;
  district: string;
  address: string;
  confidenceThreshold: number;
  image?: File | null;
}) {
  const fd = new FormData();
  fd.append('description', payload.description);
  fd.append('lat', String(payload.lat));
  fd.append('lng', String(payload.lng));
  fd.append('district', payload.district);
  fd.append('address', payload.address);
  fd.append('confidence_threshold', String(payload.confidenceThreshold));
  if (payload.image) {
    fd.append('image', payload.image);
  }
  const resp = await fetch('/api/reports', { method: 'POST', body: fd });
  return handleResponse<ReportRecord>(resp);
}

export async function reanalyzeReport(id: number, confidenceThreshold: number) {
  const resp = await fetch(`/api/reports/${id}/reanalyze?confidence_threshold=${confidenceThreshold}`, {
    method: 'POST',
  });
  return handleResponse<ReportRecord>(resp);
}

export async function updateReportStatus(id: number, status: ReportStatus) {
  const resp = await fetch(`/api/reports/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handleResponse<ReportRecord>(resp);
}

export async function bulkUpdateStatus(ids: number[], status: ReportStatus) {
  const resp = await fetch('/api/reports/bulk-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, status }),
  });
  return handleResponse<{ updated: number; status: ReportStatus }>(resp);
}

export async function deleteReport(id: number) {
  const resp = await fetch(`/api/reports/${id}`, { method: 'DELETE' });
  return handleResponse<{ deleted: boolean; id: number }>(resp);
}

export async function runPlaygroundNlp(text: string) {
  const resp = await fetch('/api/playground/nlp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return handleResponse<{
    nlp: {
      category: string;
      raw_label: string;
      confidence: number;
      low_confidence: boolean;
      top_3: Array<{ raw_label: string; category: string; probability: number }>;
      source: string;
      normalized_text: string;
    };
    priority: {
      priority: string;
      probabilities: Record<string, number>;
      priority_source: string;
      contributing_factors: Array<{ key: string; label_en: string; label_ar: string; impact: number }>;
    };
  }>(resp);
}

export async function runPlaygroundVision(image: File, confidenceThreshold: number) {
  const fd = new FormData();
  fd.append('confidence_threshold', String(confidenceThreshold));
  fd.append('image', image);
  const resp = await fetch('/api/playground/vision', { method: 'POST', body: fd });
  return handleResponse<{
    image_width: number;
    image_height: number;
    confidence_threshold: number;
    model_statuses: Record<string, string>;
    detections: ReportRecord['detections'];
    image_url: string;
  }>(resp);
}
