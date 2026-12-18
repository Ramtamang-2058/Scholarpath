import { ChevronDown, ClipboardList, Download, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import DataAnalysisView from '../components/DataAnalysisView';
import FiguresView from '../components/FiguresView';
import FormatSettingsView, { type SettingsTab } from '../components/FormatSettingsView';
import OverviewPlanView from '../components/OverviewPlanView';
import PlaygroundConceptView, { type PlaygroundTab } from '../components/PlaygroundConceptView';
import ReferencesView from '../components/ReferencesView';
import ReviewExportView, { type ReviewTab } from '../components/ReviewExportView';
import SourceDrawer, { type DrawerData } from '../components/SourceDrawer';
import SourcesHubView, { type SourcesTab } from '../components/SourcesHubView';
import StageHomeView from '../components/StageHomeView';
import SurveysView from '../components/SurveysView';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { ErrorState } from '../components/ui/error-state';
import { WorkspaceSkeleton } from '../components/ui/page-skeletons';
import WriteView from '../components/WriteView';
import { applyThemeAndTemplate, getSectionsForProject, wordCount } from '../lib/docEngine';
import type { DataAnalysisResult, Project, ProjectDetail, User } from '../lib/types';

function SideIcon({ name }: { name: 'back' | 'plan' | 'playground' | 'sources' | 'data' | 'figures' | 'refs' | 'review' | 'settings' | 'logout' | 'menu' | 'hide' }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'side-ico',
    'aria-hidden': true,
  };
  switch (name) {
    case 'back':
      return <svg {...common}><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></svg>;
    case 'plan':
      return <svg {...common}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>;
    case 'playground':
      return <svg {...common}><circle cx="12" cy="5" r="2.5" /><circle cx="5.5" cy="18" r="2.5" /><circle cx="18.5" cy="18" r="2.5" /><path d="M10.5 7l-3.5 8.5M13.5 7l3.5 8.5M8 18h8" /></svg>;
    case 'sources':
      return <svg {...common}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>;
    case 'data':
      return <svg {...common}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
    case 'figures':
      return <svg {...common}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>;
    case 'refs':
      return <svg {...common}><path d="M4 6h16M4 12h10M4 18h14" /></svg>;
    case 'review':
      return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><path d="M9 15l2 2 4-4" /></svg>;
    case 'settings':
      return <svg {...common}><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></svg>;
    case 'logout':
      return <svg {...common}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>;
    case 'hide':
      return <svg {...common}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>;
    default:
      return <svg {...common}><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="18" x2="21" y2="18" /></svg>;
  }
}

