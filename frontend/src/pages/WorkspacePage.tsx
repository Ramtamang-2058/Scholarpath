import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import FiguresView from '../components/FiguresView';
import FormatSettingsView, { type SettingsTab } from '../components/FormatSettingsView';
import OverviewPlanView from '../components/OverviewPlanView';
import PlaygroundConceptView, { type PlaygroundTab } from '../components/PlaygroundConceptView';
import ReferencesView from '../components/ReferencesView';
import ReviewExportView, { type ReviewTab } from '../components/ReviewExportView';
import SourceDrawer, { type DrawerData } from '../components/SourceDrawer';
import SourcesHubView, { type SourcesTab } from '../components/SourcesHubView';
import WriteView from '../components/WriteView';
import { applyThemeAndTemplate, getSectionsForProject, wordCount } from '../lib/docEngine';
import type { Project, ProjectDetail, User } from '../lib/types';

type ResolvedNav = {
  view: 'plan' | 'playground' | 'sources' | 'write' | 'figures' | 'refs' | 'review' | 'settings';
  secKey?: string;
  subKey?: string;
  playgroundTab?: PlaygroundTab;
  sourcesTab?: SourcesTab;
  reviewTab?: ReviewTab;
  settingsTab?: SettingsTab;
};

function resolveNavTarget(rawView: string | null, rawSec?: string | null, rawTab?: string | null): ResolvedNav {
  const v = (rawView || '').trim().toLowerCase();
  const splitSec = (s?: string | null): { secKey?: string; subKey?: string } => {
    if (!s) return {};
    if (s.includes('.')) {
      const [secKey, subKey] = s.split('.', 2);
      return { secKey, subKey };
    }
    return { secKey: s };
  };

  if (v === 'plan') return { view: 'plan' };
  if (v === 'playground' || v === 'concept') {
    const t: PlaygroundTab = rawTab === 'scratchpad' ? 'scratchpad' : 'map';
    return { view: 'playground', playgroundTab: t };
  }
  if (v === 'sources' || v === 'files') {
    const t: SourcesTab = rawTab === 'analysis' || rawTab === 'screen' || rawTab === 'files' ? rawTab : 'files';
    return { view: 'sources', sourcesTab: t };
  }
  if (v === 'analysis') return { view: 'sources', sourcesTab: 'analysis' };
  if (v === 'research') return { view: 'sources', sourcesTab: 'screen' };
  if (v === 'figures') return { view: 'figures' };
  if (v === 'refs') return { view: 'refs' };
  if (v === 'review') {
    const t: ReviewTab = rawTab === 'contents' || rawTab === 'history' || rawTab === 'audit' ? rawTab : 'audit';
    return { view: 'review', reviewTab: t };
  }
  if (v === 'contents') return { view: 'review', reviewTab: 'contents' };
  if (v === 'history') return { view: 'review', reviewTab: 'history' };
  if (v === 'template') return { view: 'settings', settingsTab: 'template' };
  if (v === 'settings') {
    const t: SettingsTab = rawTab === 'template' || rawTab === 'prefs' ? rawTab : 'prefs';
    return { view: 'settings', settingsTab: t };
  }
  if (v === 'write') {
    return { view: 'write', ...splitSec(rawSec) };
  }
  return { view: 'write', ...splitSec(rawSec || 'intro') };
}

function parseInitialNav(): ResolvedNav {
  const params = new URLSearchParams(window.location.search);
  return resolveNavTarget(params.get('view'), params.get('sec'), params.get('tab'));
}

function clearWorkspaceUrlParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete('project');
  url.searchParams.delete('view');
  url.searchParams.delete('sec');
  url.searchParams.delete('tab');
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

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
  const initialNav = useMemo(() => parseInitialNav(), []);

  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [view, setView] = useState<ResolvedNav['view']>(initialNav.view);
  const [secKey, setSecKey] = useState<string>(initialNav.secKey || 'intro');
  const [subKey, setSubKey] = useState<string>(initialNav.subKey || 'a');
  const [playgroundTab, setPlaygroundTab] = useState<PlaygroundTab>(initialNav.playgroundTab || 'map');
  const [sourcesTab, setSourcesTab] = useState<SourcesTab>(initialNav.sourcesTab || 'files');
  const [reviewTab, setReviewTab] = useState<ReviewTab>(initialNav.reviewTab || 'audit');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>(initialNav.settingsTab || 'template');

  const [textMap, setTextMap] = useState<Record<string, string>>({});
  const [saveStatus, setSaveStatus] = useState('Saved');
  const [drawer, setDrawer] = useState<DrawerData | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [themeMode, setThemeMode] = useState<string>(() => localStorage.getItem('pw_theme') || 'auto');
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem('pw_autosave') !== '0');
  const [err, setErr] = useState('');

  const textMapRef = useRef<Record<string, string>>({});
  const dirtySectionsRef = useRef<Set<string>>(new Set());
  const sectionTitlesRef = useRef<Record<string, string>>({});
  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout> | undefined>>({});
  const inFlightSavesRef = useRef<Record<string, Promise<void> | undefined>>({});
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipUrlSyncRef = useRef<boolean>(false);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2400);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api.project(project.id);
      setDetail(d);
      const serverMap: Record<string, string> = {};
      d.sections.forEach((s) => {
        serverMap[s.key] = s.text_plain || '';
      });
      const mergedMap: Record<string, string> = { ...serverMap };
      dirtySectionsRef.current.forEach((dirtyKey) => {
        if (dirtyKey in textMapRef.current) {
          mergedMap[dirtyKey] = textMapRef.current[dirtyKey];
        }
      });
      textMapRef.current = mergedMap;
      setTextMap(mergedMap);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to load project');
    }
  }, [project.id]);

  useEffect(() => {
    let active = true;
    dirtySectionsRef.current.clear();
    sectionTitlesRef.current = {};
    Object.values(saveTimersRef.current).forEach((t) => {
      if (t) clearTimeout(t);
    });
    saveTimersRef.current = {};
    inFlightSavesRef.current = {};
    if (snapTimer.current) {
      clearTimeout(snapTimer.current);
      snapTimer.current = null;
    }

    api
      .project(project.id)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        const nextMap: Record<string, string> = {};
        d.sections.forEach((s) => {
          nextMap[s.key] = s.text_plain || '';
        });
        textMapRef.current = nextMap;
        setTextMap(nextMap);
      })
      .catch((e: unknown) => {
        if (active) setErr(e instanceof Error ? e.message : 'Failed to load project');
      });

    return () => {
      active = false;
      Object.values(saveTimersRef.current).forEach((t) => {
      if (t) clearTimeout(t);
    });
      saveTimersRef.current = {};
      if (snapTimer.current) {
        clearTimeout(snapTimer.current);
        snapTimer.current = null;
      }
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
        toastTimer.current = null;
      }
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

  const activeSection = useMemo(() => {
    if (!sections.length) return undefined;
    return sections.find((s) => s.key === secKey) || sections.find((s) => s.key === 'intro') || sections[0];
  }, [sections, secKey]);

  // Keep URL query parameters synchronized without overwriting initial params on mount
  useEffect(() => {
    if (skipUrlSyncRef.current) return;
    const url = new URL(window.location.href);
    url.searchParams.set('project', String(project.id));
    url.searchParams.set('view', view);
    if (view === 'write') {
      const effectiveSecKey = activeSection?.key || secKey || 'intro';
      const hasThemes = activeSection ? Boolean(activeSection.themes?.length) : effectiveSecKey === 'lit';
      const activeSubKey = hasThemes
        ? (activeSection?.themes?.find((t) => t.key === subKey)?.key || activeSection?.themes?.[0]?.key || subKey)
        : null;
      const effectiveSec = activeSubKey ? `${effectiveSecKey}.${activeSubKey}` : effectiveSecKey;
      url.searchParams.set('sec', effectiveSec);
      url.searchParams.delete('tab');
    } else {
      url.searchParams.delete('sec');
      if (view === 'playground') url.searchParams.set('tab', playgroundTab);
      else if (view === 'sources') url.searchParams.set('tab', sourcesTab);
      else if (view === 'review') url.searchParams.set('tab', reviewTab);
      else if (view === 'settings') url.searchParams.set('tab', settingsTab);
      else url.searchParams.delete('tab');
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [project.id, view, secKey, subKey, activeSection, playgroundTab, sourcesTab, reviewTab, settingsTab]);

  const saveSectionNow = useCallback(
    async (key: string) => {
      if (saveTimersRef.current[key]) {
        clearTimeout(saveTimersRef.current[key]);
        delete saveTimersRef.current[key];
      }
      const textToSave = textMapRef.current[key] ?? '';
      const titleToSave = sectionTitlesRef.current[key] || key;
      setSaveStatus('Saving…');
      const promise = api
        .saveSection(project.id, key, {
          key,
          title: titleToSave,
          content_json: { type: 'doc', text: textToSave },
          text_plain: textToSave,
          word_count: wordCount(textToSave),
        })
        .then(() => {
          if (textMapRef.current[key] === textToSave) {
            dirtySectionsRef.current.delete(key);
          }
          setSaveStatus(dirtySectionsRef.current.size === 0 ? 'Saved' : 'Editing…');
        })
        .catch((e: unknown) => {
          setSaveStatus('Save failed');
          setErr(e instanceof Error ? e.message : 'Autosave failed');
          throw e;
        })
        .finally(() => {
          if (inFlightSavesRef.current[key] === promise) {
            delete inFlightSavesRef.current[key];
          }
        });
      inFlightSavesRef.current[key] = promise;
      return promise;
    },
    [project.id],
  );

  const flushPendingSaves = useCallback(async () => {
    const keys = new Set<string>([
      ...Object.keys(saveTimersRef.current),
      ...Array.from(dirtySectionsRef.current),
      ...Object.keys(inFlightSavesRef.current),
    ]);
    const tasks: Promise<unknown>[] = [];
    keys.forEach((k) => {
      const pending = inFlightSavesRef.current[k];
      if (saveTimersRef.current[k] || dirtySectionsRef.current.has(k)) {
        tasks.push(saveSectionNow(k));
      } else if (pending) {
        tasks.push(pending);
      }
    });
    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  }, [saveSectionNow]);

  const handleChangeText = useCallback(
    (key: string, title: string, next: string, immediate = false): Promise<void> | void => {
      textMapRef.current = { ...textMapRef.current, [key]: next };
      sectionTitlesRef.current[key] = title;
      dirtySectionsRef.current.add(key);
      setTextMap((prev) => ({ ...prev, [key]: next }));
      setSaveStatus('Editing…');

      if (saveTimersRef.current[key]) {
        clearTimeout(saveTimersRef.current[key]);
        delete saveTimersRef.current[key];
      }

      if (immediate) {
        return saveSectionNow(key).catch(() => {});
      }

      saveTimersRef.current[key] = setTimeout(() => {
        delete saveTimersRef.current[key];
        void saveSectionNow(key).catch(() => {});
      }, 650);

      if (autoSave) {
        if (snapTimer.current) clearTimeout(snapTimer.current);
        snapTimer.current = setTimeout(async () => {
          try {
            await flushPendingSaves();
            await api.createVersion(project.id, {
              label: 'Auto-saved',
              auto: true,
              snapshot_json: { sections: { ...textMapRef.current } },
            });
            await load();
          } catch {
            // Non-fatal
          }
        }, 8000);
      }
    },
    [autoSave, flushPendingSaves, load, project.id, saveSectionNow],
  );

  const navigateTo = useCallback(
    async (rawView: string, rawSec?: string) => {
      await flushPendingSaves();
      const target = resolveNavTarget(rawView, rawSec);
      setView(target.view);
      if (target.playgroundTab) setPlaygroundTab(target.playgroundTab);
      if (target.sourcesTab) setSourcesTab(target.sourcesTab);
      if (target.reviewTab) setReviewTab(target.reviewTab);
      if (target.settingsTab) setSettingsTab(target.settingsTab);
      if (target.secKey) {
        setSecKey(target.secKey);
        const def = sections.find((s) => s.key === target.secKey);
        if (target.subKey) {
          setSubKey(target.subKey);
        } else if (def?.themes?.length) {
          setSubKey(def.themes[0].key);
        }
      }
    },
    [flushPendingSaves, sections],
  );

  async function saveManualVersion() {
    await flushPendingSaves();
    await api.createVersion(project.id, {
      label: 'Saved by you',
      auto: false,
      snapshot_json: { sections: { ...textMapRef.current } },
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
    try {
      await flushPendingSaves();
      const md = await api.exportMarkdown(project.id);
      const blob = new Blob([md], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${detail?.project.title || 'paperwise'}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Markdown exported');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Markdown export failed');
    }
  }

  async function exportDocx() {
    try {
      await flushPendingSaves();
      const blob = await api.exportDocx(project.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${detail?.project.title || 'paperwise'}.docx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Word (.docx) exported');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Word export failed');
    }
  }

  async function handleBackClick() {
    skipUrlSyncRef.current = true;
    await flushPendingSaves();
    clearWorkspaceUrlParams();
    onBack();
  }

  async function handleLogoutClick() {
    skipUrlSyncRef.current = true;
    await flushPendingSaves();
    clearWorkspaceUrlParams();
    onLogout();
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
      <nav className="side" aria-label="Workspace navigation">
        <div className="side-top">
          <div className="brand">{detail.project.title || 'Paperwise'}</div>
          <div className="sub">
            {detail.project.doc_type.replace('_', ' ')} · {detail.project.method}
          </div>
          <button type="button" className="nb" onClick={handleBackClick}>
            ← All projects
          </button>
        </div>

        <div className="side-items">
          <div className="lbl">Workflow</div>
          <button type="button" className={`nb${view === 'plan' ? ' on' : ''}`} onClick={() => navigateTo('plan')}>
            <span>Plan</span>
          </button>
          <button type="button" className={`nb${view === 'playground' ? ' on' : ''}`} onClick={() => navigateTo('playground')}>
            <span>Playground</span>
            {(detail.project.concept_map_json?.nodes?.length || 0) > 0 && (
              <span className="nb-meta">{detail.project.concept_map_json.nodes.length}</span>
            )}
          </button>
          <button type="button" className={`nb${view === 'sources' ? ' on' : ''}`} onClick={() => navigateTo('sources')}>
            <span>Sources</span>
            {activeFileCount > 0 && <span className="nb-meta">{activeFileCount}</span>}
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
                onClick={() => navigateTo('write', s.key)}
              >
                <span className={`d${wc > 0 ? ' f' : on ? ' cur' : ''}`} />
                <span>{s.title}</span>
                {wc > 0 && <span className="nb-meta">{wc}</span>}
              </button>
            );
          })}

          <div className="lbl">Assets</div>
          <button type="button" className={`nb${view === 'figures' ? ' on' : ''}`} onClick={() => navigateTo('figures')}>
            <span>Tables &amp; Figures</span>
            {detail.figures.length > 0 && <span className="nb-meta">{detail.figures.length}</span>}
          </button>
          <button type="button" className={`nb${view === 'refs' ? ' on' : ''}`} onClick={() => navigateTo('refs')}>
            <span>References</span>
            {detail.references.length > 0 && <span className="nb-meta">{detail.references.length}</span>}
          </button>

          <div className="lbl">Finish</div>
          <button type="button" className={`nb${view === 'review' ? ' on' : ''}`} onClick={() => navigateTo('review')}>
            <span>Review &amp; Export</span>
          </button>

          <div className="grow" />
          <button type="button" className={`nb${view === 'settings' ? ' on' : ''}`} onClick={() => navigateTo('settings')}>
            <span>Format &amp; Settings</span>
          </button>
          <button type="button" className="nb" onClick={handleLogoutClick}>
            <span>Sign out</span>
          </button>
          <div className="subtle side-email" style={{ padding: '4px 10px' }}>{user.email}</div>
        </div>
      </nav>

      <main className="main">
        {err && <div className="err">{err}</div>}

        {view === 'plan' && (
          <OverviewPlanView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onReload={load}
            onNavigate={(v, s) => {
              void navigateTo(v, s);
            }}
            toast={toast}
          />
        )}

        {view === 'playground' && (
          <PlaygroundConceptView
            detail={detail}
            sections={sections}
            tab={playgroundTab}
            setTab={setPlaygroundTab}
            onReload={load}
            onOpenLine={openSourceLine}
            onCopyToSection={async (targetKey, targetTitle, textToAppend) => {
              const existing = textMapRef.current[targetKey] || '';
              const next = existing.trim() ? `${existing.trim()}\n\n${textToAppend.trim()}` : textToAppend.trim();
              await handleChangeText(targetKey, targetTitle, next, true);
              await navigateTo('write', targetKey);
              toast(`Appended scratchpad to ${targetTitle}`);
            }}
            toast={toast}
          />
        )}

        {view === 'sources' && (
          <SourcesHubView
            detail={detail}
            tab={sourcesTab}
            setTab={setSourcesTab}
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

        {view === 'figures' && (
          <FiguresView
            detail={detail}
            sections={sections}
            textMap={textMap}
            onReload={load}
            toast={toast}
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

        {view === 'review' && (
          <ReviewExportView
            detail={detail}
            sections={sections}
            textMap={textMap}
            tab={reviewTab}
            setTab={setReviewTab}
            onNavigate={(v, s) => {
              void navigateTo(v, s);
            }}
            onJump={(s, sub) => {
              void navigateTo('write', sub ? `${s}.${sub}` : s);
            }}
            onReload={load}
            onBeforeExportOrAudit={flushPendingSaves}
            onExportDocx={exportDocx}
            onExportMd={exportMd}
            toast={toast}
          />
        )}

        {view === 'settings' && (
          <FormatSettingsView
            project={detail.project}
            tab={settingsTab}
            setTab={setSettingsTab}
            onReload={load}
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
            toast={toast}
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
