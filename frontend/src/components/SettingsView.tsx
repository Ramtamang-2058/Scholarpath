export default function SettingsView({
  themeMode,
  setThemeMode,
  autoSave,
  setAutoSave,
}: {
  themeMode: string;
  setThemeMode: (t: string) => void;
  autoSave: boolean;
  setAutoSave: (v: boolean) => void;
}) {
  const themes: Array<[string, string, string]> = [
    ['auto', 'Match my device', ''],
    ['light', 'Paper', ''],
    ['dark', 'Ink', ''],
    ['slate', 'Slate', 'Premium'],
  ];

  return (
    <div>
      <h1>Settings</h1>
      <p className="hint">Quiet by default. Adjust display and version capture preferences.</p>

      <div className="set">Theme</div>
      <div className="row">
        {themes.map(([id, label, badge]) => (
          <button
            key={id}
            type="button"
            className={themeMode === id ? 'b' : 'g'}
            aria-pressed={themeMode === id}
            onClick={() => setThemeMode(id)}
          >
            {label}
            {badge && <span className="badge" style={{ marginLeft: 8, color: 'inherit' }}>{badge}</span>}
          </button>
        ))}
      </div>

      <div className="set">Versions</div>
      <label className="row" style={{ minHeight: 44, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={autoSave}
          onChange={(e) => setAutoSave(e.target.checked)}
          style={{ width: 20, height: 20 }}
        />
        Save automatic version snapshots while I write (every 8s of idle after edits)
      </label>

      <div className="set">Plan</div>
      <div className="plans">
        <div>
          <b>Free</b>
          <ul>
            <li>1 active document</li>
            <li>AI points and source lines</li>
            <li>AI draft reference (20 / month)</li>
            <li>30 days of version history</li>
            <li>Markdown &amp; plain-text export</li>
          </ul>
        </div>
        <div>
          <b>Premium</b>
          <ul>
            <li>Unlimited documents</li>
            <li>Unlimited AI drafts &amp; screening</li>
            <li>Full version history</li>
            <li>Word (.docx) &amp; journal templates</li>
            <li>All themes including Slate</li>
          </ul>
        </div>
      </div>
      <p className="tag" style={{ marginTop: 12 }}>
        Your own writing and exports are never locked behind a paywall.
      </p>
    </div>
  );
}
