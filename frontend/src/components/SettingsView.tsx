export default function SettingsView({
  themeMode,
  setThemeMode,
  autoSave,
  setAutoSave,
  embedded = false,
}: {
  themeMode: string;
  setThemeMode: (t: string) => void;
  autoSave: boolean;
  setAutoSave: (v: boolean) => void;
  embedded?: boolean;
}) {
  const themes: Array<[string, string, string]> = [
    ['auto', 'Auto', 'Follow system preference'],
    ['light', 'Paper', 'Warm off-white canvas'],
    ['dark', 'Ink', 'Low-glare dark workspace'],
    ['slate', 'Slate', 'Cool editorial blue-gray'],
  ];

  return (
    <div>
      {embedded ? (
        <>
          <h2>Theme &amp; autosave</h2>
          <p className="tag" style={{ marginBottom: 16 }}>
            Adjust workspace appearance and automatic version snapshot capture.
          </p>
        </>
      ) : (
        <>
          <h1>Settings</h1>
          <p className="hint">Quiet by default. Adjust display and version capture preferences.</p>
        </>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ fontWeight: 600, marginBottom: 10 }}>Workspace theme</div>
        <div className="seg" role="radiogroup" aria-label="Workspace theme">
          {themes.map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={themeMode === id}
              className={`seg-btn${themeMode === id ? ' on' : ''}`}
              title={desc}
              onClick={() => setThemeMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="subtle" style={{ marginTop: 10 }}>
          {themes.find(([id]) => id === themeMode)?.[2] || 'Follow system preference'}
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Automatic version snapshots</div>
        <label className="row" style={{ minHeight: 36, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={autoSave}
            onChange={(e) => setAutoSave(e.target.checked)}
            style={{ width: 18, height: 18 }}
          />
          <span>Save automatic version snapshots while writing (8s after edits settle)</span>
        </label>
      </div>
    </div>
  );
}
