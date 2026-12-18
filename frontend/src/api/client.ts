import type {
  AgentRunResponse,
  AIGuidanceResponse,
  AuditReport,
  ConceptMapData,
  ContextBusResponse,
  DataAnalysisResult,
  DiscussMessage,
  Figure,
  HumanizeAllResponse,
  HumanizeResponse,
  KnowledgeGraphAnalysis,
  Project,
  ProjectDetail,
  PublicSurvey,
  Reference,
  ScreeningItem,
  SectionState,
  SourceFile,
  Survey,
  SurveyQuestion,
  User,
} from '../lib/types';

const BASE = import.meta.env.VITE_API_BASE || '/api';

const figureImagePromiseCache = new Map<string, Promise<string>>();
const figureImageBlobUrls = new Map<string, string>();

export function getToken() {
  return localStorage.getItem('sp_token');
}
export function setToken(t: string) {
  localStorage.setItem('sp_token', t);
}
export function clearToken() {
  localStorage.removeItem('sp_token');
  figureImageBlobUrls.forEach((url) => URL.revokeObjectURL(url));
  figureImageBlobUrls.clear();
  figureImagePromiseCache.clear();
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j.detail || JSON.stringify(j);
    } catch {}
    throw new Error(msg);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text() as unknown as T;
}

