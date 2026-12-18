import { FolderSearch, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import BrandLogo from '../components/BrandLogo';
import { Alert } from '../components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';
import { Dialog, DialogFooter } from '../components/ui/dialog';
import { Empty } from '../components/ui/empty';
import { ErrorState } from '../components/ui/error-state';
import { AdminSkeleton } from '../components/ui/page-skeletons';
import { applyThemeMode } from '../lib/docEngine';
import {
  type ActionItemRow,
  type ActivityLogRow,
  adminApi,
  type AdminOverview,
  type AdminProjectRow,
  type AdminUserRow,
  clearAdminToken,
  getAdminToken,
  setAdminToken,
  type SystemControls,
} from './adminApi';

type AdminView = 'command' | 'actions' | 'users' | 'projects' | 'logs';

function PriorityBadge({ priority }: { priority: ActionItemRow['priority'] }) {
  const cls =
    priority === 'critical' || priority === 'high'
      ? 'badge warn'
      : 'badge';
  return <span className={cls}>{priority}</span>;
}

function StatusBadge({ status }: { status: ActionItemRow['status'] }) {
  const cls =
    status === 'done'
      ? 'badge ok'
      : status === 'blocked'
        ? 'badge warn'
        : 'badge';
  const label = status === 'in_progress' ? 'in progress' : status;
  return <span className={cls}>{label}</span>;
}

export default function AdminApp() {
  const [adminUser, setAdminUser] = useState<{ id: number; email: string; name: string } | null>(null);
  const [booting, setBooting] = useState<boolean>(() => Boolean(getAdminToken()));
  const [view, setView] = useState<AdminView>('command');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<string>(() => localStorage.getItem('pw_theme') || 'auto');

  // Auth form
  const [loginMode, setLoginMode] = useState<'password' | 'master_key'>('password');
  const [email, setEmail] = useState('admin@paperwise.dev');
  const [password, setPassword] = useState('');
  const [masterKey, setMasterKey] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard data
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [controlsDraft, setControlsDraft] = useState<SystemControls | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [projects, setProjects] = useState<AdminProjectRow[]>([]);
  const [actions, setActions] = useState<ActionItemRow[]>([]);
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);

  // Filters & forms
  const [userQuery, setUserQuery] = useState('');
  const [projQuery, setProjQuery] = useState('');
  const [actionStatus, setActionStatus] = useState('all');
  const [actionPriority, setActionPriority] = useState('all');
  const [actionQuery, setActionQuery] = useState('');
  const [logCategory, setLogCategory] = useState('all');
  const [logQuery, setLogQuery] = useState('');

  // New Action Item form
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState('operations');
  const [newPriority, setNewPriority] = useState<ActionItemRow['priority']>('medium');
  const [newAssignee, setNewAssignee] = useState('System Admin');
  const [newDue, setNewDue] = useState('');
  const [newProjectId, setNewProjectId] = useState<string>('');

  const [busyMsg, setBusyMsg] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [resetPwUser, setResetPwUser] = useState<AdminUserRow | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [resetPwErr, setResetPwErr] = useState('');
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AdminUserRow | null>(null);
  const [confirmDeleteProj, setConfirmDeleteProj] = useState<AdminProjectRow | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadErr('');
    try {
      const [ov, us, pr, ac, lg] = await Promise.all([
        adminApi.overview(),
        adminApi.users(),
        adminApi.projects(),
        adminApi.actionItems(),
        adminApi.logs({ limit: 120 }),
      ]);
      setOverview(ov);
      setControlsDraft(ov.controls);
      setUsers(us);
      setProjects(pr);
      setActions(ac);
      setLogs(lg);
    } catch (err: unknown) {
      setLoadErr(err instanceof Error ? err.message : 'Could not load Master Control telemetry');
      throw err;
    }
  }, []);

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  useEffect(() => {
    const tok = getAdminToken();
    if (!tok) return;
    let active = true;
    (async () => {
      try {
        const me = await adminApi.me();
        if (!active) return;
        setAdminUser(me);
        await refreshAll();
      } catch {
        clearAdminToken();
        if (active) setAdminUser(null);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshAll]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res =
        loginMode === 'master_key'
          ? await adminApi.login({ master_key: masterKey })
          : await adminApi.login({ email, password });
      setAdminToken(res.access_token);
      const me = await adminApi.me();
      setAdminUser(me);
      await refreshAll();
    } catch (err: unknown) {
      setAuthErr(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setAuthBusy(false);
    }
  }

  function handleLogout() {
    clearAdminToken();
    setAdminUser(null);
    setOverview(null);
  }

  function switchTheme(next: string) {
    setThemeMode(next);
    localStorage.setItem('pw_theme', next);
    applyThemeMode(next);
  }

  function goView(next: AdminView) {
    setView(next);
    setDrawerOpen(false);
  }

  async function saveControls(e: React.FormEvent) {
    e.preventDefault();
    if (!controlsDraft) return;
    setBusyMsg('Saving controls…');
    try {
      const saved = await adminApi.updateControls({
        allow_registration: controlsDraft.allow_registration,
        maintenance_mode: controlsDraft.maintenance_mode,
        maintenance_message: controlsDraft.maintenance_message,
        default_plan: controlsDraft.default_plan,
        ai_mode_override: controlsDraft.ai_mode_override,
        announcement_banner: controlsDraft.announcement_banner,
      });
      setControlsDraft(saved);
      await refreshAll();
      toast('Global system controls updated');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not update controls');
    } finally {
      setBusyMsg('');
    }
  }

  async function handleCreateAction(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await adminApi.createActionItem({
        title: newTitle.trim(),
        description: newDesc.trim(),
        category: newCategory,
        priority: newPriority,
        assignee: newAssignee.trim() || 'System Admin',
        project_id: newProjectId ? Number(newProjectId) : null,
        due_note: newDue.trim(),
      });
      setNewTitle('');
      setNewDesc('');
      setNewDue('');
      setNewProjectId('');
      await refreshAll();
      toast('Action item created');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not create action item');
    }
  }

  async function updateActionStatus(item: ActionItemRow, nextStatus: ActionItemRow['status']) {
    try {
      await adminApi.updateActionItem(item.id, { status: nextStatus });
      await refreshAll();
      toast(`Marked "${item.title}" as ${nextStatus.replace('_', ' ')}`);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function removeActionItem(id: number) {
    try {
      await adminApi.deleteActionItem(id);
      await refreshAll();
      toast('Action item removed');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  async function updateUserRow(u: AdminUserRow, patch: { plan?: string; is_active?: boolean; is_admin?: boolean }) {
    try {
      await adminApi.updateUser(u.id, patch);
      await refreshAll();
      toast(`Updated ${u.email}`);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not update user');
    }
  }

  async function submitResetUserPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPwUser) return;
    if (resetPwValue.trim().length < 8) {
      setResetPwErr('Temporary password must be at least 8 characters.');
      return;
    }
    setModalBusy(true);
    setResetPwErr('');
    try {
      await adminApi.updateUser(resetPwUser.id, { reset_password: resetPwValue });
      await refreshAll();
      toast(`Password reset for ${resetPwUser.email}`);
      setResetPwUser(null);
      setResetPwValue('');
    } catch (err: unknown) {
      setResetPwErr(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setModalBusy(false);
    }
  }

  async function confirmRemoveUser() {
    if (!confirmDeleteUser) return;
    setModalBusy(true);
    try {
      await adminApi.deleteUser(confirmDeleteUser.id);
      await refreshAll();
      toast(`Deleted ${confirmDeleteUser.email}`);
      setConfirmDeleteUser(null);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not delete user');
    } finally {
      setModalBusy(false);
    }
  }

  async function updateProjectStage(p: AdminProjectRow, stage: string) {
    try {
      await adminApi.updateProject(p.id, { stage });
      await refreshAll();
      toast(`Updated stage for "${p.title}"`);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not update project');
    }
  }

  async function triggerProjectAthena(p: AdminProjectRow) {
    try {
      const res = await adminApi.runProjectAgents(p.id, 'intro');
      await refreshAll();
      toast(`Athena audited "${p.title}" (${res.context_bus.token_savings_pct}% tokens saved)`);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Athena run failed');
    }
  }

  async function confirmRemoveProject() {
    if (!confirmDeleteProj) return;
    setModalBusy(true);
    try {
      await adminApi.deleteProject(confirmDeleteProj.id);
      await refreshAll();
      toast(`Deleted project "${confirmDeleteProj.title}"`);
      setConfirmDeleteProj(null);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setModalBusy(false);
    }
  }

  function queueActionForProject(p: AdminProjectRow) {
    setNewTitle(`Review "${p.title}" (${p.doc_type})`);
    setNewProjectId(String(p.id));
    setNewCategory('quality');
    setNewPriority('high');
    setView('actions');
  }

  if (booting) {
    return <AdminSkeleton />;
  }

  if (!adminUser) {
    function fillDevDefaults() {
      setAuthErr('');
      setEmail('admin@paperwise.dev');
      if (loginMode === 'master_key') {
        setMasterKey('pw-master-dev');
      } else {
        setPassword('paperwise-admin-dev');
      }
    }

    return (
      <div className="auth card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <BrandLogo size="lg" label="Paperwise" />
          <span className="badge" style={{ width: 'auto' }}>Master Control</span>
        </div>
        <h1 style={{ fontSize: 24, marginBottom: 4 }}>Administrator Sign In</h1>
        <p className="hint" style={{ marginBottom: 16 }}>
          Manage users, global switches, studies, and action items on port 8001.
        </p>

        <div className="seg" role="tablist" aria-label="Admin sign in mode" style={{ marginBottom: 18 }}>
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'password'}
            className={`seg-btn${loginMode === 'password' ? ' on' : ''}`}
            onClick={() => {
              setAuthErr('');
              setLoginMode('password');
            }}
          >
            Admin Credentials
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'master_key'}
            className={`seg-btn${loginMode === 'master_key' ? ' on' : ''}`}
            onClick={() => {
              setAuthErr('');
              setLoginMode('master_key');
            }}
          >
            Master Key
          </button>
        </div>

        {authErr && <div className="err">{authErr}</div>}

        <form onSubmit={handleLogin}>
          {loginMode === 'password' ? (
            <>
              <div className="field">
                <label htmlFor="adm-email">Admin email</label>
                <input
                  id="adm-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="adm-pw">Password</label>
                <input
                  id="adm-pw"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  required
                />
              </div>
            </>
          ) : (
            <div className="field">
              <label htmlFor="adm-key">Master Key</label>
              <input
                id="adm-key"
                type="password"
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                placeholder="Enter master key"
                required
              />
            </div>
          )}

          <button type="submit" className="b" style={{ width: '100%' }} disabled={authBusy}>
            {authBusy ? 'Signing in…' : 'Open Master Control'}
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            padding: '12px 14px',
            borderRadius: 8,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--line)',
            fontSize: 12.5,
          }}
        >
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <strong>Local Dev Access</strong>
            <button type="button" className="g sm" onClick={fillDevDefaults}>
              Fill dev login
            </button>
          </div>
          <div className="subtle">
            Email: <code>admin@paperwise.dev</code>
          </div>
          <div className="subtle" style={{ marginTop: 3 }}>
            Password: <code>paperwise-admin-dev</code> · Key: <code>pw-master-dev</code>
          </div>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = userQuery.trim().toLowerCase();
    return !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q);
  });

  const filteredProjects = projects.filter((p) => {
    const q = projQuery.trim().toLowerCase();
    return !q || p.title.toLowerCase().includes(q) || p.owner_email.toLowerCase().includes(q) || p.topic.toLowerCase().includes(q);
  });

  const filteredActions = actions.filter((a) => {
    if (actionStatus !== 'all' && a.status !== actionStatus) return false;
    if (actionPriority !== 'all' && a.priority !== actionPriority) return false;
    const q = actionQuery.trim().toLowerCase();
    return !q || a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q) || a.assignee.toLowerCase().includes(q);
  });

  const filteredLogs = logs.filter((l) => {
    if (logCategory !== 'all' && l.category !== logCategory) return false;
    const q = logQuery.trim().toLowerCase();
    return !q || l.action.toLowerCase().includes(q) || l.actor_email.toLowerCase().includes(q);
  });

  const openActionCount = actions.filter((a) => a.status !== 'done').length;

  return (
    <div className="studio-shell">
      <header className="studio-bar">
        <div className="studio-bar-left">
          <button
            type="button"
            className="side-ctrl-btn"
            aria-label="Open Master Control menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <BrandLogo size="sm" label="Paperwise" />
          <span className="studio-proj">Master Control</span>
          <span className="badge ok">Admin :{overview?.runtime.admin_api_port || 8001}</span>
        </div>

        <div className="studio-bar-right">
          <button type="button" className={view === 'command' ? 'b sm' : 'g sm'} onClick={() => goView('command')}>
            Command
          </button>
          <button type="button" className={view === 'actions' ? 'b sm' : 'g sm'} onClick={() => goView('actions')}>
            Action Items ({openActionCount})
          </button>
          <button type="button" className={view === 'users' ? 'b sm' : 'g sm'} onClick={() => goView('users')}>
            Users ({users.length})
          </button>
          <button type="button" className={view === 'projects' ? 'b sm' : 'g sm'} onClick={() => goView('projects')}>
            Projects ({projects.length})
          </button>
          <button type="button" className={view === 'logs' ? 'b sm' : 'g sm'} onClick={() => goView('logs')}>
            Activity
          </button>
          <select
            aria-label="Admin color theme"
            value={themeMode}
            onChange={(e) => switchTheme(e.target.value)}
            style={{ width: 96, minHeight: 32, padding: '4px 8px', fontSize: 12.5 }}
          >
            <option value="paper">Paper</option>
            <option value="ink">Ink</option>
            <option value="slate">Slate</option>
            <option value="auto">Auto</option>
          </select>
        </div>
      </header>

      {drawerOpen && (
        <div className="nav-backdrop" onClick={() => setDrawerOpen(false)}>
          <nav className="nav-drawer" aria-label="Master Control navigation" onClick={(e) => e.stopPropagation()}>
            <div className="side-top">
              <div className="side-head">
                <BrandLogo size="sm" label="Paperwise" />
                <button type="button" className="side-ctrl-btn" onClick={() => setDrawerOpen(false)} aria-label="Close navigation">
                  ×
                </button>
              </div>
              <div className="side-proj-title">Master Control</div>
              <div className="sub">UI :5174 · API :{overview?.runtime.admin_api_port || 8001}</div>
            </div>

            <div className="side-items">
              <div className="lbl">Control Rooms</div>
              <button type="button" className={`nb${view === 'command' ? ' on' : ''}`} onClick={() => goView('command')}>
                Command &amp; Switches
              </button>
              <button type="button" className={`nb${view === 'actions' ? ' on' : ''}`} onClick={() => goView('actions')}>
                <span className="nb-label">Action Items</span>
                <span className="nb-meta">{openActionCount}</span>
              </button>
              <button type="button" className={`nb${view === 'users' ? ' on' : ''}`} onClick={() => goView('users')}>
                <span className="nb-label">Users &amp; Plans</span>
                <span className="nb-meta">{users.length}</span>
              </button>
              <button type="button" className={`nb${view === 'projects' ? ' on' : ''}`} onClick={() => goView('projects')}>
                <span className="nb-label">All Projects</span>
                <span className="nb-meta">{projects.length}</span>
              </button>
              <button type="button" className={`nb${view === 'logs' ? ' on' : ''}`} onClick={() => goView('logs')}>
                Activity Trail
              </button>

              <div className="grow" />
              <a className="nb" href="http://127.0.0.1:5173/" target="_blank" rel="noreferrer">
                Open Researcher Studio ↗
              </a>
              <button type="button" className="nb" onClick={handleLogout}>
                Sign out
              </button>
              <div className="subtle side-email" style={{ padding: '4px 10px' }}>{adminUser.email}</div>
            </div>
          </nav>
        </div>
      )}

      <main className="main">
        {loadErr && (
          <div className="mb-4">
            <ErrorState
              title="Telemetry refresh failed"
              message={loadErr}
              onRetry={() => void refreshAll().catch(() => {})}
            />
          </div>
        )}
        {view === 'command' && overview && controlsDraft && (
          <div>
            <div className="top">
              <div>
                <div className="badge" style={{ marginBottom: 8 }}>Isolated Control Plane · Port {overview.runtime.admin_ui_port}</div>
                <h1>System Command &amp; Controls</h1>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Live telemetry and platform switches governing Researcher Studio (:{overview.runtime.main_api_port}).
                </p>
              </div>
              <button type="button" className="g sm" onClick={() => void refreshAll()}>
                Refresh telemetry
              </button>
            </div>

            <div className="kpi-grid">
              <div className="card kpi-card">
                <div className="subtle">Users</div>
                <div className="kpi-val tabular-nums">{overview.counts.users}</div>
                <div className="subtle tabular-nums">{overview.counts.active_users} active · {overview.counts.suspended_users} suspended</div>
              </div>
              <div className="card kpi-card">
                <div className="subtle">Research Projects</div>
                <div className="kpi-val tabular-nums">{overview.counts.projects}</div>
                <div className="subtle tabular-nums">{overview.counts.proposals} proposal · {overview.counts.full_studies} full study</div>
              </div>
              <div className="card kpi-card">
                <div className="subtle">Drafted Words</div>
                <div className="kpi-val tabular-nums">{overview.counts.words.toLocaleString()}</div>
                <div className="subtle tabular-nums">{overview.counts.references} citations tracked</div>
              </div>
              <div className="card kpi-card">
                <div className="subtle">Sources &amp; Figures</div>
                <div className="kpi-val tabular-nums">{overview.counts.source_files}</div>
                <div className="subtle tabular-nums">{overview.counts.figures} tables/charts · {overview.counts.disk_kb} KB</div>
              </div>
              <div className="card kpi-card">
                <div className="subtle">Open Action Items</div>
                <div className="kpi-val tabular-nums">{overview.counts.open_action_items}</div>
                <div className="subtle tabular-nums">{overview.counts.blocked_action_items} blocked</div>
              </div>
            </div>

            <form className="card" onSubmit={saveControls} style={{ marginBottom: 18 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
                <h2 style={{ margin: 0 }}>Global Platform Switches</h2>
                <span className="subtle">{busyMsg || 'Changes apply immediately to Port :8000'}</span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="row" style={{ marginBottom: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={controlsDraft.allow_registration}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, allow_registration: e.target.checked })}
                      style={{ width: 'auto' }}
                    />
                    <span>Allow new researcher sign-ups on :5173</span>
                  </label>

                  <label className="row" style={{ marginBottom: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={controlsDraft.maintenance_mode}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, maintenance_mode: e.target.checked })}
                      style={{ width: 'auto' }}
                    />
                    <span>Maintenance mode (pauses non-admin Researcher API requests)</span>
                  </label>

                  <div className="field">
                    <label htmlFor="ctrl-maint-msg">Maintenance message</label>
                    <input
                      id="ctrl-maint-msg"
                      type="text"
                      value={controlsDraft.maintenance_message}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, maintenance_message: e.target.value })}
                      placeholder="Scheduled upgrade in progress…"
                    />
                  </div>
                </div>

                <div>
                  <div className="field">
                    <label htmlFor="ctrl-plan">Default plan for new researchers</label>
                    <select
                      id="ctrl-plan"
                      value={controlsDraft.default_plan}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, default_plan: e.target.value as SystemControls['default_plan'] })}
                    >
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="institutional">Institutional</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="ctrl-ai">Athena AI execution mode</label>
                    <select
                      id="ctrl-ai"
                      value={controlsDraft.ai_mode_override}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, ai_mode_override: e.target.value as SystemControls['ai_mode_override'] })}
                    >
                      <option value="auto">Auto (LLM if configured, else Grounded Local)</option>
                      <option value="openai">OpenAI-compatible LLM</option>
                      <option value="deterministic_local">Deterministic Local (Zero token cost)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="ctrl-banner">Workspace announcement banner</label>
                    <input
                      id="ctrl-banner"
                      type="text"
                      value={controlsDraft.announcement_banner}
                      onChange={(e) => setControlsDraft({ ...controlsDraft, announcement_banner: e.target.value })}
                      placeholder="Optional notice displayed to users…"
                    />
                  </div>
                </div>
              </div>

              <button type="submit" className="b sm">Save System Controls</button>
            </form>

            <div className="card">
              <h2 style={{ marginBottom: 8 }}>Port &amp; Process Topology</h2>
              <p className="tag" style={{ marginBottom: 0 }}>
                Researcher Studio runs on <code>http://127.0.0.1:5173</code> → API <code>:{overview.runtime.main_api_port}</code>. Master Control runs isolated on <code>http://127.0.0.1:{overview.runtime.admin_ui_port}</code> → Admin API <code>:{overview.runtime.admin_api_port}</code>. Model: <code>{overview.runtime.ai_model}</code> ({overview.runtime.ai_provider_configured ? 'API key configured' : 'Grounded fallback active'}).
              </p>
            </div>
          </div>
        )}

        {view === 'actions' && (
          <div>
            <div className="top">
              <div>
                <h1>Action Items Tracker</h1>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Track operational follow-ups, quality reviews, and study escalations from one list.
                </p>
              </div>
              <span className="badge">{filteredActions.length} shown</span>
            </div>

            <form className="card" onSubmit={handleCreateAction} style={{ marginBottom: 18 }}>
              <h2 style={{ marginBottom: 10 }}>New Action Item</h2>
              <div className="row" style={{ marginBottom: 10 }}>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Action title (e.g., Audit university template export for Project #4)…"
                  aria-label="Action item title"
                  style={{ flex: 2, minWidth: 220 }}
                  required
                />
                <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} aria-label="Category" style={{ width: 130 }}>
                  <option value="operations">Operations</option>
                  <option value="quality">Quality</option>
                  <option value="research">Research</option>
                  <option value="security">Security</option>
                  <option value="billing">Billing</option>
                </select>
                <select value={newPriority} onChange={(e) => setNewPriority(e.target.value as ActionItemRow['priority'])} aria-label="Priority" style={{ width: 120 }}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div className="row">
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional details or verification note…"
                  aria-label="Action details"
                  style={{ flex: 2, minWidth: 200 }}
                />
                <input
                  type="text"
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value)}
                  placeholder="Owner"
                  aria-label="Assignee"
                  style={{ width: 130 }}
                />
                <select value={newProjectId} onChange={(e) => setNewProjectId(e.target.value)} aria-label="Linked project" style={{ width: 180 }}>
                  <option value="">No linked project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>#{p.id} · {p.title}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newDue}
                  onChange={(e) => setNewDue(e.target.value)}
                  placeholder="Due (e.g. Friday)"
                  aria-label="Due note"
                  style={{ width: 130 }}
                />
                <button type="submit" className="b sm">+ Add item</button>
              </div>
            </form>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
              <div className="seg">
                {(['all', 'todo', 'in_progress', 'blocked', 'done'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`seg-btn${actionStatus === st ? ' on' : ''}`}
                    onClick={() => setActionStatus(st)}
                  >
                    {st === 'all' ? 'All' : st === 'in_progress' ? 'In Progress' : st}
                  </button>
                ))}
              </div>
              <div className="row">
                <select value={actionPriority} onChange={(e) => setActionPriority(e.target.value)} aria-label="Filter priority" style={{ width: 130, minHeight: 34 }}>
                  <option value="all">All priorities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <input
                  type="search"
                  value={actionQuery}
                  onChange={(e) => setActionQuery(e.target.value)}
                  placeholder="Search action items…"
                  style={{ width: 200, minHeight: 34 }}
                />
              </div>
            </div>

            {filteredActions.length === 0 ? (
              <Empty
                icon={<FolderSearch className="size-5" aria-hidden="true" />}
                title="No action items match these filters"
                description="Reset status, priority, or search filters to view all tracked items."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setActionStatus('all');
                      setActionPriority('all');
                      setActionQuery('');
                    }}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Clear filters
                  </Button>
                }
              />
            ) : (
              filteredActions.map((item) => (
                <div key={item.id} className="card" style={{ marginBottom: 12 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <div className="row">
                      <PriorityBadge priority={item.priority} />
                      <StatusBadge status={item.status} />
                      <span className="subtle">{item.category} · {item.assignee}{item.due_note ? ` · ${item.due_note}` : ''}</span>
                    </div>
                    <div className="row">
                      <select
                        aria-label={`Change status for ${item.title}`}
                        value={item.status}
                        onChange={(e) => void updateActionStatus(item, e.target.value as ActionItemRow['status'])}
                        style={{ width: 130, minHeight: 32, padding: '4px 8px', fontSize: 12.5 }}
                      >
                        <option value="todo">Todo</option>
                        <option value="in_progress">In Progress</option>
                        <option value="blocked">Blocked</option>
                        <option value="done">Done</option>
                      </select>
                      <button type="button" className="g sm danger" onClick={() => void removeActionItem(item.id)}>
                        Delete
                      </button>
                    </div>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 3 }}>{item.title}</div>
                  {item.description && <div className="subtle" style={{ fontSize: 13 }}>{item.description}</div>}
                  {item.project_title && (
                    <div className="subtle" style={{ marginTop: 6 }}>Linked project: #{item.project_id} · {item.project_title}</div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {view === 'users' && (
          <div>
            <div className="top">
              <div>
                <h1>Users &amp; Access Control</h1>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Manage plans, suspend/restore researcher accounts, or promote administrators.
                </p>
              </div>
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search users by email or name…"
                aria-label="Search users"
                className="w-full sm:w-64"
                style={{ minHeight: 36 }}
              />
            </div>

            <div tabIndex={0} aria-label="Users table" className="card table-scroll-wrap">
              {filteredUsers.length === 0 ? (
                <Empty
                  icon={<FolderSearch className="size-5" aria-hidden="true" />}
                  title="No matching researchers"
                  description="Clear the search filter to see all registered researcher accounts."
                  action={
                    <Button variant="outline" size="sm" onClick={() => setUserQuery('')}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Researcher</th>
                      <th>Plan</th>
                      <th className="text-right">Projects</th>
                      <th>Status</th>
                      <th>Controls</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{u.name || 'Unnamed'}</div>
                          <div className="subtle">{u.email}</div>
                        </td>
                        <td>
                          <select
                            aria-label={`Plan for ${u.email}`}
                            value={u.plan}
                            onChange={(e) => void updateUserRow(u, { plan: e.target.value })}
                            style={{ width: 130, minHeight: 32, padding: '4px 8px' }}
                          >
                            <option value="free">Free</option>
                            <option value="pro">Pro</option>
                            <option value="institutional">Institutional</option>
                          </select>
                        </td>
                        <td className="text-right tabular-nums">{u.projects_count}</td>
                        <td>
                          <div className="row">
                            <span className={`badge ${u.is_active ? 'ok' : 'warn'}`}>
                              {u.is_active ? 'Active' : 'Suspended'}
                            </span>
                            {u.is_admin && <span className="badge">Admin</span>}
                          </div>
                        </td>
                        <td>
                          <div className="row">
                            <button
                              type="button"
                              className="g sm"
                              onClick={() => void updateUserRow(u, { is_active: !u.is_active })}
                            >
                              {u.is_active ? 'Suspend' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="g sm"
                              onClick={() => void updateUserRow(u, { is_admin: !u.is_admin })}
                            >
                              {u.is_admin ? 'Revoke Admin' : 'Make Admin'}
                            </button>
                            <button
                              type="button"
                              className="g sm"
                              onClick={() => {
                                setResetPwUser(u);
                                setResetPwValue('');
                                setResetPwErr('');
                              }}
                            >
                              Reset PW
                            </button>
                            {u.id !== adminUser.id && (
                              <button type="button" className="g sm danger" onClick={() => setConfirmDeleteUser(u)}>
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {view === 'projects' && (
          <div>
            <div className="top">
              <div>
                <h1>All Studies &amp; Workspaces</h1>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Inspect manuscript health, override workflow stages, or run Athena audits across any project.
                </p>
              </div>
              <input
                type="search"
                value={projQuery}
                onChange={(e) => setProjQuery(e.target.value)}
                placeholder="Search title, topic, or owner…"
                aria-label="Search projects"
                className="w-full sm:w-64"
                style={{ minHeight: 36 }}
              />
            </div>

            <div tabIndex={0} aria-label="Projects table" className="card table-scroll-wrap">
              {filteredProjects.length === 0 ? (
                <Empty
                  icon={<FolderSearch className="size-5" aria-hidden="true" />}
                  title="No matching studies"
                  description="Clear the search filter to view all projects."
                  action={
                    <Button variant="outline" size="sm" onClick={() => setProjQuery('')}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Study</th>
                      <th>Owner</th>
                      <th>Stage</th>
                      <th>Metrics</th>
                      <th>Controls</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProjects.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>#{p.id} · {p.title}</div>
                          <div className="subtle">{p.doc_type.replace('_', ' ')} · {p.method}</div>
                        </td>
                        <td><div className="subtle">{p.owner_email}</div></td>
                        <td>
                          <select
                            aria-label={`Stage for project ${p.id}`}
                            value={p.stage}
                            onChange={(e) => void updateProjectStage(p, e.target.value)}
                            style={{ width: 120, minHeight: 32, padding: '4px 8px' }}
                          >
                            <option value="proposal">Proposal</option>
                            <option value="drafting">Drafting</option>
                            <option value="review">Review</option>
                            <option value="completed">Completed</option>
                          </select>
                        </td>
                        <td>
                          <div className="subtle tabular-nums">
                            {p.word_count} words · {p.files_count} src · {p.figures_count} fig · {p.concept_nodes_count} nodes
                          </div>
                        </td>
                        <td>
                          <div className="row">
                            <button type="button" className="g sm" onClick={() => void triggerProjectAthena(p)}>
                              Athena Audit
                            </button>
                            <button type="button" className="g sm" onClick={() => queueActionForProject(p)}>
                              + Action Item
                            </button>
                            <button type="button" className="g sm danger" onClick={() => setConfirmDeleteProj(p)}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {view === 'logs' && (
          <div>
            <div className="top">
              <div>
                <h1>Live Activity Trail</h1>
                <p className="hint" style={{ marginBottom: 0 }}>
                  Cross-port audit feed tracking Researcher API (:8000) and Master Control (:8001) events.
                </p>
              </div>
              <div className="row">
                <select value={logCategory} onChange={(e) => setLogCategory(e.target.value)} aria-label="Filter category" style={{ width: 140, minHeight: 34 }}>
                  <option value="all">All categories</option>
                  <option value="admin">Admin</option>
                  <option value="action_item">Action Items</option>
                  <option value="auth">Auth</option>
                  <option value="project">Projects</option>
                  <option value="agent">Athena Agents</option>
                </select>
                <input
                  type="search"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Filter logs…"
                  style={{ width: 190, minHeight: 34 }}
                />
                <button type="button" className="g sm" onClick={() => void refreshAll()}>
                  Refresh
                </button>
              </div>
            </div>

            <div tabIndex={0} aria-label="Activity log table" className="card table-scroll-wrap">
              {filteredLogs.length === 0 ? (
                <Empty
                  icon={<FolderSearch className="size-5" aria-hidden="true" />}
                  title="No activity entries match your filters"
                  description="Reset the category or search filter to view recent Researcher Studio and Master Control events."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setLogCategory('all');
                        setLogQuery('');
                      }}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Port</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((row) => (
                      <tr key={row.id}>
                        <td className="subtle tabular-nums whitespace-nowrap">{new Date(row.created_at).toLocaleString()}</td>
                        <td><span className={`badge tabular-nums ${row.port === 8001 ? 'ok' : ''}`}>:{row.port}</span></td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{row.actor_email}</div>
                          <div className="subtle">{row.category}</div>
                        </td>
                        <td><code>{row.action}</code></td>
                        <td className="subtle">{Object.keys(row.detail || {}).length ? JSON.stringify(row.detail) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </main>

      <Dialog
        open={Boolean(resetPwUser)}
        onClose={() => {
          if (!modalBusy) setResetPwUser(null);
        }}
        title="Reset researcher password"
        description={resetPwUser ? `Set a new temporary password (minimum 8 characters) for ${resetPwUser.email}.` : undefined}
      >
        <form onSubmit={submitResetUserPassword} className="flex flex-col gap-3">
          <div className="field mb-0">
            <label htmlFor="adm-reset-pw">Temporary password</label>
            <input
              id="adm-reset-pw"
              type="password"
              value={resetPwValue}
              onChange={(e) => setResetPwValue(e.target.value)}
              minLength={8}
              required
              placeholder="At least 8 characters"
            />
          </div>
          {resetPwErr && <Alert variant="err">{resetPwErr}</Alert>}
          <DialogFooter className="mt-2">
            <Button variant="outline" size="sm" onClick={() => setResetPwUser(null)} disabled={modalBusy}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={modalBusy}>
              {modalBusy ? 'Saving…' : 'Update password'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <AlertDialog
        open={Boolean(confirmDeleteUser)}
        onOpenChange={(open) => {
          if (!open && !modalBusy) setConfirmDeleteUser(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete researcher account?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDeleteUser
                ? `Permanently delete ${confirmDeleteUser.email} and all of their projects, files, and references?`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={modalBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={modalBusy}
              onClick={(e) => {
                e.preventDefault();
                void confirmRemoveUser();
              }}
            >
              {modalBusy ? 'Deleting…' : 'Delete user'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(confirmDeleteProj)}
        onOpenChange={(open) => {
          if (!open && !modalBusy) setConfirmDeleteProj(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDeleteProj
                ? `Remove "${confirmDeleteProj.title}" (#${confirmDeleteProj.id}) and all associated sections and files?`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={modalBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={modalBusy}
              onClick={(e) => {
                e.preventDefault();
                void confirmRemoveProject();
              }}
            >
              {modalBusy ? 'Deleting…' : 'Delete project'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {toastMsg && <div className="toast" role="status" aria-live="polite">{toastMsg}</div>}
    </div>
  );
}
