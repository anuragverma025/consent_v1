import { downloadJson, privacyApi } from '../api/privacyApi';
import type { BreachIncident } from '../types/privacy';

interface BreachPanelProps {
  incidents: BreachIncident[];
  onRefresh: () => Promise<void>;
}

export function BreachPanel({ incidents, onRefresh }: BreachPanelProps) {
  async function handleScan() {
    const { data } = await privacyApi.scanAccessLog();
    alert(`Scanned ${data.scanned} access.log lines. New incidents detected: ${data.new_incidents}`);
    await onRefresh();
  }

  async function handleSimulateBulkExport() {
    await privacyApi.simulateBulkExport();
    await onRefresh();
  }

  return (
    <div className="card">
      <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0 }}>Breach Detection &amp; Plain-Language Reporting</h2>
        <div className="row-actions">
          <button className="btn-ghost" onClick={handleScan}>Scan access.log</button>
          <button className="btn-danger" onClick={handleSimulateBulkExport}>
            Simulate Bulk Export: GET /api/admin/export?table=users
          </button>
        </div>
      </div>

      {incidents.length === 0 ? (
        <div className="sub">
          No breach incidents recorded yet. Click "Simulate Bulk Export" or "Scan access.log".
        </div>
      ) : (
        incidents.map((inc) => (
          <div key={inc.incident_id} className="card" style={{ background: 'var(--bg-page)', borderColor: '#fecaca' }}>
            <div className="row-actions" style={{ justifyContent: 'space-between' }}>
              <strong>
                {inc.incident_id} &mdash; {inc.source_endpoint}
              </strong>
              <div className="row-actions">
                <span className="badge bg-red">
                  {inc.rows_exposed} rows exposed ({inc.affected_users_count} people)
                </span>
                <button
                  className="btn-ghost"
                  onClick={() => downloadJson(`${inc.incident_id}_regulator_draft.json`, inc.regulator_draft)}
                >
                  Download Regulator Draft
                </button>
              </div>
            </div>
            <div className="sub">
              Detected: {inc.detected_at} &bull; Actor: <code>{inc.actor}</code> &bull; Includes{' '}
              <code>user_402</code>: <strong>{inc.includes_user_402 ? 'YES' : 'NO'}</strong>
            </div>
            <p>
              <strong>Exposed Fields:</strong> <code>{inc.exposed_fields.join(', ')}</code>
            </p>
            <p>
              <strong>Plain-Language User Alert:</strong>
              <br />
              {inc.user_alert_text}
            </p>
            <details>
              <summary style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 600 }}>
                View Structured Regulator Incident Report Draft (Guidance)
              </summary>
              <pre>{JSON.stringify(inc.regulator_draft, null, 2)}</pre>
            </details>
          </div>
        ))
      )}
    </div>
  );
}
