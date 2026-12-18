import { useEffect, useState } from 'react';
import { api, clearToken, getToken, setToken } from './api/client';
import { ProjectsSkeleton, WorkspaceSkeleton } from './components/ui/page-skeletons';
import { applyThemeMode } from './lib/docEngine';
import type { Project, User } from './lib/types';
import AuthPage from './pages/AuthPage';
import ProjectsPage from './pages/ProjectsPage';
import PublicSurveyPage from './pages/PublicSurveyPage';
import WorkspacePage from './pages/WorkspacePage';

function clearProjectUrlParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete('project');
  url.searchParams.delete('view');
  url.searchParams.delete('sec');
  url.searchParams.delete('tab');
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

async function resolveProjectFromUrl(): Promise<Project | null> {
  const rawProj = new URLSearchParams(window.location.search).get('project');
  if (rawProj === null) return null;
  const pid = Number(rawProj);
  if (!Number.isInteger(pid) || pid <= 0) {
    clearProjectUrlParams();
    return null;
  }
  try {
    const detail = await api.project(pid);
    return detail.project;
  } catch {
    clearProjectUrlParams();
    return null;
  }
}

export default function App() {
  const searchParams = new URLSearchParams(window.location.search);
  const querySurvey = searchParams.get('survey');
  const pathMatch = /^\/survey\/([^/]+)\/?$/.exec(window.location.pathname);
  const publicSurveyToken = (querySurvey || pathMatch?.[1] || '').trim();

  const hasProjectInUrl = searchParams.has('project');
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getToken()) && !publicSurveyToken);
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    applyThemeMode(localStorage.getItem('pw_theme') || 'auto');
    if (publicSurveyToken) return;
    const t = getToken();
    if (!t) return;
    let active = true;
    (async () => {
      try {
        const u = await api.me();
        if (!active) return;
        const restored = await resolveProjectFromUrl();
        if (!active) return;
        setUser(u);
        setProject(restored);
      } catch {
        clearToken();
        if (active) clearProjectUrlParams();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [publicSurveyToken]);

  if (publicSurveyToken) {
    return <PublicSurveyPage shareToken={publicSurveyToken} />;
  }

  if (loading) {
    return hasProjectInUrl ? <WorkspaceSkeleton /> : <ProjectsSkeleton />;
  }
  if (!user) {
    return (
      <AuthPage
        onAuth={async (tok) => {
          setToken(tok);
          const u = await api.me();
          const restored = await resolveProjectFromUrl();
          setUser(u);
          setProject(restored);
        }}
      />
    );
  }
  if (project) {
    return (
      <WorkspacePage
        project={project}
        user={user}
        onBack={() => {
          clearProjectUrlParams();
          setProject(null);
        }}
        onLogout={() => {
          clearToken();
          clearProjectUrlParams();
          setUser(null);
          setProject(null);
        }}
      />
    );
  }
  return (
    <ProjectsPage
      user={user}
      onOpen={(p) => setProject(p)}
      onLogout={() => {
        clearToken();
        clearProjectUrlParams();
        setUser(null);
        setProject(null);
      }}
    />
  );
}
