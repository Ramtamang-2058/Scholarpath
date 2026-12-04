import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { ProjectDetail, SourceFile } from '../lib/types';

export default function ResearchView({
  detail,
  onReload,
  onOpenLine,
  toast,
}: {
  detail: ProjectDetail;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [kw, setKw] = useState<{
    sets: Array<{ name: string; purpose: string; query: string }>;
    databases: Array<{ name: string; url: string }>;
    recommended_filters: Record<string, string>;
  } | null>(null);
  const [rawTitles, setRawTitles] = useState('');
  const [screeningBusy, setScreeningBusy] = useState(false);

  const activeFiles = detail.files.filter((f) => f.status === 'active');
  const [selectedFileId, setSelectedFileId] = useState<number | null>(activeFiles[0]?.id ?? null);

  useEffect(() => {
    api.keywords(project.id).then(setKw).catch(() => {});
  }, [project.id, project.topic, project.title]);

  useEffect(() => {
    if (!selectedFileId && activeFiles.length > 0) {
      setSelectedFileId(activeFiles[0].id);
    }
  }, [activeFiles, selectedFileId]);

  const selectedFile: SourceFile | undefined = activeFiles.find((f) => f.id === selectedFileId);

  async function runScreening() {
    const titles = rawTitles
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!titles.length) {
      toast('Paste one or more paper titles first');
      return;
    }
    setScreeningBusy(true);
    try {
      await api.screenTitles(project.id, titles);
      setRawTitles('');
      await onReload();
      toast(`Screened ${titles.length} title(s)`);
    } finally {
      setScreeningBusy(false);
    }
  }

  async function setDecision(itemId: number, decision: 'keep' | 'skip') {
    await api.decideScreening(project.id, itemId, decision);
    await onReload();
  }

  async function setAgree(fileId: number, agree: 'agree' | 'disagree') {
    await api.updateFile(project.id, fileId, { agree });
    await onReload();
    toast('Saved your stance');
  }

  async function saveNotes(fileId: number, notes: string) {
    await api.updateFile(project.id, fileId, { notes });
    await onReload();
    toast('Notes saved');
  }

  const stanceCounts = activeFiles.reduce(
    (acc, f) => {
      const s = (f.analysis?.stance || '').toLowerCase();
      if (s.includes('yes')) acc.yes++;
      else if (s.includes('mix')) acc.mixed++;
      else if (s.includes('disagree')) acc.no++;
      else acc.ctx++;
      return acc;
    },
    { yes: 0, mixed: 0, no: 0, ctx: 0 },
  );

  return (
    <div>
      <h1>Find &amp; screen papers</h1>
      <p className="hint">
        Build boolean queries for literature databases, screen candidate titles, and evaluate each uploaded paper against your research question.
      </p>

      <h2>1. Boolean keyword sets</h2>
      {kw && (
        <>
          <div className="plans" style={{ marginBottom: 14 }}>
            {kw.sets.map((s, idx) => (
              <div key={idx}>
                <div style={{ fontWeight: 600 }}>{s.name}</div>
                <div className="tag" style={{ margin: '4px 0 8px' }}>{s.purpose}</div>
                <div className="ans" style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-word' }}>
                  {s.query}
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="g sm"
                    onClick={() => {
                      navigator.clipboard.writeText(s.query);
                      toast('Query copied');
                    }}
                  >
                    Copy search
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginBottom: 24 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <b>Where to search</b>
              <div className="row">
                {kw.databases.map((db) => (
                  <a key={db.name} href={db.url} target="_blank" rel="noreferrer" className="g sm" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                    Open {db.name} ↗
                  </a>
                ))}
              </div>
            </div>
            <div className="tag">
              <b>Recommended filters:</b> Years: {kw.recommended_filters.years} · Scope: {kw.recommended_filters.peer_reviewed} · Exclude: {kw.recommended_filters.exclusions}
            </div>
          </div>
        </>
      )}

      <h2>2. Screen candidate titles</h2>
      <p className="tag" style={{ marginBottom: 10 }}>
        Paste titles from Google Scholar, OpenAlex, or Scopus (one per line). Paperwise classifies Yes / Maybe / No against your topic; you decide Keep or Skip.
      </p>
      <div className="card" style={{ marginBottom: 24 }}>
        <textarea
          className="plain"
          value={rawTitles}
          onChange={(e) => setRawTitles(e.target.value)}
          placeholder={'Paste paper titles, one per line…\ne.g. Home learning motivation among rural secondary students during school closures'}
        />
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="b sm" onClick={runScreening} disabled={screeningBusy}>
            {screeningBusy ? 'Screening…' : 'Screen titles'}
          </button>
        </div>

        {detail.screening_items.length > 0 && (
          <div style={{ marginTop: 16 }}>
            {detail.screening_items.map((it) => (
              <div key={it.id} className="orow">
                <div className="w">
                  <div>
                    <span className={`badge ${it.verdict === 'yes' ? 'ok' : it.verdict === 'maybe' ? 'warn' : 'err'}`} style={{ marginRight: 8 }}>
                      {it.verdict.toUpperCase()}
                    </span>
                    <b>{it.title}</b>
                    {it.decision !== 'pending' && (
                      <span className="badge" style={{ marginLeft: 8 }}>{it.decision}</span>
                    )}
                  </div>
                  <div className="tag" style={{ marginTop: 3 }}>{it.reason}</div>
                </div>
                <div className="row">
                  <button type="button" className={it.decision === 'keep' ? 'b sm' : 'g sm'} onClick={() => setDecision(it.id, 'keep')}>
                    Keep
                  </button>
                  <button type="button" className={it.decision === 'skip' ? 'b sm' : 'g sm'} onClick={() => setDecision(it.id, 'skip')}>
                    Skip
                  </button>
                  <button
                    type="button"
                    className="g sm"
                    onClick={async () => {
                      await api.deleteScreening(project.id, it.id);
                      await onReload();
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <h2>3. Uploaded paper analysis &amp; consensus</h2>
      {activeFiles.length === 0 ? (
        <div className="note-bar">Upload PDF, DOCX, or TXT papers in <b>Files</b> to inspect per-paper stance, key lines, and cross-paper consensus.</div>
      ) : (
        <div className="vl">
          <div>
            <div className="card" style={{ marginBottom: 14 }}>
              <b>Consensus across {activeFiles.length} file(s)</b>
              <div className="tag" style={{ marginTop: 6 }}>
                Supports: {stanceCounts.yes} · Mixed: {stanceCounts.mixed} · Contextual: {stanceCounts.ctx} · Disagrees: {stanceCounts.no}
              </div>
            </div>
            {activeFiles.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`v${selectedFile?.id === f.id ? ' on' : ''}`}
                onClick={() => setSelectedFileId(f.id)}
              >
                <b>{f.filename}</b>
                <div className="tag">
                  {f.analysis?.stance || 'Indexed'} · {f.line_count} lines
                </div>
              </button>
            ))}
          </div>

          <div>
            {selectedFile && (
              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{selectedFile.filename}</h2>
                    <div className="tag">{selectedFile.section_hint} · {selectedFile.line_count} extracted lines</div>
                  </div>
                  <span className="badge ok">{selectedFile.analysis?.stance || 'Indexed'}</span>
                </div>

                <div className="note-bar" style={{ marginBottom: 14 }}>
                  <b>Does it support your research question?</b>
                  <div style={{ marginTop: 4 }}>{selectedFile.analysis?.stance_reason || 'Review key extracted lines below.'}</div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className={selectedFile.analysis?.agree === 'agree' ? 'b sm' : 'g sm'}
                      onClick={() => setAgree(selectedFile.id, 'agree')}
                    >
                      I agree
                    </button>
                    <button
                      type="button"
                      className={selectedFile.analysis?.agree === 'disagree' ? 'b sm' : 'g sm'}
                      onClick={() => setAgree(selectedFile.id, 'disagree')}
                    >
                      I disagree
                    </button>
                  </div>
                </div>

                <b>Key extracted lines</b>
                {(selectedFile.analysis?.key_points || []).length === 0 ? (
                  <p className="tag">No readable lines in this file.</p>
                ) : (
                  <div style={{ marginTop: 8 }}>
                    {(selectedFile.analysis?.key_points || []).map((kp, i) => (
                      <div key={i} className="orow">
                        <div className="w">{kp.text}</div>
                        <button
                          type="button"
                          className="g sm"
                          onClick={() => onOpenLine(selectedFile.id, kp.line, kp.text)}
                        >
                          Show line {kp.line}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="field" style={{ marginTop: 16, marginBottom: 0 }}>
                  <label htmlFor="paper-notes">In your own words (synthesis note)</label>
                  <textarea
                    id="paper-notes"
                    className="plain"
                    defaultValue={selectedFile.analysis?.notes || ''}
                    key={selectedFile.id}
                    onBlur={(e) => saveNotes(selectedFile.id, e.target.value)}
                    placeholder="Summarize how this paper connects to your argument…"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
