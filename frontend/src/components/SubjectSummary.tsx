import type { SubjectProfile } from '../types/privacy';

interface SubjectSummaryProps {
  user: SubjectProfile;
  subjectId: string;
  grantedText: string;
  layersCount: number | string;
  incidentsCount: number | string;
}

export function SubjectSummary({
  user,
  subjectId,
  grantedText,
  layersCount,
  incidentsCount,
}: SubjectSummaryProps) {
  const displayName = user.name || subjectId;
  const initials = displayName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="profile-card">
      <div className="subject-info">
        <div className="avatar">{initials}</div>
        <div>
          <div>
            <strong>{displayName}</strong> &nbsp;<code>{user.id || subjectId}</code>
          </div>
          <div className="subject-meta">
            <span>Email: <strong>{user.email || 'N/A'}</strong></span>
            <span>&bull; Phone: <strong>{user.phone || 'N/A'}</strong></span>
            <span>&bull; City: <strong>{user.city || 'N/A'}</strong></span>
          </div>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi">
          <div className="kpi-label">Consents Granted</div>
          <div className="kpi-val" style={{ color: '#047857' }}>{grantedText}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Storage Layers</div>
          <div className="kpi-val" style={{ color: '#1d4ed8' }}>{layersCount}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Breach Incidents</div>
          <div className="kpi-val" style={{ color: '#b91c1c' }}>{incidentsCount}</div>
        </div>
      </div>
    </div>
  );
}
