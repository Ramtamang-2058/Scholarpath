import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ClipboardList,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { DataAnalysisResult, ProjectDetail, Survey, SurveyQuestion, SurveyQuestionType } from '../lib/types';
import { Alert } from './ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Empty } from './ui/empty';
import { ErrorState } from './ui/error-state';
import { Skeleton } from './ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';

const QUESTION_TYPES: Array<{ value: SurveyQuestionType; label: string }> = [
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'likert_scale', label: 'Likert scale (1–5 / 1–7)' },
  { value: 'short_text', label: 'Short answer' },
  { value: 'paragraph', label: 'Paragraph' },
];

function makeBlankQuestion(index: number): SurveyQuestion {
  return {
    id: `q_${Date.now().toString(36)}_${index}`,
    type: 'multiple_choice',
    title: `Question ${index}`,
    description: '',
    required: false,
    options: ['Option 1', 'Option 2', 'Option 3'],
    scale_min: 1,
    scale_max: 5,
    scale_low_label: 'Strongly disagree',
    scale_high_label: 'Strongly agree',
  };
}

export default function SurveysView({
  detail,
  onReload,
  onSyncedToDataLab,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  onReload: () => Promise<void>;
  onSyncedToDataLab?: (analysis: DataAnalysisResult, fileId: number) => void;
  onNavigate?: (view: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<'questions' | 'apps_script' | 'responses'>('questions');

  // Draft state for selected survey
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<SurveyQuestion[]>([]);
  const [draftOpen, setDraftOpen] = useState(true);
  const [dirty, setDirty] = useState(false);

  const [appsScript, setAppsScript] = useState<{ filename: string; script: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Survey | null>(null);

  const activeSurvey = surveys.find((s) => s.id === selectedId) || surveys[0] || null;

  const hydrateDraft = useCallback((s: Survey | null) => {
    if (!s) {
      setDraftTitle('');
      setDraftDesc('');
      setDraftQuestions([]);
      setDraftOpen(true);
      setDirty(false);
      return;
    }
    setDraftTitle(s.title);
    setDraftDesc(s.description || '');
    setDraftQuestions(s.questions || []);
    setDraftOpen(s.is_open);
    setDirty(false);
  }, []);

  const loadSurveys = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const list = await api.listSurveys(project.id);
      setSurveys(list);
      const nextActive = list.find((s) => s.id === selectedId) || list[0] || null;
      setSelectedId(nextActive?.id ?? null);
      hydrateDraft(nextActive);
    } catch (e: unknown) {
      setLoadErr(e instanceof Error ? e.message : 'Could not load surveys');
    } finally {
      setLoading(false);
    }
  }, [hydrateDraft, project.id, selectedId]);

  useEffect(() => {
    let active = true;
    api
      .listSurveys(project.id)
      .then((list) => {
        if (!active) return;
        setSurveys(list);
        const first = list[0] || null;
        setSelectedId(first?.id ?? null);
        hydrateDraft(first);
      })
      .catch((e: unknown) => {
        if (active) setLoadErr(e instanceof Error ? e.message : 'Could not load surveys');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrateDraft, project.id]);

  async function createNewSurvey(withAthena: boolean) {
    setBusy(true);
    try {
      const created = await api.createSurvey(project.id, {
        title: `${project.title} — Questionnaire`,
        description: project.topic || 'Research data collection questionnaire.',
        generate_with_athena: withAthena,
        questions: withAthena ? [] : [makeBlankQuestion(1)],
      });
      setSurveys((prev) => [created, ...prev]);
      setSelectedId(created.id);
      hydrateDraft(created);
      setAppsScript(null);
      setSubTab('questions');
      toast(withAthena ? 'Athena built starter survey questions' : 'Blank survey created');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Could not create survey');
    } finally {
      setBusy(false);
    }
  }

  async function saveActiveSurvey() {
    if (!activeSurvey) return;
    setBusy(true);
    try {
      const updated = await api.updateSurvey(project.id, activeSurvey.id, {
        title: draftTitle.trim() || activeSurvey.title,
        description: draftDesc.trim(),
        questions: draftQuestions,
        is_open: draftOpen,
      });
      setSurveys((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      hydrateDraft(updated);
      setAppsScript(null);
      toast('Survey saved');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Could not save survey');
    } finally {
      setBusy(false);
    }
  }

  async function toggleOpenStatus() {
    if (!activeSurvey) return;
    const nextOpen = !draftOpen;
    setDraftOpen(nextOpen);
    try {
      const updated = await api.updateSurvey(project.id, activeSurvey.id, { is_open: nextOpen });
      setSurveys((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      toast(nextOpen ? 'Survey is now accepting responses' : 'Survey paused');
    } catch (e: unknown) {
      setDraftOpen(!nextOpen);
      toast(e instanceof Error ? e.message : 'Could not update status');
    }
  }

  async function loadAppsScript() {
    if (!activeSurvey) return;
    if (dirty) await saveActiveSurvey();
    setBusy(true);
    try {
      const res = await api.getSurveyAppsScript(project.id, activeSurvey.id);
      setAppsScript(res);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Could not generate Google Apps Script');
    } finally {
      setBusy(false);
    }
  }

  async function syncToDataLab() {
    if (!activeSurvey) return;
    setBusy(true);
    try {
      const res = await api.syncSurveyToDataLab(project.id, activeSurvey.id);
      await onReload();
      toast(
        res.refreshed
          ? `Refreshed read-only live snapshot in Data Lab (${activeSurvey.response_count} responses)`
          : `Created read-only live snapshot in Data Lab (${activeSurvey.response_count} responses)`,
      );
      onSyncedToDataLab?.(res.analysis, res.file.id);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Sync to Data Lab failed');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteSurvey() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteSurvey(project.id, deleteTarget.id);
      const remaining = surveys.filter((s) => s.id !== deleteTarget.id);
      setSurveys(remaining);
      const next = remaining[0] || null;
      setSelectedId(next?.id ?? null);
      hydrateDraft(next);
      setDeleteTarget(null);
      toast('Survey deleted');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  function updateQuestion(idx: number, patch: Partial<SurveyQuestion>) {
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
    setDirty(true);
  }

  function moveQuestion(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= draftQuestions.length) return;
    const copy = [...draftQuestions];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setDraftQuestions(copy);
    setDirty(true);
  }

  function removeQuestion(idx: number) {
    setDraftQuestions((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  }

  function downloadGsFile() {
    if (!appsScript) return;
    const blob = new Blob([appsScript.script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = appsScript.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadResponsesCsv() {
    if (!activeSurvey) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['ResponseID', 'SubmittedAt', 'Respondent', ...activeSurvey.questions.map((q) => q.title)];
    const lines = [headers.map(esc).join(',')];
    for (const r of activeSurvey.responses) {
      const row = [
        r.id,
        r.created_at,
        r.respondent_label,
        ...activeSurvey.questions.map((q) => {
          const val = r.answers[q.id];
          return Array.isArray(val) ? val.join('; ') : (val ?? '');
        }),
      ];
      lines.push(row.map(esc).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSurvey.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_responses.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (loadErr) {
    return <ErrorState title="Could not load surveys" message={loadErr} onRetry={() => void loadSurveys()} />;
  }

  const shareUrl = activeSurvey ? `${window.location.origin}/?survey=${activeSurvey.share_token}` : '';

  return (
    <div className="flex flex-col gap-4">
      <div className="top">
        <div>
          <h1>Surveys &amp; Forms</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Design shareable questionnaires, export Google Apps Script (.gs), and send collected response results to Data &amp; Analysis Lab.
          </p>
        </div>
        {onNavigate && detail.project.doc_type !== 'proposal' && (
          <Button variant="outline" size="sm" onClick={() => onNavigate('data')}>
            <BarChart3 className="size-3.5" aria-hidden="true" />
            Data &amp; Analysis →
          </Button>
        )}
      </div>

      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {surveys.length > 0 && (
            <select
              aria-label="Select survey"
              value={activeSurvey?.id ?? ''}
              onChange={(e) => {
                const found = surveys.find((s) => s.id === Number(e.target.value)) || null;
                setSelectedId(found?.id ?? null);
                hydrateDraft(found);
                setAppsScript(null);
              }}
              style={{ minWidth: 210, minHeight: 36 }}
            >
              {surveys.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.response_count} resp)
                </option>
              ))}
            </select>
          )}
          <Button variant="outline" size="sm" onClick={() => void createNewSurvey(false)} disabled={busy}>
            <Plus className="size-3.5" aria-hidden="true" />
            Blank survey
          </Button>
          <Button size="sm" onClick={() => void createNewSurvey(true)} disabled={busy}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            Athena generate survey
          </Button>
        </div>
        {activeSurvey && (
          <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(activeSurvey)} disabled={busy}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete survey
          </Button>
        )}
      </div>

      {!activeSurvey ? (
        <Empty
          icon={<ClipboardList className="size-5" aria-hidden="true" />}
          title="No questionnaires yet"
          description="Create a shareable Paperwise survey link for participants, export a Google Apps Script (.gs) to spin up a Google Form, and analyze collected responses directly in Data Lab."
          action={
            <Button size="sm" onClick={() => void createNewSurvey(true)} disabled={busy}>
              <Sparkles className="size-3.5" aria-hidden="true" />
              Generate starter survey with Athena
            </Button>
          }
          secondaryAction={
            <Button variant="outline" size="sm" onClick={() => void createNewSurvey(false)} disabled={busy}>
              Start blank form
            </Button>
          }
        />
      ) : (
        <>
          {/* Shareable Link + Quick Actions Bar */}
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant={draftOpen ? 'ok' : 'warn'}>
                    {draftOpen ? 'Accepting responses' : 'Paused'}
                  </Badge>
                  <Badge className="tabular-nums">{activeSurvey.response_count} responses</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => void toggleOpenStatus()}>
                    {draftOpen ? 'Pause responses' : 'Reopen form'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void syncToDataLab()}
                    disabled={busy || activeSurvey.response_count === 0}
                  >
                    <BarChart3 className="size-3.5" aria-hidden="true" />
                    Sync live snapshot → Data Lab
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-secondary/45 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Shareable link
                </span>
                <code className="min-w-0 flex-1 truncate text-xs text-foreground">{shareUrl}</code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(shareUrl);
                    toast('Shareable survey link copied');
                  }}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  Copy
                </Button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="g sm"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Open live form
                </a>
              </div>
            </CardContent>
          </Card>

          {/* Sub-tabs: Builder | Google Apps Script | Responses */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="seg" role="tablist" aria-label="Survey workspace tabs">
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'questions'}
                className={`seg-btn${subTab === 'questions' ? ' on' : ''}`}
                onClick={() => setSubTab('questions')}
              >
                Form builder ({draftQuestions.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'apps_script'}
                className={`seg-btn${subTab === 'apps_script' ? ' on' : ''}`}
                onClick={() => {
                  setSubTab('apps_script');
                  void loadAppsScript();
                }}
              >
                Google Apps Script (.gs)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'responses'}
                className={`seg-btn${subTab === 'responses' ? ' on' : ''}`}
                onClick={() => setSubTab('responses')}
              >
                Responses ({activeSurvey.response_count})
              </button>
            </div>

            {subTab === 'questions' && (
              <Button size="sm" onClick={() => void saveActiveSurvey()} disabled={busy || !dirty}>
                {busy ? 'Saving…' : dirty ? 'Save form changes' : 'Saved'}
              </Button>
            )}
          </div>

          {subTab === 'questions' && (
            <div className="flex flex-col gap-3">
              <Card>
                <CardContent className="flex flex-col gap-3 pt-4">
                  <div className="field mb-0">
                    <label htmlFor="sv-title">Survey title</label>
                    <input
                      id="sv-title"
                      type="text"
                      value={draftTitle}
                      onChange={(e) => {
                        setDraftTitle(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </div>
                  <div className="field mb-0">
                    <label htmlFor="sv-desc">Instructions for participants</label>
                    <textarea
                      id="sv-desc"
                      className="plain"
                      style={{ minHeight: 72 }}
                      value={draftDesc}
                      onChange={(e) => {
                        setDraftDesc(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </div>
                </CardContent>
              </Card>

              {draftQuestions.map((q, idx) => (
                <Card key={q.id}>
                  <CardContent className="flex flex-col gap-3 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                        Question {idx + 1}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`Question ${idx + 1} type`}
                          value={q.type}
                          onChange={(e) => updateQuestion(idx, { type: e.target.value as SurveyQuestionType })}
                          className="w-full max-w-[185px] min-w-[130px]"
                          style={{ minHeight: 32, padding: '4px 8px', fontSize: 13 }}
                        >
                          {QUESTION_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Move up"
                          disabled={idx === 0}
                          onClick={() => moveQuestion(idx, -1)}
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Move down"
                          disabled={idx === draftQuestions.length - 1}
                          onClick={() => moveQuestion(idx, 1)}
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon"
                          aria-label="Remove question"
                          onClick={() => removeQuestion(idx)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
                      <input
                        type="text"
                        value={q.title}
                        onChange={(e) => updateQuestion(idx, { title: e.target.value })}
                        placeholder="Question prompt…"
                        aria-label={`Question ${idx + 1} title`}
                      />
                      <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[13px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>

                    {(q.type === 'multiple_choice' || q.type === 'checkboxes') && (
                      <div className="field mb-0">
                        <label>Choices (one per line)</label>
                        <textarea
                          className="plain"
                          style={{ minHeight: 76 }}
                          value={(q.options || []).join('\n')}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              options: e.target.value.split('\n'),
                            })
                          }
                        />
                      </div>
                    )}

                    {q.type === 'likert_scale' && (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="field mb-0">
                          <label>Scale max</label>
                          <select
                            value={q.scale_max || 5}
                            onChange={(e) => updateQuestion(idx, { scale_min: 1, scale_max: Number(e.target.value) })}
                          >
                            <option value={5}>1 to 5 (Likert)</option>
                            <option value={7}>1 to 7 (Likert)</option>
                          </select>
                        </div>
                        <div className="field mb-0">
                          <label>Low label</label>
                          <input
                            type="text"
                            value={q.scale_low_label}
                            onChange={(e) => updateQuestion(idx, { scale_low_label: e.target.value })}
                          />
                        </div>
                        <div className="field mb-0">
                          <label>High label</label>
                          <input
                            type="text"
                            value={q.scale_high_label}
                            onChange={(e) => updateQuestion(idx, { scale_high_label: e.target.value })}
                          />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDraftQuestions((prev) => [...prev, makeBlankQuestion(prev.length + 1)]);
                    setDirty(true);
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add question
                </Button>
                <Button size="sm" onClick={() => void saveActiveSurvey()} disabled={busy || !dirty}>
                  {busy ? 'Saving…' : dirty ? 'Save form changes' : 'All changes saved'}
                </Button>
              </div>
            </div>
          )}

          {subTab === 'apps_script' && (
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base font-sans font-semibold">
                    <Code2 className="size-4" aria-hidden="true" />
                    Google Apps Script (`FormApp`) Generator
                  </CardTitle>
                  <CardDescription>
                    Creates an identical Google Form and links a Google Sheet automatically.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!appsScript}
                    onClick={() => {
                      if (!appsScript) return;
                      void navigator.clipboard.writeText(appsScript.script);
                      toast('Google Apps Script copied');
                    }}
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                    Copy script
                  </Button>
                  <Button size="sm" disabled={!appsScript} onClick={downloadGsFile}>
                    <Download className="size-3.5" aria-hidden="true" />
                    Download .gs
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 pt-4">
                <Alert variant="info">
                  <strong>3-step Google Forms setup:</strong> (1) Open{' '}
                  <a href="https://script.google.com" target="_blank" rel="noreferrer">
                    script.google.com
                  </a>{' '}
                  → New project, (2) Paste this script and run <code>createPaperwiseForm</code>, (3) Copy the published form URL from Execution Log (and export CSV responses back into Paperwise Data Lab).
                </Alert>
                <pre className="mono-box m-0 max-h-[420px] overflow-auto whitespace-pre-wrap">
                  {appsScript ? appsScript.script : 'Generating script…'}
                </pre>
              </CardContent>
            </Card>
          )}

          {subTab === 'responses' && (
            <div className="flex flex-col gap-3">
              {activeSurvey.responses.length === 0 ? (
                <Empty
                  icon={<ClipboardList className="size-5" aria-hidden="true" />}
                  title="No responses collected yet"
                  description="Copy the shareable link above and send it to participants. Submitted responses appear here in real time."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(shareUrl);
                        toast('Shareable survey link copied');
                      }}
                    >
                      <Copy className="size-3.5" aria-hidden="true" />
                      Copy shareable link
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="subtle tabular-nums">
                      Showing {activeSurvey.responses.length} collected response(s)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={downloadResponsesCsv}>
                        <Download className="size-3.5" aria-hidden="true" />
                        Download CSV
                      </Button>
                      <Button size="sm" onClick={() => void syncToDataLab()} disabled={busy}>
                        <BarChart3 className="size-3.5" aria-hidden="true" />
                        Sync live snapshot → Data Lab
                      </Button>
                    </div>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Participant</TableHead>
                        {activeSurvey.questions.map((q) => (
                          <TableHead key={q.id} className="max-w-[200px] truncate" title={q.title}>
                            {q.title}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeSurvey.responses.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="tabular-nums text-muted-foreground">{r.id}</TableCell>
                          <TableCell className="font-medium">{r.respondent_label}</TableCell>
                          {activeSurvey.questions.map((q) => {
                            const val = r.answers[q.id];
                            const txt = Array.isArray(val) ? val.join('; ') : String(val ?? '—');
                            return (
                              <TableCell key={q.id} className="max-w-[220px] truncate" title={txt}>
                                {txt || '—'}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </div>
          )}
        </>
      )}

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete survey permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `This removes "${deleteTarget.title}" and all ${deleteTarget.response_count} collected responses.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteSurvey();
              }}
            >
              {busy ? 'Deleting…' : 'Delete survey'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
