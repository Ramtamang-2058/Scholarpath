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

  const findingsFiles = detail.files.filter(
    (f) => f.status === 'active' && f.section_hint.toLowerCase().includes('finding'),
  );

  async function handleUpload(file: File) {
    setBusy(true);
    try {
      const res = await api.analyzeDataFile(project.id, file);
      setLatest(res.analysis);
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
          <h1>Data &amp; Analysis</h1>
          <p className="hint">
            Analyze spreadsheets (<code>.csv</code>, <code>.tsv</code>, <code>.xlsx</code>), qualitative transcripts (<code>.txt</code>), or scanned charts/pages (<code>.png</code>, <code>.jpg</code>) locally — then share only compact tables &amp; summaries to Findings.
          </p>
        </div>
        <div className="row">
          <label className="b" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
            {busy ? 'Analyzing…' : 'Upload data or scan image'}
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
          <button type="button" className="g" onClick={() => onNavigate('write', 'findings')}>
            Open Findings
          </button>
        </div>
      </div>

      {latest && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div>
              <strong>{latest.filename}</strong>
              <span className="badge ok" style={{ marginLeft: 8 }}>{latest.kind.replace('_', ' ')}</span>
            </div>
            <div className="row">
              <button type="button" className="g sm" onClick={() => void saveAsTable(latest)}>
                + Save table to Findings
              </button>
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
                    <button type="button" className="g sm" onClick={() => setLatest(ds)}>
                      View analysis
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
