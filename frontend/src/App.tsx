import { useCallback, useEffect, useState } from 'react';
import { privacyApi } from './api/privacyApi';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { BreachPanel } from './components/BreachPanel';
import { ConsentPanel } from './components/ConsentPanel';
import { ErasurePanel } from './components/ErasurePanel';
import { ScopePanel } from './components/ScopePanel';
import { Sidebar } from './components/Sidebar';
import { SubjectSummary } from './components/SubjectSummary';
import { TopBar } from './components/TopBar';
import type {
  AuditEntry,
  BreachIncident,
  ConsentItem,
  ErasureHistoryResponse,
  LineageResponse,
  SubjectProfile,
  TabId,
} from './types/privacy';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('consent');
  const [userIdInput, setUserIdInput] = useState('user_402');
  const [subjectId, setSubjectId] = useState('user_402');

  const [user, setUser] = useState<SubjectProfile>({ id: 'user_402' });
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [lineage, setLineage] = useState<LineageResponse | null>(null);
  const [erasureHistory, setErasureHistory] = useState<ErasureHistoryResponse | null>(null);
  const [incidents, setIncidents] = useState<BreachIncident[]>([]);

  const loadAll = useCallback(async (targetId: string) => {
    const cleanId = targetId.trim() || 'user_402';
    const [cRes, aRes, lRes, eRes, bRes] = await Promise.all([
      privacyApi.getConsents(cleanId),
      privacyApi.getAuditLog(cleanId),
      privacyApi.getLineage(cleanId),
      privacyApi.getErasureHistory(cleanId),
      privacyApi.getBreachIncidents(),
    ]);
    setUser(cRes.data.user || { id: cleanId });
    setConsents(cRes.data.consents || []);
    setAuditEntries(aRes.data.entries || []);
    setLineage(lRes.data);
    setErasureHistory(eRes.data);
    setIncidents(bRes.data.incidents || []);
  }, []);

  useEffect(() => {
    void loadAll(subjectId);
  }, [subjectId, loadAll]);

  const grantedCount = consents.filter((c) => c.status === 'granted').length;
  const grantedText = consents.length ? `${grantedCount} / ${consents.length}` : '-';

  return (
    <div className="app-shell">
      <Sidebar activeTab={activeTab} onSelectTab={setActiveTab} />
      <div className="main-col">
        <TopBar
          userIdInput={userIdInput}
          onUserIdChange={setUserIdInput}
          onLoadSubject={() => setSubjectId(userIdInput.trim() || 'user_402')}
        />
        <main className="content">
          <div className="banner">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <div>
              <strong>Guidance Only:</strong> This tool provides operational privacy enforcement and audit
              evidence over <code>seed_app</code>. It does not constitute legal advice or certify legal
              compliance.
            </div>
          </div>

          <SubjectSummary
            user={user}
            subjectId={subjectId}
            grantedText={grantedText}
            layersCount={lineage?.layers ? lineage.layers.length : '-'}
            incidentsCount={incidents.length}
          />

          {activeTab === 'consent' && (
            <ConsentPanel
              subjectId={subjectId}
              consents={consents}
              auditEntries={auditEntries}
              onRefresh={() => loadAll(subjectId)}
            />
          )}
          {activeTab === 'erasure' && (
            <ErasurePanel
              subjectId={subjectId}
              lineage={lineage}
              history={erasureHistory}
              onRefresh={() => loadAll(subjectId)}
            />
          )}
          {activeTab === 'breach' && (
            <BreachPanel incidents={incidents} onRefresh={() => loadAll(subjectId)} />
          )}
          {activeTab === 'scope' && <ScopePanel />}
          {activeTab === 'arch' && <ArchitecturePanel subjectId={subjectId} />}
        </main>
      </div>
    </div>
  );
}
