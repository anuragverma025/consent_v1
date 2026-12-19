export function ScopePanel() {
  return (
    <div className="card">
      <h2>Explicit Coverage &amp; Honest Limitations</h2>
      <div className="scope-grid">
        <div className="scope-box">
          <h4>Covered Live Across Storage</h4>
          <p>
            <code>shop.db</code> (<code>users</code>, <code>orders</code>, <code>tickets</code>,{' '}
            <code>marketing_list</code>), <code>session_cache.json</code>,{' '}
            <code>analytics/events_*.json</code>, <code>orders_export_*.json</code>,{' '}
            <code>logs/app.log</code> (4 phone formats), and <code>logs/access.log</code>.
          </p>
        </div>
        <div className="scope-box">
          <h4>Foreign-Key Safe Anonymisation</h4>
          <p>
            Non-personal order/financial records in <code>orders</code> and <code>tickets</code>{' '}
            remain intact with zero broken links (verified via <code>PRAGMA foreign_key_check</code>).
          </p>
        </div>
        <div className="scope-box">
          <h4>Retained Exceptions (Not Hidden)</h4>
          <p>
            Immutable backups (<code>users_backup_2026-10-31.json</code>) and copies already sent
            to external third-party SMS/analytics providers cannot be erased in-place and are flagged
            explicitly.
          </p>
        </div>
        <div className="scope-box">
          <h4>Non-Compliance Disclaimer</h4>
          <p>
            All certificates, alerts, and regulator incident drafts are operational guidance and
            audit evidence only—never legal advice or a claim of legal compliance.
          </p>
        </div>
      </div>
    </div>
  );
}
