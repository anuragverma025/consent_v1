import { useState } from 'react';
import { privacyApi } from '../api/privacyApi';
import type { AuditEntry, ChainVerifyResponse, ConsentItem } from '../types/privacy';

interface ConsentPanelProps {
  subjectId: string;
  consents: ConsentItem[];
  auditEntries: AuditEntry[];
  onRefresh: () => Promise<void>;
}

export function ConsentPanel({ subjectId, consents, auditEntries, onRefresh }: ConsentPanelProps) {
  const [marketingResult, setMarketingResult] = useState<{ status: number; data: Record<string, unknown> } | null>(null);
  const [chainResult, setChainResult] = useState<ChainVerifyResponse | null>(null);

  async function handleToggle(purpose: string, nextAction: 'granted' | 'withdrawn') {
    await privacyApi.setConsent(subjectId, purpose, nextAction);
    await onRefresh();
  }

  async function handleTestMarketing() {
    const res = await privacyApi.testMarketingSend(subjectId);
    setMarketingResult(res);
  }

  async function handleVerifyChain() {
    const { data } = await privacyApi.verifyChain();
    setChainResult(data);
  }

  return (
    <>
      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Purpose-by-Purpose Consent Controls</h2>
          <button className="btn-warn" onClick={handleTestMarketing}>
            <span>Test Live Action: POST /api/marketing/send/{subjectId}</span>
          </button>
        </div>

        {marketingResult && (
          <div
            className="card"
            style={{
              marginBottom: 14,
              borderColor: marketingResult.status === 200 ? '#a7f3d0' : '#fecaca',
              background: marketingResult.status === 200 ? '#ecfdf5' : '#fef2f2',
            }}
          >
            <span className={`badge ${marketingResult.status === 200 ? 'bg-green' : 'bg-red'}`}>
              HTTP {marketingResult.status}
            </span>{' '}
            <strong>
              {marketingResult.status === 200
                ? 'Allowed by middleware (consent granted)'
                : 'BLOCKED by privacy middleware (consent withdrawn)'}
            </strong>
            <pre>{JSON.stringify(marketingResult.data, null, 2)}</pre>
          </div>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Purpose</th>
                <th>Data Fields</th>
                <th>Enforced On</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {consents.map((c) => {
                const isGranted = c.status === 'granted';
                return (
                  <tr key={c.purpose}>
                    <td>
                      <strong>{c.label}</strong>
                      <br />
                      <span className="sub">{c.description}</span>
                    </td>
                    <td className="mono">{c.fields.join(', ')}</td>
                    <td>
                      <code className="nowrap">{c.enforced_endpoint}</code>
                    </td>
                    <td className="nowrap">
                      <span className={`badge ${isGranted ? 'bg-green' : 'bg-red'}`}>
                        {c.status.toUpperCase()}
                      </span>
                      <br />
                      <span className="sub mono">{c.updated_at || ''}</span>
                    </td>
                    <td>
                      <button
                        className={isGranted ? 'btn-danger' : 'btn-success'}
                        onClick={() => handleToggle(c.purpose, isGranted ? 'withdrawn' : 'granted')}
                      >
                        {isGranted ? 'Withdraw' : 'Grant'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Tamper-Evident Consent Audit Log (SHA-256 Hash Chain)</h2>
          <button className="btn-ghost" onClick={handleVerifyChain}>
            Verify Chain Integrity
          </button>
        </div>

        {chainResult && (
          <div style={{ marginBottom: 12 }}>
            {chainResult.valid ? (
              <>
                <span className="badge bg-green">CHAIN VALID</span> Verified {chainResult.total_entries}{' '}
                hash-linked entries at {chainResult.checked_at}. Tip:{' '}
                <code>{(chainResult.tip_hash || '').slice(0, 16)}...</code>
              </>
            ) : (
              <>
                <span className="badge bg-red">TAMPER DETECTED</span> Chain broken at entry #
                {chainResult.broken_at_id}.
              </>
            )}
          </div>
        )}

        <div className="table-wrap">
          {auditEntries.length === 0 ? (
            <div className="sub">No audit entries for this user yet.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Purpose</th>
                  <th>Action</th>
                  <th>Timestamp</th>
                  <th>Entry Hash (SHA-256)</th>
                </tr>
              </thead>
              <tbody>
                {auditEntries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.id}</td>
                    <td className="mono">{e.purpose}</td>
                    <td>
                      <span className={`badge ${e.action === 'granted' ? 'bg-green' : 'bg-red'}`}>
                        {e.action.toUpperCase()}
                      </span>
                    </td>
                    <td className="mono nowrap">{e.timestamp}</td>
                    <td className="mono">{e.entry_hash.slice(0, 24)}...</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
