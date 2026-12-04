const BASE = import.meta.env.VITE_API_BASE || '/api';

export function getToken() { return localStorage.getItem('sp_token'); }
export function setToken(t: string) { localStorage.setItem('sp_token', t); }
export function clearToken() { localStorage.removeItem('sp_token'); }

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = j.detail || JSON.stringify(j); } catch {}
    throw new Error(msg);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text() as unknown as T;
}

export const api = {
  register: (body: { email: string; name: string; password: string }) => req<{ access_token: string }>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) => req<{ access_token: string }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => req<import('../lib/types').User>('/auth/me'),
  projects: () => req<import('../lib/types').Project[]>('/projects'),
  createProject: (body: any) => req<import('../lib/types').Project>('/projects', { method: 'POST', body: JSON.stringify(body) }),
  project: (id: number) => req<import('../lib/types').ProjectDetail>(`/projects/${id}`),
  saveSection: (id: number, key: string, body: any) => req(`/projects/${id}/sections/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(body) }),
  createVersion: (id: number, body: any) => req(`/projects/${id}/versions`, { method: 'POST', body: JSON.stringify(body) }),
  uploadFile: async (id: number, file: File, section_hint: string) => {
    const fd = new FormData(); fd.append('file', file); fd.append('section_hint', section_hint);
    return req(`/projects/${id}/files`, { method: 'POST', body: fd });
  },
  deleteFile: (id: number, fid: number) => req(`/projects/${id}/files/${fid}`, { method: 'DELETE' }),
  createFigure: (id: number, body: any) => req(`/projects/${id}/figures`, { method: 'POST', body: JSON.stringify(body) }),
  updateFigure: (id: number, fid: number, body: any) => req(`/projects/${id}/figures/${fid}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteFigure: (id: number, fid: number) => req(`/projects/${id}/figures/${fid}`, { method: 'DELETE' }),
  aiGuidance: (id: number, body: any) => req<any>(`/projects/${id}/ai/guidance`, { method: 'POST', body: JSON.stringify(body) }),
  exportMarkdown: async (id: number) => {
    const token = getToken();
    const res = await fetch(`${BASE}/projects/${id}/export/markdown`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error('Export failed');
    return res.text();
  },
};
