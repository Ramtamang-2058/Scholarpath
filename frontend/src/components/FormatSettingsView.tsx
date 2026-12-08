import type { Project } from '../lib/types';
import SettingsView from './SettingsView';
import TemplateView from './TemplateView';

export type SettingsTab = 'template' | 'prefs';

export default function FormatSettingsView({
  project,
  tab,
  setTab,
  onReload,
  themeMode,
  setThemeMode,
  autoSave,
  setAutoSave,
  toast,
}: {
  project: Project;
  tab: SettingsTab;
  setTab: (t: SettingsTab) => void;
  onReload: () => Promise<void>;
  themeMode: string;
  setThemeMode: (t: string) => void;
  autoSave: boolean;
  setAutoSave: (v: boolean) => void;
  toast: (msg: string) => void;
}) {
  return (
    <div>
      <div className="top">
        <div>
          <h1>Format &amp; Settings</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Configure your document typography, page layout, workspace theme, and version snapshots.
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="Format and settings tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'template'}
            className={`seg-btn${tab === 'template' ? ' on' : ''}`}
            onClick={() => setTab('template')}
          >
            Document Template
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'prefs'}
            className={`seg-btn${tab === 'prefs' ? ' on' : ''}`}
            onClick={() => setTab('prefs')}
          >
            Theme &amp; Autosave
          </button>
        </div>
      </div>

      {tab === 'template' ? (
        <TemplateView
          embedded
          project={project}
          onReload={onReload}
          toast={toast}
        />
      ) : (
        <SettingsView
          embedded
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          autoSave={autoSave}
          setAutoSave={setAutoSave}
        />
      )}
    </div>
  );
}
