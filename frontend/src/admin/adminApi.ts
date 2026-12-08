const ADMIN_TOKEN_KEY = 'pw_admin_token';
const ADMIN_BASE = '/admin-api';

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const tok = getAdminToken();
  if (tok) headers.set('Authorization', `Bearer ${tok}`);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${ADMIN_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const data = await res.json();
      msg = data.detail || JSON.stringify(data);
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export type AdminUserRow = {
  id: number;
  email: string;
  name: string;
  plan: string;
  is_active: boolean;
  is_admin: boolean;
  projects_count: number;
  created_at: string;
};

export type AdminProjectRow = {
  id: number;
  title: string;
  topic: string;
  doc_type: string;
  method: string;
  stage: string;
  owner_id: number;
  owner_email: string;
  owner_name: string;
  word_count: number;
  files_count: number;
  figures_count: number;
  references_count: number;
  concept_nodes_count: number;
  created_at: string;
  updated_at: string;
};

export type SystemControls = {
  id: number;
  allow_registration: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  default_plan: 'free' | 'pro' | 'institutional';
  ai_mode_override: 'auto' | 'openai' | 'deterministic_local';
  announcement_banner: string;
  updated_at: string;
};

export type AdminOverview = {
  counts: {
    users: number;
    active_users: number;
    suspended_users: number;
    projects: number;
    proposals: number;
    full_studies: number;
    words: number;
    source_files: number;
    figures: number;
    references: number;
    open_action_items: number;
    blocked_action_items: number;
    disk_files: number;
    disk_kb: number;
  };
  runtime: {
    environment: string;
    main_api_port: number;
    admin_api_port: number;
    admin_ui_port: number;
    ai_provider_configured: boolean;
    ai_model: string;
  };
  controls: SystemControls;
};

export type ActionItemRow = {
  id: number;
  title: string;
  description: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'todo' | 'in_progress' | 'blocked' | 'done';
  assignee: string;
  project_id: number | null;
  project_title: string | null;
  user_id: number | null;
  user_email: string | null;
  due_note: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type ActivityLogRow = {
  id: number;
  actor_email: string;
  actor_role: string;
  category: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown>;
  port: number;
  created_at: string;
};

export const adminApi = {
  login: (body: { email?: string; password?: string; master_key?: string }) =>
    req<{ access_token: string }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => req<{ id: number; email: string; name: string; plan: string }>('/auth/me'),
  overview: () => req<AdminOverview>('/overview'),
  updateControls: (body: Partial<SystemControls>) =>
    req<SystemControls>('/controls', { method: 'PATCH', body: JSON.stringify(body) }),
  users: (q = '') => req<AdminUserRow[]>(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  updateUser: (id: number, body: { plan?: string; is_active?: boolean; is_admin?: boolean; reset_password?: string }) =>
    req(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUser: (id: number) => req<{ ok: boolean }>(`/users/${id}`, { method: 'DELETE' }),
  projects: (q = '') => req<AdminProjectRow[]>(`/projects${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  updateProject: (id: number, body: { stage?: string; doc_type?: string; method?: string }) =>
    req(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  runProjectAgents: (id: number, targetSection = 'intro') =>
    req<{ context_bus: { token_savings_pct: number; selective_tokens_estimate: number } }>(
      `/projects/${id}/agents/run?target_section=${encodeURIComponent(targetSection)}`,
      { method: 'POST' },
    ),
  deleteProject: (id: number) => req<{ ok: boolean }>(`/projects/${id}`, { method: 'DELETE' }),
  actionItems: (params: { status?: string; priority?: string; q?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.priority && params.priority !== 'all') sp.set('priority', params.priority);
    if (params.q) sp.set('q', params.q);
    const qs = sp.toString();
    return req<ActionItemRow[]>(`/action-items${qs ? `?${qs}` : ''}`);
  },
  createActionItem: (body: {
    title: string;
    description?: string;
    category?: string;
    priority?: ActionItemRow['priority'];
    status?: ActionItemRow['status'];
    assignee?: string;
    project_id?: number | null;
    due_note?: string;
  }) => req<ActionItemRow>('/action-items', { method: 'POST', body: JSON.stringify(body) }),
  updateActionItem: (id: number, body: Partial<ActionItemRow>) =>
    req<ActionItemRow>(`/action-items/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteActionItem: (id: number) => req<{ ok: boolean }>(`/action-items/${id}`, { method: 'DELETE' }),
  logs: (params: { category?: string; q?: string; limit?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.category && params.category !== 'all') sp.set('category', params.category);
    if (params.q) sp.set('q', params.q);
    if (params.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return req<ActivityLogRow[]>(`/logs${qs ? `?${qs}` : ''}`);
  },
};
