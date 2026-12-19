interface TopBarProps {
  userIdInput: string;
  onUserIdChange: (value: string) => void;
  onLoadSubject: () => void;
}

export function TopBar({ userIdInput, onUserIdChange, onLoadSubject }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <h1>Drop-In Privacy Governance Engine</h1>
        <div className="sub">Operational consent enforcement, multi-layer erasure, and breach reporting</div>
      </div>
      <div className="user-bar">
        <label htmlFor="userIdInput">Subject ID</label>
        <input
          id="userIdInput"
          value={userIdInput}
          onChange={(e) => onUserIdChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onLoadSubject()}
          style={{ width: 112 }}
        />
        <button className="btn-primary" onClick={onLoadSubject}>
          Load Subject
        </button>
      </div>
    </header>
  );
}
