import { useState } from 'react';
import { privacyApi } from '../api/privacyApi';

interface ArchitecturePanelProps {
  subjectId: string;
}

type QueryMode = 'marketing' | 'export' | 'orders';

interface TraceState {
  phase: 0 | 1 | 2 | 3 | 4;
  mode: QueryMode;
  status: number | null;
  data: Record<string, unknown> | null;
  steps: Array<{ num: number; title: string; detail: string; state: 'done' | 'blocked' | 'alert' | 'skipped' }>;
}

export function ArchitecturePanel({ subjectId }: ArchitecturePanelProps) {
  const [mode, setMode] = useState<QueryMode>('marketing');
  const [trace, setTrace] = useState<TraceState>({
    phase: 0,
    mode: 'marketing',
    status: null,
    data: null,
    steps: [],
  });
  const [running, setRunning] = useState(false);

  async function toggleMarketingAndTrace(action: 'granted' | 'withdrawn') {
    await privacyApi.setConsent(subjectId, 'marketing_sms', action);
    setMode('marketing');
    await executeTrace('marketing');
  }

  async function executeTrace(selectedMode: QueryMode = mode) {
    if (running) return;
    setRunning(true);
    setTrace({ phase: 1, mode: selectedMode, status: null, data: null, steps: [] });

    await new Promise((r) => setTimeout(r, 180));
    setTrace((prev) => ({ ...prev, phase: 2 }));

    if (selectedMode === 'marketing') {
      const res = await privacyApi.testMarketingSend(subjectId);
      const allowed = res.status === 200;
      await new Promise((r) => setTimeout(r, 180));
      setTrace({
        phase: 4,
        mode: 'marketing',
        status: res.status,
        data: res.data,
        steps: [
          {
            num: 1,
            title: 'Intercept',
            detail: `POST /api/marketing/send/${subjectId} hit privacy_proxy.py (:8080).`,
            state: 'done',
          },
          {
            num: 2,
            title: 'Policy Check',
            detail: `Queried shop.db -> consent_state for (${subjectId}, marketing_sms).`,
            state: 'done',
          },
          allowed
            ? {
                num: 3,
                title: 'Forwarded',
                detail: 'Consent is GRANTED. Proxied to app.py (:8000) -> HTTP 200.',
                state: 'done',
              }
            : {
                num: 3,
                title: 'Blocked (403)',
                detail: 'Consent is WITHDRAWN. Blocked at proxy; app.py never called.',
                state: 'blocked',
              },
          allowed
            ? {
                num: 4,
                title: 'Storage Write',
                detail: 'app.py read users & appended marketing_sms_sent to logs/app.log.',
                state: 'done',
              }
            : {
                num: 4,
                title: 'Protected',
                detail: 'Zero SMS sent; logs/app.log protected from unauthorised send.',
                state: 'skipped',
              },
        ],
      });
    } else if (selectedMode === 'export') {
      const r = await fetch('/api/admin/export?table=users');
      const rows = (await r.json()) as unknown[];
      await new Promise((r) => setTimeout(r, 180));
      setTrace({
        phase: 4,
        mode: 'export',
        status: r.status,
        data: { endpoint: 'GET /api/admin/export?table=users', rows_returned: rows.length, breach_logged: true },
        steps: [
          { num: 1, title: 'Intercept', detail: 'GET /api/admin/export?table=users hit proxy (:8080).', state: 'done' },
          { num: 2, title: 'Forward', detail: 'Proxied to app.py (:8000) which queried SELECT * FROM users.', state: 'done' },
          { num: 3, title: 'Anomaly Flag', detail: `Proxy detected bulk export (${rows.length} rows > threshold 25).`, state: 'alert' },
          { num: 4, title: 'Incident Logged', detail: 'Recorded in breach_incidents with user alert & regulator draft.', state: 'alert' },
        ],
      });
    } else {
      const r = await fetch(`/api/orders/${encodeURIComponent(subjectId)}`);
      const rows = (await r.json()) as unknown[];
      await new Promise((r) => setTimeout(r, 180));
      setTrace({
        phase: 4,
        mode: 'orders',
        status: r.status,
        data: { endpoint: `GET /api/orders/${subjectId}`, orders_count: rows.length, sample: rows.slice(0, 2) },
        steps: [
          { num: 1, title: 'Intercept', detail: `GET /api/orders/${subjectId} hit proxy (:8080).`, state: 'done' },
          { num: 2, title: 'Pass-Through', detail: 'Non-marketing read endpoint forwarded to app.py (:8000).', state: 'done' },
          { num: 3, title: 'DB Query', detail: `app.py queried shop.db -> orders (${rows.length} rows).`, state: 'done' },
          { num: 4, title: 'FK Intact', detail: 'Order amounts & items remain linked even after PII anonymisation.', state: 'done' },
        ],
      });
    }

    setRunning(false);
  }

  const allowed = trace.mode === 'marketing' && trace.status === 200;
  const blocked = trace.mode === 'marketing' && trace.status === 403;
  const isExport = trace.mode === 'export' && trace.phase === 4;
  const isOrders = trace.mode === 'orders' && trace.phase === 4;

  return (
    <>
      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0 }}>Drop-In Middleware Architecture (Zero-Rewrite Pattern)</h2>
            <div className="sub">
              Test different request paths live to see how <code>privacy_proxy.py</code> routes, blocks, or audits traffic
            </div>
          </div>
          <div className="row-actions">
            <select value={mode} onChange={(e) => setMode(e.target.value as QueryMode)}>
              <option value="marketing">POST /api/marketing/send/{subjectId} (Consent Gate)</option>
              <option value="export">GET /api/admin/export?table=users (Breach Monitor)</option>
              <option value="orders">GET /api/orders/{subjectId} (FK-Safe Read)</option>
            </select>
            <button className="btn-primary" onClick={() => executeTrace(mode)} disabled={running}>
              {running ? 'Tracing...' : 'Run Live Query Trace'}
            </button>
          </div>
        </div>

        <div className="row-actions" style={{ marginBottom: 12 }}>
          <span className="sub">Quick Consent Demo for <code>marketing_sms</code>:</span>
          <button className="btn-success" onClick={() => toggleMarketingAndTrace('granted')}>
            Grant &amp; Trace (200 OK)
          </button>
          <button className="btn-danger" onClick={() => toggleMarketingAndTrace('withdrawn')}>
            Withdraw &amp; Trace (403 Blocked)
          </button>
        </div>

        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-page)', padding: 16 }}>
          <svg viewBox="0 0 920 250" preserveAspectRatio="xMidYMid meet" style={{ width: '100%', height: 'auto', minWidth: 560, display: 'block', fontFamily: 'var(--font-sans)' }}>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker id="arrow-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
              </marker>
              <marker id="arrow-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
              </marker>
              <marker id="arrow-amber" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
              </marker>
            </defs>

            {/* Client */}
            <rect
              x="16"
              y="75"
              width="150"
              height="84"
              rx="8"
              fill={trace.phase >= 1 ? '#eff6ff' : '#ffffff'}
              stroke={trace.phase >= 1 ? '#1d4ed8' : '#cbd5e1'}
              strokeWidth={trace.phase >= 1 ? '2.5' : '1.5'}
            />
            <text x="91" y="106" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">Client / API Caller</text>
            <text x="91" y="126" textAnchor="middle" fontSize="11" fill="#64748b">Browser &amp; REST</text>
            <text x="91" y="142" textAnchor="middle" fontSize="11" fill="#1d4ed8">http://localhost:8080</text>

            <line
              x1="166"
              y1="117"
              x2="224"
              y2="117"
              stroke={trace.phase >= 1 ? '#1d4ed8' : '#64748b'}
              strokeWidth={trace.phase >= 1 ? '2.5' : '1.5'}
              markerEnd="url(#arrow)"
            />

            {/* Privacy Proxy */}
            <rect
              x="230"
              y="34"
              width="230"
              height="166"
              rx="8"
              fill="#eff6ff"
              stroke={trace.phase >= 2 ? '#1d4ed8' : '#93c5fd'}
              strokeWidth={trace.phase >= 2 ? '2.5' : '1.5'}
            />
            <text x="345" y="60" textAnchor="middle" fontSize="13" fontWeight="700" fill="#1d4ed8">Privacy Middleware Proxy</text>
            <text x="345" y="77" textAnchor="middle" fontSize="11" fill="#334155">privacy_proxy.py (:8080)</text>
            <rect
              x="248"
              y="92"
              width="194"
              height="26"
              rx="5"
              fill={blocked ? '#fef2f2' : allowed ? '#ecfdf5' : '#ffffff'}
              stroke={blocked ? '#dc2626' : allowed ? '#059669' : '#bfdbfe'}
            />
            <text x="345" y="109" textAnchor="middle" fontSize="11" fontWeight={trace.mode === 'marketing' && trace.phase >= 2 ? '700' : '400'} fill="#0f172a">
              1. Consent Gate (403 if withdrawn)
            </text>
            <rect
              x="248"
              y="124"
              width="194"
              height="26"
              rx="5"
              fill={isExport ? '#fffbeb' : '#ffffff'}
              stroke={isExport ? '#d97706' : '#bfdbfe'}
            />
            <text x="345" y="141" textAnchor="middle" fontSize="11" fontWeight={isExport ? '700' : '400'} fill="#0f172a">
              2. Bulk Export Breach Monitor
            </text>
            <rect x="248" y="156" width="194" height="26" rx="5" fill="#ffffff" stroke="#bfdbfe" />
            <text x="345" y="173" textAnchor="middle" fontSize="11" fill="#0f172a">3. SHA-256 Audit &amp; Erasure API</text>

            {/* Proxy -> Seed App */}
            <line
              x1="460"
              y1="90"
              x2="520"
              y2="90"
              stroke={allowed || isOrders ? '#059669' : isExport ? '#d97706' : blocked ? '#dc2626' : '#64748b'}
              strokeWidth={trace.phase === 4 ? '2.5' : '1.5'}
              strokeDasharray={blocked ? '5,4' : undefined}
              markerEnd={
                allowed || isOrders
                  ? 'url(#arrow-green)'
                  : isExport
                    ? 'url(#arrow-amber)'
                    : blocked
                      ? 'url(#arrow-red)'
                      : 'url(#arrow)'
              }
            />
            <text
              x="490"
              y="82"
              textAnchor="middle"
              fontSize="10"
              fill={blocked ? '#dc2626' : isExport ? '#b45309' : '#047857'}
              fontWeight="700"
            >
              {blocked ? 'BLOCKED' : isExport ? 'MONITORED' : 'If Granted'}
            </text>

            {/* Proxy -> Governance Engine */}
            <line
              x1="460"
              y1="158"
              x2="520"
              y2="178"
              stroke={isExport ? '#d97706' : trace.phase >= 2 ? '#1d4ed8' : '#64748b'}
              strokeWidth={trace.phase >= 2 ? '2' : '1.5'}
              markerEnd={isExport ? 'url(#arrow-amber)' : 'url(#arrow)'}
            />

            {/* Seed App */}
            <rect
              x="526"
              y="42"
              width="170"
              height="86"
              rx="8"
              fill={allowed || isOrders ? '#ecfdf5' : isExport ? '#fffbeb' : '#ffffff'}
              stroke={allowed || isOrders ? '#059669' : isExport ? '#d97706' : '#cbd5e1'}
              strokeWidth={allowed || isOrders || isExport ? '2.5' : '1.5'}
              opacity={blocked ? 0.55 : 1}
            />
            <text x="611" y="72" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">Unmodified Seed App</text>
            <text x="611" y="90" textAnchor="middle" fontSize="11" fill="#64748b">app.py (:8000)</text>
            <text x="611" y="108" textAnchor="middle" fontSize="11" fill={blocked ? '#dc2626' : '#047857'}>
              {blocked ? 'Protected (Not Called)' : 'Zero code changes'}
            </text>

            {/* Governance Engine */}
            <rect
              x="526"
              y="144"
              width="170"
              height="72"
              rx="8"
              fill={isExport ? '#fffbeb' : trace.phase >= 2 ? '#eff6ff' : '#ffffff'}
              stroke={isExport ? '#d97706' : trace.phase >= 2 ? '#1d4ed8' : '#cbd5e1'}
              strokeWidth={trace.phase >= 2 ? '2' : '1.5'}
            />
            <text x="611" y="170" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#0f172a">Governance Engine</text>
            <text x="611" y="188" textAnchor="middle" fontSize="11" fill="#64748b">privacy_engine.py</text>
            <text x="611" y="203" textAnchor="middle" fontSize="10.5" fill="#64748b">Lineage &amp; Hash Chain</text>

            <line
              x1="696"
              y1="85"
              x2="742"
              y2="115"
              stroke={allowed || isOrders ? '#059669' : '#64748b'}
              strokeWidth={allowed || isOrders ? '2.5' : '1.5'}
              strokeDasharray={blocked ? '5,4' : undefined}
              markerEnd={allowed || isOrders ? 'url(#arrow-green)' : 'url(#arrow)'}
            />
            <line
              x1="696"
              y1="180"
              x2="742"
              y2="145"
              stroke={isExport ? '#d97706' : trace.phase >= 2 ? '#1d4ed8' : '#64748b'}
              strokeWidth="1.5"
              markerEnd={isExport ? 'url(#arrow-amber)' : 'url(#arrow)'}
            />

            {/* Storage */}
            <rect
              x="748"
              y="64"
              width="156"
              height="132"
              rx="8"
              fill={allowed || isOrders ? '#ecfdf5' : isExport ? '#fffbeb' : '#ffffff'}
              stroke={allowed || isOrders ? '#059669' : isExport ? '#d97706' : '#cbd5e1'}
              strokeWidth={allowed || isOrders || isExport ? '2' : '1.5'}
            />
            <text x="826" y="90" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">Real Data Layers</text>
            <text x="826" y="112" textAnchor="middle" fontSize="11" fill="#334155">shop.db (SQLite + FK)</text>
            <text x="826" y="130" textAnchor="middle" fontSize="11" fill="#334155">logs/app.log &amp; access.log</text>
            <text x="826" y="148" textAnchor="middle" fontSize="11" fill="#334155">cache &amp; analytics JSON</text>
            <text x="826" y="166" textAnchor="middle" fontSize="11" fill="#334155">exports JSON</text>
            <text x="826" y="184" textAnchor="middle" fontSize="10.5" fill="#b45309">backups (immutable flag)</text>
          </svg>
        </div>

        {trace.steps.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h3>Live Execution Trace ({subjectId})</h3>
            <div className="trace-grid" style={{ marginBottom: 14 }}>
              {trace.steps.map((s) => (
                <div
                  key={s.num}
                  className="scope-box"
                  style={{
                    borderColor:
                      s.state === 'blocked'
                        ? '#fecaca'
                        : s.state === 'alert'
                          ? '#fde68a'
                          : s.state === 'done'
                            ? '#a7f3d0'
                            : '#e2e8f0',
                    background:
                      s.state === 'blocked'
                        ? '#fef2f2'
                        : s.state === 'alert'
                          ? '#fffbeb'
                          : s.state === 'done'
                            ? '#ecfdf5'
                            : '#f8fafc',
                  }}
                >
                  <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <h4>{s.num}. {s.title}</h4>
                    <span
                      className={`badge ${
                        s.state === 'blocked'
                          ? 'bg-red'
                          : s.state === 'done'
                            ? 'bg-green'
                            : 'bg-amber'
                      }`}
                    >
                      {s.state.toUpperCase()}
                    </span>
                  </div>
                  <p>{s.detail}</p>
                </div>
              ))}
            </div>
            <pre>{JSON.stringify(trace.data, null, 2)}</pre>
          </div>
        )}
      </div>

      <div className="scope-grid">
        <div className="card" style={{ marginBottom: 0 }}>
          <h2>How Query Processing Works</h2>
          <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
            <li><strong>Intercept:</strong> Request hits <code>privacy_proxy.py</code> on port <code>8080</code> before reaching <code>app.py</code>.</li>
            <li><strong>Consent Check:</strong> For <code>POST /api/marketing/send/&lt;id&gt;</code>, middleware queries <code>consent_state</code> for <code>marketing_sms</code>.</li>
            <li><strong>Enforce:</strong> If <code>withdrawn</code>, proxy blocks with <code>HTTP 403</code>; if <code>granted</code>, forwards to <code>app.py:8000</code>.</li>
            <li><strong>Breach Monitor:</strong> On <code>GET /api/admin/export</code>, proxy inspects row count (&gt;25) and records affected users &amp; exposed fields.</li>
          </ol>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h2>How Multi-Layer Erasure Works</h2>
          <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
            <li><strong>Normalize Identifiers:</strong> Generates all 4 phone formats from <code>seed.py</code> plus name, email, and address.</li>
            <li><strong>FK-Safe Anonymisation:</strong> Redacts PII columns in <code>users</code>, <code>orders</code>, and <code>tickets</code> while keeping <code>order_id</code>, <code>item</code>, and <code>amount</code> intact (<code>PRAGMA foreign_key_check</code> = PASS).</li>
            <li><strong>JSON &amp; Log Scrubbing:</strong> Deletes <code>marketing_list</code>, <code>session_cache.json</code>, <code>analytics</code>, and redacts <code>app.log</code> lines.</li>
            <li><strong>Certificate &amp; Exceptions:</strong> Outputs hashed <code>CERT-...</code> and flags immutable backups as <code>retained_immutable_backup</code>.</li>
          </ol>
        </div>
      </div>
    </>
  );
}
