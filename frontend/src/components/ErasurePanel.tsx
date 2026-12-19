import { downloadJson, privacyApi } from '../api/privacyApi';
import type { ErasureHistoryResponse, LineageResponse } from '../types/privacy';

interface ErasurePanelProps {
  subjectId: string;
  lineage: LineageResponse | null;
  history: ErasureHistoryResponse | null;
  onRefresh: () => Promise<void>;
}

function getStatusBadgeClass(status: string): string {
  if (status.includes('active')) return 'bg-red';
  if (
    status.includes('anonymised') ||
    status.includes('erased') ||
    status.includes('redacted') ||
    status === 'none' ||
    status === 'absent'
  ) {
    return 'bg-green';
  }
  return 'bg-amber';
}

export function ErasurePanel({ subjectId, lineage, history, onRefresh }: ErasurePanelProps) {
  async function handleNotice() {
    const { data } = await privacyApi.simulateRetentionNotice(subjectId);
    alert(data.notice);
    await onRefresh();
  }

  async function handleErase(triggerType: 'on_demand' | 'retention_expiry') {
    const { data } = await privacyApi.eraseUserData(subjectId, triggerType);
    if (data.error) {
      alert(data.error);
      return;
    }
    await onRefresh();
  }

  return (
    <>
      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Multi-Layer Data Lineage Map</h2>
          <div className="row-actions">
            <button className="btn-ghost" onClick={onRefresh}>Rescan Layers</button>
            <button className="btn-warn" onClick={handleNotice}>Simulate Advance Notice</button>
            <button className="btn-warn" onClick={() => handleErase('retention_expiry')}>
              Execute Retention Expiry
            </button>
            <button className="btn-danger" onClick={() => handleErase('on_demand')}>
              Erase / Anonymise On Demand
            </button>
          </div>
        </div>

        {!lineage ? (
          <div className="sub">Loading lineage...</div>
        ) : lineage.error ? (
          <div className="badge bg-red">{lineage.error}</div>
        ) : (
          <>
            <p className="sub" style={{ marginBottom: 12 }}>
              Tracked phone formats: <code>{lineage.phone_formats_tracked.join(' | ')}</code>
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Storage Layer</th>
                    <th>Location</th>
                    <th>Records</th>
                    <th>Status</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {lineage.layers.map((l) => (
                    <tr key={l.layer}>
                      <td className="mono nowrap">{l.layer}</td>
                      <td className="mono">{l.location}</td>
                      <td><strong>{l.records_found}</strong></td>
                      <td>
                        <span className={`badge ${getStatusBadgeClass(l.status)}`}>{l.status}</span>
                      </td>
                      <td>{l.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2>Retention Schedules &amp; Erasure Certificates</h2>
        <h3>Scheduled Retention</h3>
        {!history || history.retention_schedules.length === 0 ? (
          <div className="sub">No retention schedule entries for this subject.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Scheduled Expiry</th>
                  <th>Advance Notice Sent</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.retention_schedules.map((s) => (
                  <tr key={s.id}>
                    <td>{s.data_category}</td>
                    <td className="mono nowrap">{s.scheduled_expiry_at}</td>
                    <td>{s.advance_notice_sent ? `Yes (${s.advance_notice_at})` : 'No'}</td>
                    <td><span className="badge bg-blue">{s.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 style={{ marginTop: 18 }}>Erasure Certificates (Guidance Evidence)</h3>
        {!history || history.certificates.length === 0 ? (
          <div className="sub">No erasure certificates issued yet for this subject.</div>
        ) : (
          history.certificates.map((c) => (
            <div key={c.cert_id} className="card" style={{ background: 'var(--bg-page)' }}>
              <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                <strong>{c.cert_id}</strong>
                <div className="row-actions">
                  <span className={`badge ${c.fk_integrity_ok ? 'bg-green' : 'bg-red'}`}>
                    FK Integrity: {c.fk_integrity_ok ? 'PASS' : 'FAIL'}
                  </span>
                  <button className="btn-ghost" onClick={() => downloadJson(`${c.cert_id}.json`, c)}>
                    Download JSON
                  </button>
                </div>
              </div>
              <div className="sub">
                Trigger: {c.trigger_type} &bull; Created: {c.created_at} &bull; SHA-256:{' '}
                <code>{c.cert_hash.slice(0, 20)}...</code>
              </div>
              <pre>
                {JSON.stringify(
                  {
                    layers_summary: c.layers_summary,
                    retained_exceptions: c.retained_exceptions,
                    guidance: c.guidance,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          ))
        )}
      </div>
    </>
  );
}
