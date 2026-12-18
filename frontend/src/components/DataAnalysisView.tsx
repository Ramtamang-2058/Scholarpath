import { BarChart3, Copy, GitBranch, Lock, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import type { ConceptEdge, ConceptNode, DataAnalysisResult, ProjectDetail } from '../lib/types';
import SurveysView from './SurveysView';
import { Badge } from './ui/badge';
import { Empty } from './ui/empty';

export type DataLabTab = 'datasets' | 'surveys';

export default function DataAnalysisView({
  detail,
  tab = 'datasets',
  setTab,
  onReload,
  onOpenLine,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  tab?: DataLabTab;
  setTab?: (t: DataLabTab) => void;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [localTab, setLocalTab] = useState<DataLabTab>(tab);
  const activeTab = setTab ? tab : localTab;
  const changeTab = setTab || setLocalTab;

  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<DataAnalysisResult | null>(null);
  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [formulaExpr, setFormulaExpr] = useState('');
  const [formulaRes, setFormulaRes] = useState<{ expression: string; result: number } | null>(null);
  const [formulaErr, setFormulaErr] = useState('');

  const findingsFiles = detail.files.filter(
    (f) => f.status === 'active' && f.section_hint.toLowerCase().includes('finding'),
  );

  async function handleUpload(file: File) {
    setBusy(true);
    setFormulaRes(null);
    setFormulaErr('');
    try {
      const res = await api.analyzeDataFile(project.id, file);
      setLatest(res.analysis);
      setActiveFileId(res.file.id);
      await onReload();
      toast(`Imported ${file.name} as read-only original (0 LLM tokens used for stats)`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Data analysis failed');
    } finally {
      setBusy(false);
    }
  }

  async function duplicateWorkingCopy(fileId: number, filename: string) {
    setBusy(true);
    try {
      const res = await api.duplicateDataFile(project.id, fileId);
      setLatest(res.analysis);
      setActiveFileId(res.file.id);
      await onReload();
      toast(`Created editable working copy from ${filename}`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Could not duplicate dataset');
    } finally {
      setBusy(false);
    }
  }

  async function refreshSurveySnapshot(surveyId: number) {
    setBusy(true);
    try {
      const res = await api.syncSurveyToDataLab(project.id, surveyId);
      setLatest(res.analysis);
      setActiveFileId(res.file.id);
      await onReload();
      toast('Refreshed read-only snapshot from live survey responses');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Refresh failed');
    } finally {
      setBusy(false);
    }
  }

  async function saveAsTable(result: DataAnalysisResult) {
    await api.createFigure(project.id, {
      kind: 'table',
      section_key: 'findings',
      caption: `Summary analysis of ${result.filename}`,
      data_json: result.summary_table,
      order: detail.figures.length + 1,
    });
    await onReload();
    toast('Saved summary table directly into Findings');
  }

  async function generateChart(cand: { title: string; labels: string[]; values: number[] }) {
    setBusy(true);
    try {
      await api.generateChartFigure(project.id, {
        title: cand.title,
        labels: cand.labels,
        values: cand.values,
        section_key: 'findings',
      });
      await onReload();
      toast('Generated PNG chart and saved as Figure in Findings');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Chart generation failed');
    } finally {
      setBusy(false);
    }
  }

  async function runFormula(e: React.FormEvent) {
    e.preventDefault();
    if (!activeFileId || !formulaExpr.trim()) return;
    setFormulaErr('');
    try {
      const out = await api.runDataFormula(project.id, activeFileId, formulaExpr.trim());
      setFormulaRes(out);
    } catch (err: unknown) {
      setFormulaErr(err instanceof Error ? err.message : 'Invalid formula');
    }
  }

  async function shareToFindingsBrief(result: DataAnalysisResult) {
    const existing = detail.section_states['findings']?.brief_text || '';
    const line = `• ${result.compact_summary}`;
    const next = existing.trim() ? `${existing.trim()}\n${line}` : line;
    await api.updateSectionState(project.id, 'findings', {
      brief_text: next,
      brief_finalized: true,
    });
    await onReload();
    toast('Shared compact summary to Findings brief (raw rows withheld)');
  }

  async function pushQualitativeLinksToKnowledgeGraph(result: DataAnalysisResult) {
    const cur = project.concept_map_json || { nodes: [], edges: [] };
    const nodes: ConceptNode[] = [...(cur.nodes || [])];
    const edges: ConceptEdge[] = [...(cur.edges || [])];
    const existingByLabel = new Map(nodes.map((n) => [n.label.toLowerCase(), n.id]));

    const ensureNode = (label: string, role: ConceptNode['role'], idx: number): string => {
      const low = label.toLowerCase();
      const found = existingByLabel.get(low);
      if (found) return found;
      const nid = `n_dl_${Date.now().toString(36)}_${idx}`;
      nodes.push({
        id: nid,
        label,
        role,
        summary: `Discovered in Data Lab (${result.filename})`,
        x: 100 + (nodes.length % 4) * 190,
        y: 90 + Math.floor(nodes.length / 4) * 130,
      });
      existingByLabel.set(low, nid);
      return nid;
    };

    let idx = 0;
    for (const lk of result.knowledge_links || []) {
      const sId = ensureNode(lk.source, 'concept', idx++);
      const tId = ensureNode(lk.target, 'concept', idx++);
      const edgeKey = `${sId}->${tId}`;
      if (!edges.some((e) => `${e.source}->${e.target}` === edgeKey)) {
        edges.push({
          id: `e_dl_${Date.now().toString(36)}_${idx}`,
          source: sId,
          target: tId,
          label: `${lk.weight}x co-occurs`,
          polarity: 'yes',
        });
      }
    }

    await api.updateProject(project.id, { concept_map_json: { nodes, edges } });
    await onReload();
    toast('Sent qualitative links to Knowledge Graph');
    onNavigate('playground');
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>Data &amp; Analysis Lab</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Collect survey data or import read-only datasets, create editable working copies safely, and compute stats or PNG charts locally.
          </p>
        </div>
        <div className="row">
          <div className="seg" role="tablist" aria-label="Data Lab modes">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'datasets'}
              className={`seg-btn${activeTab === 'datasets' ? ' on' : ''}`}
              onClick={() => changeTab('datasets')}
            >
              Datasets &amp; Stats
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'surveys'}
              className={`seg-btn${activeTab === 'surveys' ? ' on' : ''}`}
              onClick={() => changeTab('surveys')}
            >
              Surveys &amp; Forms
            </button>
          </div>
          <button type="button" className="g sm" onClick={() => onNavigate('playground')}>
            <GitBranch className="size-3.5" aria-hidden="true" />
            Knowledge Graph →
          </button>
        </div>
      </div>

      {activeTab === 'surveys' ? (
        <SurveysView
          detail={detail}
          onReload={onReload}
          onSyncedToDataLab={(analysis, fid) => {
            setLatest(analysis);
            setActiveFileId(fid);
            changeTab('datasets');
          }}
          toast={toast}
        />
      ) : (
        <div>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <span className="subtle">
              Uploaded originals &amp; synced survey sheets stay read-only; duplicate any row for a working copy.
            </span>
            <label className="b sm" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
              {busy ? 'Analyzing…' : '+ Upload read-only dataset / transcript'}
              <input
                type="file"
                accept=".csv,.tsv,.xlsx,.txt,.md,.png,.jpg,.jpeg,.webp"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {latest && (
            <div className="card" style={{ marginBottom: 20 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <div className="row">
                  <strong>{latest.filename}</strong>
                  <span className="badge ok">{latest.kind.replace('_', ' ')}</span>
                  {typeof latest.empty_rows_removed === 'number' && (
                    <span className="badge tabular-nums">
                      Cleaned: {latest.row_count} rows ({latest.empty_rows_removed} empty dropped, {latest.missing_cells} missing cells)
                    </span>
                  )}
                </div>
                <div className="row">
                  <button type="button" className="g sm" onClick={() => void saveAsTable(latest)}>
                    + Save table to Findings
                  </button>
                  {latest.chart_candidates && latest.chart_candidates.length > 0 && (
                    <button
                      type="button"
                      className="g sm"
                      disabled={busy}
                      onClick={() => void generateChart(latest.chart_candidates![0])}
                    >
                      + Generate chart PNG
                    </button>
                  )}
                  <button type="button" className="b sm" onClick={() => void shareToFindingsBrief(latest)}>
                    Share summary to Findings
                  </button>
                </div>
              </div>

              <div className="note-bar" style={{ marginBottom: 14 }}>
                <strong>Selective context output:</strong> {latest.compact_summary}
              </div>

              <div tabIndex={0} aria-label="Analysis summary table" className="table-scroll-wrap">
                <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13.5 }}>
                  <thead>
                    <tr>
                      {latest.summary_table.cols.map((c, i) => (
                        <th key={i} style={{ textAlign: 'left', padding: '7px 10px', borderBottom: '1.5px solid var(--ink)' }}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {latest.summary_table.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci} className="tabular-nums" style={{ padding: '7px 10px', borderBottom: '1px solid var(--line)' }}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {latest.correlations && latest.correlations.length > 0 && (
                <div className="card-subtle" style={{ marginTop: 14 }}>
                  <strong style={{ fontSize: 13.5 }}>Pearson Correlations (r)</strong>
                  <div className="row" style={{ marginTop: 8 }}>
                    {latest.correlations.map((c, idx) => (
                      <span key={idx} className="badge tabular-nums">
                        {c.x} ↔ {c.y}: r = {c.r} (n={c.n})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {latest.kind === 'tabular' && activeFileId && (
                <form onSubmit={runFormula} className="card-subtle" style={{ marginTop: 14 }}>
                  <strong style={{ fontSize: 13.5 }}>Excel / SPSS Formula Evaluator</strong>
                  <div className="subtle" style={{ margin: '2px 0 8px' }}>
                    Supports <code>mean(Col)</code>, <code>sd(Col)</code>, <code>sum(Col)</code>, <code>median(Col)</code>, <code>min(Col)</code>, <code>max(Col)</code>, <code>count(Col)</code> and math operators.
                  </div>
                  <div className="row">
                    <input
                      type="text"
                      value={formulaExpr}
                      onChange={(e) => setFormulaExpr(e.target.value)}
                      placeholder="e.g. mean(Score) / mean(Hours)"
                      aria-label="Dataset formula"
                    />
                    <button type="submit" className="g sm">Compute</button>
                  </div>
                  {formulaRes && (
                    <div className="okbox" style={{ marginTop: 8 }}>
                      <code>{formulaRes.expression}</code> = <strong>{formulaRes.result}</strong>
                    </div>
                  )}
                  {formulaErr && <div className="err">{formulaErr}</div>}
                </form>
              )}

              {latest.knowledge_links && latest.knowledge_links.length > 0 && (
                <div className="card-subtle" style={{ marginTop: 14 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ fontSize: 13.5 }}>Qualitative Theme Co-occurrences</strong>
                    <button
                      type="button"
                      className="g sm"
                      onClick={() => void pushQualitativeLinksToKnowledgeGraph(latest)}
                    >
                      <GitBranch className="size-3.5" aria-hidden="true" />
                      Send to Knowledge Graph →
                    </button>
                  </div>
                  <div className="row">
                    {latest.knowledge_links.map((lk, idx) => (
                      <span key={idx} className="badge ok">
                        {lk.source} ↔ {lk.target} ({lk.weight}x)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {latest.illustrative_lines && latest.illustrative_lines.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <strong style={{ fontSize: 13.5 }}>Illustrative lines</strong>
                  {latest.illustrative_lines.map((ln, idx) => (
                    <div key={idx} className="tag" style={{ marginTop: 4 }}>
                      “{ln}”
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <h2>Empirical data &amp; scans in Findings ({findingsFiles.length})</h2>
          {findingsFiles.length === 0 ? (
            <Empty
              icon={<BarChart3 className="size-5" aria-hidden="true" />}
              title="No empirical datasets or scans yet"
              description="Upload a CSV/XLSX dataset, interview transcript, or chart scan above, or collect survey responses in Surveys & Forms."
            />
          ) : (
            <div className="card" style={{ padding: '4px 18px' }}>
              {findingsFiles.map((f) => {
                const meta = (f.analysis || {}) as Record<string, unknown>;
                const ds = meta.data_summary as DataAnalysisResult | undefined;
                const isReadOnly = meta.readonly !== false;
                const origin = String(meta.origin || 'upload');
                const surveyId = typeof meta.survey_id === 'number' ? meta.survey_id : null;

                return (
                  <div key={f.id} className="orow">
                    <div className="w">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span>{f.filename}</span>
                        {origin === 'working_copy' ? (
                          <Badge variant="ok">Working copy</Badge>
                        ) : (
                          <Badge variant={origin === 'survey' ? 'soft' : 'default'}>
                            <Lock className="size-3" aria-hidden="true" />
                            {origin === 'survey' ? 'Read-only live survey' : 'Read-only original'}
                          </Badge>
                        )}
                      </div>
                      <div className="tag" style={{ marginTop: 3 }}>
                        {f.analysis?.stance_reason || `${f.line_count} indexed lines`}
                      </div>
                    </div>
                    <div className="row">
                      {surveyId !== null && isReadOnly && (
                        <button
                          type="button"
                          className="g sm"
                          disabled={busy}
                          onClick={() => void refreshSurveySnapshot(surveyId)}
                          title="Pull latest responses from the main survey into this read-only snapshot"
                        >
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                          Refresh from survey
                        </button>
                      )}
                      {isReadOnly && (
                        <button
                          type="button"
                          className="g sm"
                          disabled={busy}
                          onClick={() => void duplicateWorkingCopy(f.id, f.filename)}
                          title="Duplicate into an editable working copy without changing the original"
                        >
                          <Copy className="size-3.5" aria-hidden="true" />
                          Duplicate working copy
                        </button>
                      )}
                      {ds && (
                        <button
                          type="button"
                          className="g sm"
                          onClick={() => {
                            setLatest(ds);
                            setActiveFileId(f.id);
                          }}
                        >
                          Open in Lab
                        </button>
                      )}
                      <button
                        type="button"
                        className="g sm"
                        onClick={() => onOpenLine(f.id, null, f.analysis?.stance_reason || f.filename)}
                      >
                        Read lines
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
