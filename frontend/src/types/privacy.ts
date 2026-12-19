export type TabId = 'consent' | 'erasure' | 'breach' | 'scope' | 'arch';

export interface SubjectProfile {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  city?: string;
}

export interface ConsentItem {
  purpose: string;
  label: string;
  fields: string[];
  description: string;
  enforced_endpoint: string;
  status: 'granted' | 'withdrawn';
  updated_at: string | null;
}

export interface ConsentsResponse {
  user: SubjectProfile;
  consents: ConsentItem[];
  guidance: string;
}

export interface AuditEntry {
  id: number;
  user_id: string;
  purpose: string;
  action: 'granted' | 'withdrawn';
  actor: string;
  timestamp: string;
  prev_hash: string;
  entry_hash: string;
}

export interface ChainVerifyResponse {
  valid: boolean;
  total_entries: number;
  broken_at_id: number | null;
  tip_hash: string | null;
  checked_at: string;
}

export interface LineageLayer {
  layer: string;
  location: string;
  records_found: number;
  fields: string[];
  status: string;
  erasable: boolean;
  note: string;
}

export interface LineageResponse {
  user_id: string;
  phone_formats_tracked: string[];
  layers: LineageLayer[];
  scanned_at: string;
  guidance: string;
  error?: string;
}

export interface RetentionSchedule {
  id: number;
  user_id: string;
  data_category: string;
  scheduled_expiry_at: string;
  advance_notice_sent: number;
  advance_notice_at: string | null;
  status: string;
}

export interface ErasureCertificate {
  cert_id: string;
  user_id: string;
  trigger_type: string;
  created_at: string;
  layers_summary: Array<{ layer: string; action: string; count: number }>;
  retained_exceptions: Array<{ layer: string; reason: string; mitigation: string }>;
  fk_integrity_ok: boolean;
  cert_hash: string;
  guidance: string;
}

export interface ErasureHistoryResponse {
  certificates: ErasureCertificate[];
  retention_schedules: RetentionSchedule[];
}

export interface BreachIncident {
  incident_id: string;
  detected_at: string;
  source_endpoint: string;
  actor: string;
  table_name: string;
  rows_exposed: number;
  affected_users_count: number;
  affected_users_sample: string[];
  includes_user_402: boolean;
  exposed_fields: string[];
  user_alert_text: string;
  regulator_draft: Record<string, unknown>;
  status: string;
}
