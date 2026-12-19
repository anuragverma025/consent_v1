import type {
  AuditEntry,
  BreachIncident,
  ChainVerifyResponse,
  ConsentsResponse,
  ErasureHistoryResponse,
  LineageResponse,
} from '../types/privacy';

async function requestJson<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(path, init);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

export const privacyApi = {
  getConsents: (userId: string) =>
    requestJson<ConsentsResponse>(`/privacy/api/consents/${encodeURIComponent(userId)}`),

  setConsent: (userId: string, purpose: string, action: 'granted' | 'withdrawn') =>
    requestJson<ConsentsResponse>(`/privacy/api/consents/${encodeURIComponent(userId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose, action }),
    }),

  testMarketingSend: (userId: string) =>
    requestJson<Record<string, unknown>>(`/api/marketing/send/${encodeURIComponent(userId)}`, {
      method: 'POST',
    }),

  getAuditLog: (userId: string) =>
    requestJson<{ entries: AuditEntry[] }>(`/privacy/api/audit/${encodeURIComponent(userId)}`),

  verifyChain: () =>
    requestJson<ChainVerifyResponse>('/privacy/api/consent/verify'),

  getLineage: (userId: string) =>
    requestJson<LineageResponse>(`/privacy/api/lineage/${encodeURIComponent(userId)}`),

  simulateRetentionNotice: (userId: string) =>
    requestJson<{ notice: string; status: string }>(
      `/privacy/api/retention/notice/${encodeURIComponent(userId)}`,
      { method: 'POST' }
    ),

  eraseUserData: (userId: string, triggerType: 'on_demand' | 'retention_expiry') =>
    requestJson<{ error?: string }>(`/privacy/api/erase/${encodeURIComponent(userId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trigger_type: triggerType }),
    }),

  getErasureHistory: (userId: string) =>
    requestJson<ErasureHistoryResponse>(`/privacy/api/erasure/history/${encodeURIComponent(userId)}`),

  scanAccessLog: () =>
    requestJson<{ scanned: number; new_incidents: number }>('/privacy/api/breach/scan', {
      method: 'POST',
    }),

  simulateBulkExport: async () => {
    await fetch('/api/admin/export?table=users');
  },

  getBreachIncidents: () =>
    requestJson<{ incidents: BreachIncident[] }>('/privacy/api/breach/incidents'),
};

export function downloadJson(filename: string, obj: unknown): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