type ResolvedNav = {
  view: 'home' | 'plan' | 'playground' | 'sources' | 'surveys' | 'data' | 'write' | 'figures' | 'refs' | 'review' | 'settings';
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

  if (v === 'home') return { view: 'home' };
  if (v === 'plan') return { view: 'plan' };
  if (v === 'playground' || v === 'concept') {
    const t: PlaygroundTab = rawTab === 'scratchpad' ? 'scratchpad' : 'map';
    return { view: 'playground', playgroundTab: t };
  }
  if (v === 'sources' || v === 'files') {
    const t: SourcesTab = rawTab === 'analysis' || rawTab === 'screen' || rawTab === 'files' ? rawTab : 'files';
    return { view: 'sources', sourcesTab: t };
  }
  if (v === 'data') {
    if (rawTab === 'surveys') return { view: 'surveys' };
    return { view: 'data' };
  }
  if (v === 'surveys') return { view: 'surveys' };
  if (v === 'graph') return { view: 'playground', playgroundTab: 'map' };
  if (v === 'analysis') return { view: 'sources', sourcesTab: 'analysis' };
  if (v === 'research') return { view: 'sources', sourcesTab: 'screen' };
  if (v === 'figures') return { view: 'figures' };
  if (v === 'refs') return { view: 'refs' };
  if (v === 'review') {
    const t: ReviewTab = rawTab === 'contents' || rawTab === 'history' || rawTab === 'audit' || rawTab === 'agents' ? rawTab : 'audit';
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
  return { view: 'home' };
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
  const [syncedDataResult, setSyncedDataResult] = useState<{ fileId: number; analysis: DataAnalysisResult } | null>(null);

  const [textMap, setTextMap] = useState<Record<string, string>>({});
  const [saveStatus, setSaveStatus] = useState('Saved');
  const [drawer, setDrawer] = useState<DrawerData | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [themeMode, setThemeMode] = useState<string>(() => localStorage.getItem('pw_theme') || 'auto');
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem('pw_autosave') !== '0');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => localStorage.getItem('pw_sidebar_collapsed') === '1');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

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
    return getSectionsForProject(
      detail.project.doc_type,
      detail.project.method,
      detail.project.themes_json,
      detail.project.custom_sections_json || [],
    );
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
      setDrawerOpen(false);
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
    if (err) {
      return (
        <main className="page-wrap">
          <ErrorState
            title="Could not open workspace"
            message={err}
            onRetry={() => {
              setErr('');
              void load();
            }}
            secondaryAction={
              <Button variant="outline" size="sm" onClick={onBack}>
                All projects
              </Button>
            }
          />
        </main>
      );
    }
    return <WorkspaceSkeleton />;
  }

  const activeFileCount = detail.files.filter((f) => f.status !== 'trash').length;
  const isProposal = detail.project.doc_type === 'proposal';

  function toggleSidebarCollapse() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('pw_sidebar_collapsed', next ? '1' : '0');
      return next;
    });
  }

  function shortLabel(text: string): string {
    const first = text.trim().split(/[\s&/]+/)[0] || text;
    return first.length > 9 ? `${first.slice(0, 8)}…` : first;
  }

  const sidebarBody = (isMobile: boolean, compact: boolean) => (
    <>
      <div className="side-top">
        <div className={`side-head${compact ? ' justify-center' : ''}`}>
          {!compact && <BrandLogo size="sm" label="Paperwise" />}
          {isMobile ? (
            <button
              type="button"
              className="side-ctrl-btn"
              title="Close navigation"
              aria-label="Close navigation"
              onClick={() => setDrawerOpen(false)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="side-ctrl-btn"
              title={compact ? 'Expand sidebar' : 'Collapse sidebar for larger workspace'}
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={toggleSidebarCollapse}
            >
              {compact ? <PanelLeftOpen className="size-4" aria-hidden="true" /> : <PanelLeftClose className="size-4" aria-hidden="true" />}
            </button>
          )}
        </div>
        {!compact && (
          <>
            <div className="side-proj-title">{detail.project.title || 'Untitled project'}</div>
            <div className="sub">
              {detail.project.doc_type.replace('_', ' ')} · {detail.project.method}
            </div>
            <button type="button" className="nb" title="All projects" onClick={handleBackClick}>
              <SideIcon name="back" />
              <span className="nb-label">All projects</span>
            </button>
          </>
        )}
      </div>

      <div className="side-items">
        {!compact && <div className="lbl">Studio</div>}
        <button
          type="button"
          title="Study Home"
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10.5px] font-medium ${view === 'home' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'home' ? ' on' : ''}`}
          onClick={() => navigateTo('home')}
        >
          <SideIcon name="plan" />
          {compact ? <span>Home</span> : <span className="nb-label">Study Home</span>}
        </button>
        <button
          type="button"
          title="Knowledge Graph & Mindmap"
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10.5px] font-medium ${view === 'playground' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'playground' ? ' on' : ''}`}
          onClick={() => navigateTo('playground')}
        >
          <SideIcon name="playground" />
          {compact ? (
            <span>Graph</span>
          ) : (
            <>
              <span className="nb-label">Knowledge Graph</span>
              {(detail.project.concept_map_json?.nodes?.length || 0) > 0 && (
                <span className="nb-meta">{detail.project.concept_map_json.nodes.length}</span>
              )}
            </>
          )}
        </button>
        <button
          type="button"
          title={`Sources (${activeFileCount})`}
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10.5px] font-medium ${view === 'sources' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'sources' ? ' on' : ''}`}
          onClick={() => navigateTo('sources')}
        >
          <SideIcon name="sources" />
          {compact ? (
            <span>Sources</span>
          ) : (
            <>
              <span className="nb-label">Sources</span>
              {activeFileCount > 0 && <span className="nb-meta">{activeFileCount}</span>}
            </>
          )}
        </button>
        <button
          type="button"
          title="Surveys & Google Forms"
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10.5px] font-medium ${view === 'surveys' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'surveys' ? ' on' : ''}`}
          onClick={() => navigateTo('surveys')}
        >
          <ClipboardList className="size-4 shrink-0 opacity-85" aria-hidden="true" />
          {compact ? <span>Surveys</span> : <span className="nb-label">Surveys &amp; Forms</span>}
        </button>
        {!isProposal && (
          <button
            type="button"
            title="Data & Analysis Lab"
            className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10.5px] font-medium ${view === 'data' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'data' ? ' on' : ''}`}
            onClick={() => navigateTo('data')}
          >
            <SideIcon name="data" />
            {compact ? <span>Data</span> : <span className="nb-label">Data &amp; Analysis</span>}
          </button>
        )}

        {!compact && <div className="lbl">{isProposal ? 'Proposal sections' : 'Sections'}</div>}
        {compact && <div className="my-1 h-px bg-border" />}
        {sections.map((s) => {
          const wc = sectionWordTotal(s.key);
          const on = view === 'write' && activeSection?.key === s.key;
          return (
            <button
              key={s.key}
              type="button"
              title={`${s.title} (${wc} words)`}
              className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${on ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${on ? ' on' : ''}`}
              onClick={() => navigateTo('write', s.key)}
            >
              <span className={`d${wc > 0 ? ' f' : on ? ' cur' : ''}`} />
              {compact ? (
                <span className="w-full truncate text-center">{shortLabel(s.title)}</span>
              ) : (
                <>
                  <span className="nb-label">{s.title}</span>
                  {wc > 0 && <span className="nb-meta">{wc}</span>}
                </>
              )}
            </button>
          );
        })}

        {!isProposal && (
          <>
            {!compact && <div className="lbl">Assets &amp; Finish</div>}
            {compact && <div className="my-1 h-px bg-border" />}
            <button
              type="button"
              title="Tables & Figures"
              className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${view === 'figures' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'figures' ? ' on' : ''}`}
              onClick={() => navigateTo('figures')}
            >
              <SideIcon name="figures" />
              {compact ? (
                <span>Figures</span>
              ) : (
                <>
                  <span className="nb-label">Tables &amp; Figures</span>
                  {detail.figures.length > 0 && <span className="nb-meta">{detail.figures.length}</span>}
                </>
              )}
            </button>
            <button
              type="button"
              title="References"
              className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${view === 'refs' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'refs' ? ' on' : ''}`}
              onClick={() => navigateTo('refs')}
            >
              <SideIcon name="refs" />
              {compact ? (
                <span>Refs</span>
              ) : (
                <>
                  <span className="nb-label">References</span>
                  {detail.references.length > 0 && <span className="nb-meta">{detail.references.length}</span>}
                </>
              )}
            </button>
            <button
              type="button"
              title="Review & Export"
              className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${view === 'review' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'review' ? ' on' : ''}`}
              onClick={() => navigateTo('review')}
            >
              <SideIcon name="review" />
              {compact ? <span>Export</span> : <span className="nb-label">Review &amp; Export</span>}
            </button>
          </>
        )}

        <div className="grow" />
        <button
          type="button"
          title="Roadmap"
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${view === 'plan' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'plan' ? ' on' : ''}`}
          onClick={() => navigateTo('plan')}
        >
          <SideIcon name="plan" />
          {compact ? <span>Plan</span> : <span className="nb-label">Roadmap</span>}
        </button>
        <button
          type="button"
          title="Template & Settings"
          className={compact ? `flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium ${view === 'settings' ? 'bg-accent text-accent-foreground font-semibold' : 'text-foreground hover:bg-secondary'}` : `nb${view === 'settings' ? ' on' : ''}`}
          onClick={() => navigateTo('settings')}
        >
          <SideIcon name="settings" />
          {compact ? <span>Prefs</span> : <span className="nb-label">Template &amp; Settings</span>}
        </button>
        {!compact && (
          <>
            <button type="button" className="nb" onClick={handleLogoutClick}>
              <SideIcon name="logout" />
              <span className="nb-label">Sign out</span>
            </button>
            <div className="subtle side-email" style={{ padding: '4px 10px' }}>{user.email}</div>
          </>
        )}
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Collapsible left sidebar on desktop (262px expanded or 76px icon+keyword rail) */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden shrink-0 flex-col border-r border-border bg-muted py-4 transition-[width] duration-150 md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto ${
          sidebarCollapsed ? 'w-[76px] px-1.5' : 'w-[262px] px-3.5'
        }`}
      >
        {sidebarBody(false, sidebarCollapsed)}
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="nav-backdrop md:hidden" onClick={() => setDrawerOpen(false)}>
          <nav
            className="nav-drawer"
            aria-label="Mobile workspace navigation"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarBody(true, false)}
          </nav>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single top bar: project name, Export, and account */}
        <header className="studio-bar">
          <div className="studio-bar-left">
            <button
              type="button"
              className="side-ctrl-btn md:hidden"
              title="Open navigation"
              aria-label="Open workspace navigation"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((v) => !v)}
            >
              <Menu className="size-4" aria-hidden="true" />
            </button>
            <span className="studio-proj" title={detail.project.title || 'Untitled project'}>
              {detail.project.title || 'Untitled project'}
            </span>
            <Badge>{isProposal ? 'Proposal' : detail.project.doc_type.replace('_', ' ')}</Badge>
          </div>

          <div className="studio-bar-right">
            {!isProposal && (
              <Button variant="outline" size="sm" onClick={() => void navigateTo('review')}>
                <Download className="size-3.5" aria-hidden="true" />
                Export
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="max-w-[190px]">
                  <span className="truncate">{user.name || user.email}</span>
                  <ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={handleBackClick}>All projects</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigateTo('settings')}>
                  Template &amp; Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleLogoutClick}>
                  <LogOut className="size-3.5" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className={`main${view === 'playground' ? ' wide' : ''}`}>
        {err && <div className="err">{err}</div>}

        {view === 'home' && (
          <StageHomeView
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

        {view === 'surveys' && (
          <SurveysView
            detail={detail}
            onReload={load}
            onSyncedToDataLab={(analysis, fid) => {
              setSyncedDataResult({ fileId: fid, analysis });
              void navigateTo('data');
            }}
            onNavigate={(v) => {
              void navigateTo(v);
            }}
            toast={toast}
          />
        )}

        {view === 'data' && (
          <DataAnalysisView
            detail={detail}
            initialResult={syncedDataResult}
            onReload={load}
            onOpenLine={openSourceLine}
            onNavigate={(v, s) => {
              void navigateTo(v, s);
            }}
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
            onCloseSection={() => {
              void navigateTo('home');
            }}
            onOpenMindmap={() => {
              void navigateTo('playground');
            }}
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
      </div>

      <SourceDrawer data={drawer} onClose={() => setDrawer(null)} />
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
