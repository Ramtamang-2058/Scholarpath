import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import ContentsView from '../components/ContentsView';
import FiguresView from '../components/FiguresView';
import FilesView from '../components/FilesView';
import HistoryView from '../components/HistoryView';
import OverviewPlanView from '../components/OverviewPlanView';
import ReferencesView from '../components/ReferencesView';
import ResearchView from '../components/ResearchView';
import ReviewView from '../components/ReviewView';
import SettingsView from '../components/SettingsView';
import SourceDrawer, { type DrawerData } from '../components/SourceDrawer';
import TemplateView from '../components/TemplateView';
import WriteView from '../components/WriteView';
import { applyThemeAndTemplate, getSectionsForProject, wordCount } from '../lib/docEngine';
import type { Project, ProjectDetail, User } from '../lib/types';

export default function WorkspacePage({
  project,
  user,
  onBack,
  onLogout,
}: {
  project: Project;
  user: User;
  onBack: () => void;
  onLogout: () => void;
}) {
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [view, setView] = useState<string>('write');
  const [secKey, setSecKey] = useState<string>('intro');
  const [subKey, setSubKey] = useState<string>('a');
  const [textMap, setTextMap] = useState<Record<string, string>>({});
  const [saveStatus, setSaveStatus] = useState('Saved');
  const [drawer, setDrawer] = useState<DrawerData | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [themeMode, setThemeMode] = useState<string>(() => localStorage.getItem('pw_theme') || 'auto');
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem('pw_autosave') !== '0');
  const [err, setErr] = useState('');

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2000);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api.project(project.id);
      setDetail(d);
      const nextMap: Record<string, string> = {};
      d.sections.forEach((s) => {
        nextMap[s.key] = s.text_plain || '';
      });
      setTextMap(nextMap);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to load project');
    }
  }, [project.id]);

  useEffect(() => {
    let active = true;
    api
      .project(project.id)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        const nextMap: Record<string, string> = {};
        d.sections.forEach((s) => {
          nextMap[s.key] = s.text_plain || '';
        });
        setTextMap(nextMap);
      })
      .catch((e: unknown) => {
        if (active) setErr(e instanceof Error ? e.message : 'Failed to load project');
      });
    return () => {
      active = false;
    };
  }, [project.id]);

  useEffect(() => {
    if (detail) {
      applyThemeAndTemplate(themeMode, detail.project.template_json);
    }
  }, [themeMode, detail]);

  const sections = useMemo(() => {
    if (!detail) return [];
    return getSectionsForProject(detail.project.doc_type, detail.project.method, detail.project.themes_json);
  }, [detail]);

  const activeSection = sections.find((s) => s.key === secKey) || sections[0];

  function handleChangeText(key: string, title: string, next: string) {
    setTextMap((prev) => ({ ...prev, [key]: next }));
    setSaveStatus('Editing…');

    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setSaveStatus('Saving…');
      try {
        await api.saveSection(project.id, key, {
          key,
          title,
          content_json: { type: 'doc', text: next },
          text_plain: next,
          word_count: wordCount(next),
        });
        setSaveStatus('Saved');
      } catch (e: unknown) {
        setSaveStatus('Save failed');
        setErr(e instanceof Error ? e.message : 'Autosave failed');
      }
    }, 650);

    if (autoSave) {
      if (snapTimer.current) clearTimeout(snapTimer.current);
      snapTimer.current = setTimeout(async () => {
        try {
          setTextMap((latest) => {
            api.createVersion(project.id, {
              label: 'Auto-saved',
              auto: true,
              snapshot_json: { sections: latest },
            }).then(() => load());
            return latest;
          });
        } catch {
          // Non-fatal
        }
      }, 8000);
    }
  }

  async function saveManualVersion() {
    await api.createVersion(project.id, {
      label: 'Saved by you',
      auto: false,
      snapshot_json: { sections: textMap },
    });
    await load();
    toast('Version saved');
  }

  async function openSourceLine(fileId: number, line: number | null = null, pointText = 'Source preview') {
    try {
      const res = await api.fileLines(project.id, fileId);
      setDrawer({
        filename: res.filename,
        pointText,
        highlightLine: line,
        lines: res.lines || [],
      });
    } catch {
      toast('Could not load source lines');
    }
  }

  async function exportMd() {
    const md = await api.exportMarkdown(project.id);
    const blob = new Blob([md], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${detail?.project.title || 'paperwise'}.md`;
    a.click();
    toast('Markdown exported');
  }

  async function exportDocx() {
    const blob = await api.exportDocx(project.id);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${detail?.project.title || 'paperwise'}.docx`;
    a.click();
    toast('Word (.docx) exported');
  }

  function sectionWordTotal(sKey: string): number {
    const def = sections.find((s) => s.key === sKey);
    if (def?.themes) {
      return def.themes.reduce((acc, t) => acc + wordCount(textMap[`${sKey}.${t.key}`] || ''), 0);
    }
    return wordCount(textMap[sKey] || '');
  }

  if (!detail) {
    return (
      <main className="page-wrap">
        <p className="tag">{err || 'Loading research workspace…'}</p>
      </main>
    );
  }

  const activeFileCount = detail.files.filter((f) => f.status !== 'trash').length;

  return (
    <div className="app">
      <nav className="side">
        <div className="brand">Paperwise</div>
        <div className="sub">
          {detail.project.doc_type.replace('_', ' ')} · {detail.project.method}
        </div>
        <button type="button" className="nb" onClick={onBack}>← All projects</button>

        <div className="lbl">Research</div>
        <button type="button" className={`nb${view === 'plan' ? ' on' : ''}`} onClick={() => setView('plan')}>
          Overview &amp; Plan
        </button>
        <button type="button" className={`nb${view === 'research' ? ' on' : ''}`} onClick={() => setView('research')}>
          Find &amp; Screen
        </button>

        <div className="lbl">Sections</div>
        {sections.map((s) => {
          const wc = sectionWordTotal(s.key);
          const on = view === 'write' && activeSection?.key === s.key;
          return (
            <button
              key={s.key}
              type="button"
              className={`nb${on ? ' on' : ''}`}
              onClick={() => {
                setView('write');
                setSecKey(s.key);
                if (s.themes && s.themes.length) setSubKey(s.themes[0].key);
              }}
            >
              <span className={`d${wc > 0 ? ' f' : on ? ' cur' : ''}`} />
              <span>{s.title}</span>
              {wc > 0 && <span className="nb-meta">{wc}</span>}
            </button>
          );
        })}

        <div className="grow" />
        <div className="lbl">Manuscript</div>
        <button type="button" className={`nb${view === 'files' ? ' on' : ''}`} onClick={() => setView('files')}>
          Files ({activeFileCount})
        </button>
        <button type="button" className={`nb${view === 'history' ? ' on' : ''}`} onClick={() => setView('history')}>
          History ({detail.versions.length})
        </button>
        <button type="button" className={`nb${view === 'contents' ? ' on' : ''}`} onClick={() => setView('contents')}>
          Contents
        </button>
        <button type="button" className={`nb${view === 'refs' ? ' on' : ''}`} onClick={() => setView('refs')}>
          References ({detail.references.length})
        </button>
        <button type="button" className={`nb${view === 'figures' ? ' on' : ''}`} onClick={() => setView('figures')}>
          Figures ({detail.figures.length})
        </button>
        <button type="button" className={`nb${view === 'review' ? ' on' : ''}`} onClick={() => setView('review')}>
          Review &amp; Check
        </button>
        <button type="button" className={`nb${view === 'template' ? ' on' : ''}`} onClick={() => setView('template')}>
          Template
        </button>
        <button type="button" className={`nb${view === 'settings' ? ' on' : ''}`} onClick={() => setView('settings')}>
          Settings
        </button>

        <div className="lbl">Export</div>
        <button type="button" className="nb" onClick={exportDocx}>Export Word (.docx)</button>
        <button type="button" className="nb" onClick={exportMd}>Export Markdown</button>
        <button type="button" className="nb" onClick={onLogout}>Sign out</button>
        <div className="tag" style={{ padding: '6px 10px', fontSize: 12 }}>{user.email}</div>
      </nav>

      <main className="main">
        {err && <div className="err">{err}</div>}

        {view === 'plan' && (
          <OverviewPlanView
            detail={detail}
            sections={sections}
            onReload={load}
            onNavigate={(v, s) => {
              setView(v);
              if (s) setSecKey(s);
            }}
            toast={toast}
          />
        )}

        {view === 'research' && (
          <ResearchView
            detail={detail}
            onReload={load}
            onOpenLine={openSourceLine}
            toast={toast}
          />
        )}

        {view === 'write' && activeSection && (
          <WriteView
            detail={detail}
            sections={sections}
            activeSection={activeSection}
            activeSub={subKey}
            setActiveSub={setSubKey}
            textMap={textMap}
            onChangeText={handleChangeText}
            saveStatus={saveStatus}
            onSaveVersion={saveManualVersion}
            onReload={load}
            onOpenLine={openSourceLine}
            toast={toast}
          />
        )}

        {view === 'files' && (
          <FilesView
            detail={detail}
            onReload={load}
            onOpenFile={(fid) => openSourceLine(fid, null, 'Full source document')}
            toast={toast}
          />
        )}

        {view === 'history' && (
          <HistoryView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onReload={load}
            toast={toast}
          />
        )}

        {view === 'contents' && (
          <ContentsView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onJump={(s, sub) => {
              setView('write');
              setSecKey(s);
              if (sub) setSubKey(sub);
            }}
          />
        )}

        {view === 'refs' && (
          <ReferencesView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onReload={load}
            toast={toast}
          />
        )}

        {view === 'figures' && (
          <FiguresView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onReload={load}
            toast={toast}
          />
        )}

        {view === 'review' && (
          <ReviewView
            projectId={project.id}
            onNavigate={(v, s) => {
              setView(v);
              if (s) setSecKey(s);
            }}
          />
        )}

        {view === 'template' && (
          <TemplateView
            project={detail.project}
            onReload={load}
            toast={toast}
          />
        )}

        {view === 'settings' && (
          <SettingsView
            themeMode={themeMode}
            setThemeMode={(t) => {
              setThemeMode(t);
              localStorage.setItem('pw_theme', t);
            }}
            autoSave={autoSave}
            setAutoSave={(v) => {
              setAutoSave(v);
              localStorage.setItem('pw_autosave', v ? '1' : '0');
              toast(v ? 'Auto-save on' : 'Auto-save off');
            }}
          />
        )}
      </main>

      <SourceDrawer data={drawer} onClose={() => setDrawer(null)} />
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
