import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import type { ConceptMapData, ConceptNode, DataAnalysisResult, KnowledgeGraphAnalysis, ProjectDetail } from '../lib/types';
import KnowledgeSunburst from './KnowledgeSunburst';
import ObsidianGraphCanvas from './ObsidianGraphCanvas';
import SurveysView from './SurveysView';
import { Empty } from './ui/empty';

export type DataLabTab = 'datasets' | 'graph' | 'surveys';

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

  // Obsidian Knowledge Graph state inside Data Lab
  const [mapData, setMapData] = useState<ConceptMapData>(() => project.concept_map_json || { nodes: [], edges: [] });
  const [prevMapJson, setPrevMapJson] = useState(project.concept_map_json);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    project.concept_map_json?.nodes?.[0]?.id ?? null,
  );
  const [graphAnalysis, setGraphAnalysis] = useState<KnowledgeGraphAnalysis | null>(null);
  const [graphVisual, setGraphVisual] = useState<'constellation' | 'sunburst'>('constellation');

  if (project.concept_map_json !== prevMapJson) {
    setPrevMapJson(project.concept_map_json);
    setMapData(project.concept_map_json || { nodes: [], edges: [] });
  }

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
      toast(`Analyzed ${file.name} locally (0 LLM tokens used for stats)`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Data analysis failed');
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

  async function saveGraph(next: ConceptMapData) {
    setMapData(next);
    await api.updateProject(project.id, { concept_map_json: next });
  }

  async function syncSourcesAndThemes() {
    const existingLabels = new Set(mapData.nodes.map((n) => n.label.toLowerCase()));
    const nextNodes: ConceptNode[] = [...mapData.nodes];
    const nextEdges = [...mapData.edges];
    const anchorId =
      nextNodes.find((n) => n.role === 'question')?.id || nextNodes[0]?.id || 'n_root';

    if (nextNodes.length === 0) {
      nextNodes.push({
        id: 'n_root',
        label: project.title.slice(0, 48) || 'Research Focus',
        role: 'question',
        summary: project.topic || '',
        x: 350,
        y: 220,
      });
    }

    let added = 0;
    for (const th of project.themes_json || []) {
      if (existingLabels.has(th.title.toLowerCase())) continue;
      const nid = `n_th_${th.key}`;
      nextNodes.push({
        id: nid,
        label: th.title,
        role: 'concept',
        summary: 'Qualitative theme from study plan',
        x: 110 + (nextNodes.length % 4) * 190,
        y: 80 + Math.floor(nextNodes.length / 4) * 140,
      });
      nextEdges.push({
        id: `e_th_${th.key}`,
        source: nid,
        target: anchorId,
        label: 'theme',
        polarity: 'yes',
      });
      existingLabels.add(th.title.toLowerCase());
      added++;
    }

    for (const f of detail.files.filter((x) => x.status === 'active').slice(0, 8)) {
      const shortName = f.filename.slice(0, 28);
      if (existingLabels.has(shortName.toLowerCase())) continue;
      const nid = `n_src_${f.id}`;
      nextNodes.push({
        id: nid,
        label: shortName,
        role: 'evidence',
        summary: f.analysis?.stance_reason || `${f.line_count} indexed lines`,
        file_id: f.id,
        filename: f.filename,
        line: 1,
        x: 90 + (nextNodes.length % 4) * 190,
        y: 90 + Math.floor(nextNodes.length / 4) * 140,
      });
      nextEdges.push({
        id: `e_src_${f.id}`,
        source: nid,
        target: anchorId,
        label: f.analysis?.agree === 'disagree' ? 'No · tension' : 'Yes · evidence',
        polarity: f.analysis?.agree === 'disagree' ? 'no' : 'yes',
      });
      existingLabels.add(shortName.toLowerCase());
      added++;
    }

    await saveGraph({ nodes: nextNodes, edges: nextEdges });
    toast(added > 0 ? `Synced ${added} theme/source nodes into Knowledge Graph` : 'Graph already synced with active themes & sources');
  }

  async function runGraphAnalysis() {
    setBusy(true);
    try {
      const res = await api.analyzeKnowledgeGraph(project.id);
      setGraphAnalysis(res);
      toast('Athena analyzed Qualitative Knowledge Graph');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Graph analysis failed');
    } finally {
      setBusy(false);
    }
  }

  async function sendGraphBriefToDiscussion(briefText: string) {
    await api.updateSectionState(project.id, 'discussion', {
      brief_text: briefText,
      brief_finalized: true,
    });
    await onReload();
    toast('Sent Knowledge Graph synthesis to Discussion brief');
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>Data &amp; Analysis Lab</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Collect survey data (or export Google Apps Script), run local SPSS/Excel stats, and explore your Obsidian-style Qualitative Knowledge Graph.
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
              aria-selected={activeTab === 'graph'}
              className={`seg-btn${activeTab === 'graph' ? ' on' : ''}`}
              onClick={() => changeTab('graph')}
            >
              Knowledge Graph ({mapData.nodes.length})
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
          <button type="button" className="g sm" onClick={() => onNavigate('home')}>
            Study Home
          </button>
        </div>
      </div>

      {activeTab === 'surveys' && (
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
      )}

      {activeTab === 'graph' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="seg" role="tablist" aria-label="Knowledge graph visualization">
                <button
                  type="button"
                  role="tab"
                  aria-selected={graphVisual === 'constellation'}
                  className={`seg-btn${graphVisual === 'constellation' ? ' on' : ''}`}
                  onClick={() => setGraphVisual('constellation')}
                >
                  Obsidian Graph
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={graphVisual === 'sunburst'}
                  className={`seg-btn${graphVisual === 'sunburst' ? ' on' : ''}`}
                  onClick={() => setGraphVisual('sunburst')}
                >
                  Domain Sunburst
                </button>
              </div>
              <span className="tag">
                Synced with Mindmap, uploaded transcripts &amp; qualitative themes
              </span>
            </div>
            <button type="button" className="g sm" onClick={() => onNavigate('playground')}>
              Open in Mindmap Editor →
            </button>
          </div>
          {graphVisual === 'sunburst' ? (
            <KnowledgeSunburst
              title={project.title}
              mapData={mapData}
              files={detail.files}
              themes={project.themes_json || []}
              onSelectNode={setSelectedNodeId}
              onOpenLine={onOpenLine}
            />
          ) : (
            <ObsidianGraphCanvas
              mapData={mapData}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              onMoveNode={(id, x, y) => {
                void saveGraph({
                  ...mapData,
                  nodes: mapData.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
                });
              }}
              onAutoLayout={(nodes) => void saveGraph({ ...mapData, nodes })}
              onSyncSourcesAndThemes={() => void syncSourcesAndThemes()}
              onAnalyzeGraph={() => void runGraphAnalysis()}
              onSendBriefToDiscussion={(txt) => void sendGraphBriefToDiscussion(txt)}
              analysis={graphAnalysis}
              busy={busy}
            />
          )}
        </div>
      )}

      {activeTab === 'datasets' && (
        <div>
          <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 14 }}>
            <label className="b sm" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
              {busy ? 'Analyzing…' : '+ Upload dataset / transcript / scan'}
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
                  <strong style={{ fontSize: 13.5 }}>Qualitative Knowledge Map (Co-occurring Themes)</strong>
                  <div className="row" style={{ marginTop: 8 }}>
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
              description="Upload a CSV/XLSX dataset, interview transcript, or chart scan above, or collect survey data in Surveys & Forms."
            />
          ) : (
            <div className="card" style={{ padding: '4px 18px' }}>
              {findingsFiles.map((f) => {
                const ds = (f.analysis as Record<string, unknown>)?.data_summary as DataAnalysisResult | undefined;
                return (
                  <div key={f.id} className="orow">
                    <div className="w">
                      <div style={{ fontWeight: 600 }}>
                        {f.filename}
                        <span className="badge" style={{ marginLeft: 8 }}>{f.analysis?.stance || 'Findings'}</span>
                      </div>
                      <div className="tag" style={{ marginTop: 3 }}>
                        {f.analysis?.stance_reason || `${f.line_count} indexed lines`}
                      </div>
                    </div>
                    <div className="row">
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
