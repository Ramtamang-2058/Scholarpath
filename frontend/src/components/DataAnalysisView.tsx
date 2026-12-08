import { useState } from 'react';
import { api } from '../api/client';
import type { DataAnalysisResult, ProjectDetail } from '../lib/types';

export default function DataAnalysisView({
  detail,
  onReload,
  onOpenLine,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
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

  return (
    <div>
      <div className="top">
        <div>
          <h1>Data &amp; Analysis Lab</h1>
          <p className="hint">
            Clean datasets, run SPSS/Excel formulas and correlations, generate PNG chart figures, or build a qualitative knowledge map—then close this room and open Methodology or Findings.
          </p>
        </div>
        <div className="row">
          <label className="b" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
            {busy ? 'Analyzing…' : 'Upload dataset / transcript / scan'}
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
          <button type="button" className="g" onClick={() => onNavigate('home')}>
            Close room → Study Home
          </button>
        </div>
      </div>

      {latest && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div className="row">
              <strong>{latest.filename}</strong>
              <span className="badge ok">{latest.kind.replace('_', ' ')}</span>
              {typeof latest.empty_rows_removed === 'number' && (
                <span className="badge">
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

          <div style={{ overflowX: 'auto' }}>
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
                      <td key={ci} style={{ padding: '7px 10px', borderBottom: '1px solid var(--line)' }}>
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
                  <span key={idx} className="badge">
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
        <div className="card">
          <p className="tag" style={{ margin: 0 }}>
            No datasets, transcripts, or scanned figures uploaded yet. Upload a CSV/XLSX dataset, transcript, or image scan above.
          </p>
        </div>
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
  );
}