export const api = {
  register: (body: { email: string; name: string; password: string }) =>
    req<{ access_token: string }>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    req<{ access_token: string }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => req<User>('/auth/me'),

  projects: () => req<Project[]>('/projects'),
  createProject: (body: { title: string; topic: string; doc_type: string; method: string; template_json?: Record<string, unknown> }) =>
    req<Project>('/projects', { method: 'POST', body: JSON.stringify(body) }),
  seedDemo: () => req<Project>('/projects/seed-demo', { method: 'POST' }),
  updateProject: (id: number, body: Partial<Project>) =>
    req<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProject: (id: number) => req<{ ok: boolean }>(`/projects/${id}`, { method: 'DELETE' }),
  project: (id: number) => req<ProjectDetail>(`/projects/${id}`),

  saveSection: (id: number, key: string, body: { key: string; title: string; content_json: Record<string, unknown>; text_plain: string; word_count: number }) =>
    req(`/projects/${id}/sections/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(body) }),

  updateSectionState: (id: number, key: string, body: Partial<SectionState>) =>
    req<SectionState>(`/projects/${id}/section-state/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(body) }),
  postDiscuss: (id: number, key: string, message: string) =>
    req<{ discuss_json: DiscussMessage[] }>(`/projects/${id}/section-state/${encodeURIComponent(key)}/discuss`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  createVersion: (id: number, body: { label: string; auto: boolean; snapshot_json: Record<string, unknown> }) =>
    req<{ ok: boolean; id: number }>(`/projects/${id}/versions`, { method: 'POST', body: JSON.stringify(body) }),
  restoreVersion: (id: number, vid: number) =>
    req<{ ok: boolean }>(`/projects/${id}/versions/${vid}/restore`, { method: 'POST' }),

  uploadFile: async (id: number, file: File, section_hint = 'auto') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('section_hint', section_hint);
    return req<SourceFile>(`/projects/${id}/files`, { method: 'POST', body: fd });
  },
  fileLines: (id: number, fid: number) =>
    req<{ id: number; filename: string; section_hint: string; status: string; lines: string[]; analysis: SourceFile['analysis'] }>(`/projects/${id}/files/${fid}/lines`),
  updateFile: (id: number, fid: number, body: { agree?: string | null; notes?: string; section_hint?: string }) =>
    req<SourceFile>(`/projects/${id}/files/${fid}`, { method: 'PATCH', body: JSON.stringify(body) }),
  trashFile: (id: number, fid: number) => req<{ ok: boolean }>(`/projects/${id}/files/${fid}/trash`, { method: 'POST' }),
  restoreFile: (id: number, fid: number) => req<{ ok: boolean }>(`/projects/${id}/files/${fid}/restore`, { method: 'POST' }),
  deleteFileForever: (id: number, fid: number) => req<{ ok: boolean }>(`/projects/${id}/files/${fid}`, { method: 'DELETE' }),

  createFigure: (id: number, body: Partial<Figure>) =>
    req<Figure>(`/projects/${id}/figures`, { method: 'POST', body: JSON.stringify(body) }),
  updateFigure: (id: number, fid: number, body: Partial<Figure>) =>
    req<Figure>(`/projects/${id}/figures/${fid}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteFigure: (id: number, fid: number) =>
    req<{ ok: boolean }>(`/projects/${id}/figures/${fid}`, { method: 'DELETE' }),
  uploadFigureImage: async (projectId: number, figureId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return req<Figure>(`/projects/${projectId}/figures/${figureId}/image`, { method: 'POST', body: fd });
  },
  deleteFigureImage: (projectId: number, figureId: number) =>
    req<Figure>(`/projects/${projectId}/figures/${figureId}/image`, { method: 'DELETE' }),
  fetchFigureImageBlobUrl: (projectId: number, figureId: number, versionTag?: number | string): Promise<string> => {
    const cacheKey = `${projectId}:${figureId}:${versionTag ?? ''}`;
    const existing = figureImagePromiseCache.get(cacheKey);
    if (existing) return existing;
    const promise = (async () => {
      const token = getToken();
      const res = await fetch(`${BASE}/projects/${projectId}/figures/${figureId}/image`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error(`Could not load figure image (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      figureImageBlobUrls.set(cacheKey, url);
      return url;
    })().catch((err) => {
      figureImagePromiseCache.delete(cacheKey);
      throw err;
    });
    figureImagePromiseCache.set(cacheKey, promise);
    return promise;
  },
  reorderFigures: (projectId: number, orderedIds: number[]) =>
    req<Figure[]>(`/projects/${projectId}/figures/reorder`, {
      method: 'POST',
      body: JSON.stringify({ ordered_ids: orderedIds }),
    }),

  createReference: (id: number, body: Partial<Reference>) =>
    req<Reference>(`/projects/${id}/references`, { method: 'POST', body: JSON.stringify(body) }),
  importBibtex: (id: number, bibtex: string) =>
    req<{ imported: number; references: Reference[] }>(`/projects/${id}/references/import-bibtex`, {
      method: 'POST',
      body: JSON.stringify({ bibtex }),
    }),
  deleteReference: (id: number, rid: number) =>
    req<{ ok: boolean }>(`/projects/${id}/references/${rid}`, { method: 'DELETE' }),

  keywords: (id: number) =>
    req<{ sets: Array<{ name: string; purpose: string; query: string }>; databases: Array<{ name: string; url: string }>; recommended_filters: Record<string, string> }>(`/projects/${id}/research/keywords`),
  screenTitles: (id: number, titles: string[]) =>
    req<ScreeningItem[]>(`/projects/${id}/research/screen`, { method: 'POST', body: JSON.stringify({ titles }) }),
  decideScreening: (id: number, itemId: number, decision: 'pending' | 'keep' | 'skip') =>
    req<{ id: number; decision: string }>(`/projects/${id}/research/screen/${itemId}`, { method: 'PATCH', body: JSON.stringify({ decision }) }),
  deleteScreening: (id: number, itemId: number) =>
    req<{ ok: boolean }>(`/projects/${id}/research/screen/${itemId}`, { method: 'DELETE' }),

  aiGuidance: (id: number, body: { section_key: string; text: string; mode: string; brief_text?: string; question?: string }) =>
    req<AIGuidanceResponse>(`/projects/${id}/ai/guidance`, { method: 'POST', body: JSON.stringify(body) }),
  promoteProject: (id: number, target_doc_type: 'thesis' | 'research_paper' | 'manuscript') =>
    req<Project>(`/projects/${id}/promote`, { method: 'POST', body: JSON.stringify({ target_doc_type }) }),
  generateConceptMap: (id: number) =>
    req<ConceptMapData>(`/projects/${id}/concept-map/generate`, { method: 'POST' }),
  analyzeKnowledgeGraph: (id: number) =>
    req<KnowledgeGraphAnalysis>(`/projects/${id}/concept-map/analyze`, { method: 'POST' }),
  listSurveys: (id: number) =>
    req<Survey[]>(`/projects/${id}/surveys`),
  createSurvey: (
    id: number,
    body: { title: string; description?: string; questions?: SurveyQuestion[]; generate_with_athena?: boolean; is_open?: boolean },
  ) => req<Survey>(`/projects/${id}/surveys`, { method: 'POST', body: JSON.stringify(body) }),
  updateSurvey: (
    id: number,
    surveyId: number,
    body: { title?: string; description?: string; questions?: SurveyQuestion[]; is_open?: boolean },
  ) => req<Survey>(`/projects/${id}/surveys/${surveyId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteSurvey: (id: number, surveyId: number) =>
    req<{ ok: boolean }>(`/projects/${id}/surveys/${surveyId}`, { method: 'DELETE' }),
  getSurveyAppsScript: (id: number, surveyId: number) =>
    req<{ filename: string; script: string }>(`/projects/${id}/surveys/${surveyId}/apps-script`),
  syncSurveyToDataLab: (id: number, surveyId: number) =>
    req<{ file: SourceFile; analysis: DataAnalysisResult; refreshed?: boolean }>(`/projects/${id}/surveys/${surveyId}/sync-to-data-lab`, { method: 'POST' }),
  duplicateDataFile: (id: number, fileId: number) =>
    req<{ file: SourceFile; analysis: DataAnalysisResult }>(`/projects/${id}/data/files/${fileId}/duplicate`, { method: 'POST' }),
  cleanWorkingCopy: (id: number, fileId: number, drop_columns: string[]) =>
    req<{ file: SourceFile; analysis: DataAnalysisResult }>(`/projects/${id}/data/files/${fileId}/clean`, {
      method: 'POST',
      body: JSON.stringify({ drop_columns }),
    }),
  getPublicSurvey: (token: string) =>
    req<PublicSurvey>(`/public/surveys/${encodeURIComponent(token)}`),
  submitPublicSurvey: (token: string, body: { respondent_label: string; answers: Record<string, string | number | string[]> }) =>
    req<{ ok: boolean; id: number; created_at: string }>(`/public/surveys/${encodeURIComponent(token)}/responses`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  humanizeDraft: (id: number, body: { text: string; section_key?: string; tone?: string }) =>
    req<HumanizeResponse>(`/projects/${id}/ai/humanize`, { method: 'POST', body: JSON.stringify(body) }),
  uploadUniversityTemplate: async (id: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return req<{ project: Project; extracted: Record<string, unknown> }>(`/projects/${id}/template/upload`, {
      method: 'POST',
      body: fd,
    });
  },
  clearUniversityTemplate: (id: number) =>
    req<Project>(`/projects/${id}/template/custom`, { method: 'DELETE' }),
  analyzeDataFile: async (id: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return req<{ file: SourceFile; analysis: DataAnalysisResult }>(`/projects/${id}/data/analyze`, {
      method: 'POST',
      body: fd,
    });
  },
  runDataFormula: (id: number, file_id: number, expression: string) =>
    req<{ expression: string; result: number }>(`/projects/${id}/data/formula`, {
      method: 'POST',
      body: JSON.stringify({ file_id, expression }),
    }),
  generateChartFigure: (id: number, body: { title: string; labels: string[]; values: number[]; section_key?: string }) =>
    req<Figure>(`/projects/${id}/data/generate-chart`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  contextBus: (id: number) => req<ContextBusResponse>(`/projects/${id}/context-bus`),
  runAgents: (id: number, target_section = 'intro') =>
    req<AgentRunResponse>(`/projects/${id}/agents/run`, {
      method: 'POST',
      body: JSON.stringify({ target_section }),
    }),
  humanizeAllSections: (id: number) =>
    req<HumanizeAllResponse>(`/projects/${id}/agents/humanize-all`, { method: 'POST' }),

  audit: (id: number) => req<AuditReport>(`/projects/${id}/audit`),

  exportMarkdown: async (id: number) => {
    const token = getToken();
    const res = await fetch(`${BASE}/projects/${id}/export/markdown`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Markdown export failed');
    return res.text();
  },
  exportDocx: async (id: number) => {
    const token = getToken();
    const res = await fetch(`${BASE}/projects/${id}/export/docx`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('DOCX export failed');
    return res.blob();
  },
};
