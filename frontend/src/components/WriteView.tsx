import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import {
  computeCiteOrder,
  computeFigureNumbers,
  computeOutline,
  formatCiteLabel,
  renderMathML,
  type SectionDef,
  wordCount,
} from '../lib/docEngine';
import type { AIGuidanceResponse, ProjectDetail, SectionState } from '../lib/types';

export default function WriteView({
  detail,
  sections,
  activeSection,
  activeSub,
  setActiveSub,
  textMap,
  onChangeText,
  saveStatus,
  onSaveVersion,
  onReload,
  onOpenLine,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  activeSection: SectionDef;
  activeSub: string;
  setActiveSub: (sub: string) => void;
  textMap: Record<string, string>;
  onChangeText: (key: string, title: string, next: string) => void;
  saveStatus: string;
  onSaveVersion: () => Promise<void>;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  toast: (msg: string) => void;
}) {
  const { project, figures, references } = detail;
  const [hideAi, setHideAi] = useState(false);
  const [preview, setPreview] = useState(false);
  const [readAll, setReadAll] = useState(false);
  const [aiTab, setAiTab] = useState<'discuss' | 'points' | 'draft'>('discuss');
  const [discussInput, setDiscussInput] = useState('');
  const [askInput, setAskInput] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [aiData, setAiData] = useState<AIGuidanceResponse | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [expandedPts, setExpandedPts] = useState<Record<string, boolean>>({});
  const [newTheme, setNewTheme] = useState('');
  const [showAddTheme, setShowAddTheme] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const latestTextRef = useRef('');

  const hasThemes = Boolean(activeSection.themes && activeSection.themes.length > 0);
  const currentSub = hasThemes
    ? activeSection.themes!.find((t) => t.key === activeSub) || activeSection.themes![0]
    : null;
  const activeKey = currentSub ? `${activeSection.key}.${currentSub.key}` : activeSection.key;
  const activeTitle = currentSub ? currentSub.title : activeSection.title;
  const currentText = textMap[activeKey] || '';
  useEffect(() => {
    latestTextRef.current = currentText;
  }, [currentText]);

  const state: SectionState = detail.section_states[activeKey] || {
    discuss_json: [],
    brief_text: '',
    brief_finalized: false,
    done_points_json: {},
  };

  const loadGuidance = useCallback(
    async (mode: 'points' | 'draft') => {
      setAiBusy(true);
      try {
        const res = await api.aiGuidance(project.id, {
          section_key: activeKey,
          text: currentText,
          mode,
          brief_text: state.brief_text,
        });
        setAiData(res);
      } catch {
        // Ignore transient errors
      } finally {
        setAiBusy(false);
      }
    },
    [project.id, activeKey, currentText, state.brief_text],
  );

  useEffect(() => {
    if (aiTab === 'discuss') return;
    let active = true;
    api
      .aiGuidance(project.id, {
        section_key: activeKey,
        text: latestTextRef.current,
        mode: aiTab,
        brief_text: state.brief_text,
      })
      .then((res) => {
        if (active) setAiData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [aiTab, activeKey, state.brief_finalized, state.brief_text, project.id]);

  async function sendDiscuss(e: React.FormEvent) {
    e.preventDefault();
    if (!discussInput.trim()) return;
    setAiBusy(true);
    try {
      await api.postDiscuss(project.id, activeKey, discussInput.trim());
      setDiscussInput('');
      await onReload();
    } finally {
      setAiBusy(false);
    }
  }

  async function finalizeBrief() {
    const bullets = state.discuss_json
      .filter((m) => m.role === 'user')
      .map((m) => `• ${m.text}`)
      .join('\n');
    await api.updateSectionState(project.id, activeKey, {
      brief_text: bullets,
      brief_finalized: true,
    });
    await onReload();
    toast('Brief finalized');
  }

  async function reopenBrief() {
    await api.updateSectionState(project.id, activeKey, { brief_finalized: false });
    await onReload();
  }

  async function togglePointDone(ptId: string) {
    const nextDone = { ...state.done_points_json, [ptId]: !state.done_points_json[ptId] };
    await api.updateSectionState(project.id, activeKey, { done_points_json: nextDone });
    await onReload();
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!askInput.trim()) return;
    setAiBusy(true);
    try {
      const res = await api.aiGuidance(project.id, {
        section_key: activeKey,
        text: currentText,
        mode: 'ask',
        question: askInput.trim(),
      });
      setAskAnswer(res.answer || 'No response.');
    } finally {
      setAiBusy(false);
    }
  }

  async function addTheme(e: React.FormEvent) {
    e.preventDefault();
    const title = newTheme.trim();
    if (!title) return;
    const slug = `t${Date.now().toString(36).slice(-4)}`;
    const nextThemes = [...(project.themes_json || []), { key: slug, title }];
    await api.updateProject(project.id, { themes_json: nextThemes });
    setNewTheme('');
    setShowAddTheme(false);
    setActiveSub(slug);
    await onReload();
    toast(`Added theme "${title}"`);
  }

  function insertAtCursor(snippet: string) {
    const ta = editorRef.current;
    if (!ta) {
      onChangeText(activeKey, activeTitle, currentText + snippet);
      return;
    }
    const start = ta.selectionStart ?? currentText.length;
    const end = ta.selectionEnd ?? start;
    const next = currentText.slice(0, start) + snippet + currentText.slice(end);
    onChangeText(activeKey, activeTitle, next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  }

  const tpl = project.template_json;
  const figNums = computeFigureNumbers(sections, figures, tpl.num || 'doc');
  const outline = computeOutline(sections, textMap, tpl);
  const citeOrder = computeCiteOrder(sections, textMap);
  const activeFileIds = new Set(detail.files.filter((f) => f.status === 'active').map((f) => f.id));

  function renderInline(line: string, lineIdx: number) {
    const parts: React.ReactNode[] = [];
    const re = /(\{\{\w+\}\}|\(\([\w,-]+\)\))/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) parts.push(line.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('{{')) {
        const id = tok.slice(2, -2);
        parts.push(
          figNums[id] ? (
            <b key={`${lineIdx}-${m.index}`}>{figNums[id]}</b>
          ) : (
            <span key={`${lineIdx}-${m.index}`} className="tag">[missing]</span>
          ),
        );
      } else {
        const ids = tok.slice(2, -2).split(',').map((s) => s.trim());
        parts.push(
          <b key={`${lineIdx}-${m.index}`}>{formatCiteLabel(ids, references, citeOrder, tpl.cite || 'ay')}</b>,
        );
      }
      last = m.index + tok.length;
    }
    if (last < line.length) parts.push(line.slice(last));
    return parts;
  }

  function renderPreviewBlock(key: string, txt: string) {
    if (!txt.trim()) return <span className="tag">Nothing written yet.</span>;
    return txt.split('\n').map((ln, ix) => {
      const h = /^(#{1,2})\s+(.+)$/.exec(ln);
      const b = /^\[\[(\w+)\]\]$/.exec(ln.trim());
      if (h) {
        const num = outline.headingMap[`${key}:${ix}`] || '';
        return (
          <div key={ix} style={{ fontWeight: 600, fontSize: '1.12em', margin: '0.9em 0 0.25em' }}>
            {num} {h[2]}
          </div>
        );
      }
      if (b) {
        const id = b[1];
        const obj = figures.find((f) => (f.ref_key || `o${f.id}`) === id);
        const lab = figNums[id];
        if (!obj || !lab) return <div key={ix} className="tag">[missing]</div>;
        const numOnly = lab.split(' ')[1];
        if (obj.kind === 'equation') {
          return (
            <div key={ix} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0.7em 0' }}>
              <span style={{ width: '2.5em' }} />
              <span style={{ flex: 1, textAlign: 'center' }} dangerouslySetInnerHTML={{ __html: renderMathML(obj.caption, true) }} />
              <span style={{ width: '2.5em', textAlign: 'right' }}>({numOnly})</span>
            </div>
          );
        }
        if (obj.kind === 'table') {
          const cols = obj.data_json?.cols || ['Group', 'n', 'Mean'];
          const rows = obj.data_json?.rows || [['Sample A', '12', '3.4'], ['Sample B', '12', '2.9']];
          const tb = tpl.tb || 'academic';
          return (
            <div key={ix} style={{ margin: '1em 0' }}>
              <div style={{ fontSize: '0.85em', margin: '0.4em 0', textAlign: 'center' }}>
                <b>{lab}.</b> {obj.caption}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: '0.85em', margin: '0 auto' }}>
                  <thead>
                    <tr>
                      {cols.map((c, ci) => (
                        <th
                          key={ci}
                          style={{
                            padding: '4px 12px',
                            border: tb === 'grid' ? '1px solid var(--ink)' : undefined,
                            borderTop: tb === 'academic' ? '1.5px solid var(--ink)' : undefined,
                            borderBottom: tb === 'grid' ? '1px solid var(--ink)' : '1px solid var(--ink)',
                          }}
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, ri) => (
                      <tr key={ri}>
                        {cols.map((_, ci) => (
                          <td
                            key={ci}
                            style={{
                              padding: '4px 12px',
                              border: tb === 'grid' ? '1px solid var(--ink)' : undefined,
                              borderBottom:
                                tb === 'academic' && ri === rows.length - 1 ? '1.5px solid var(--ink)' : undefined,
                            }}
                          >
                            {r[ci] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }
        return (
          <div key={ix} style={{ margin: '1em 0' }}>
            <div style={{ border: '1.5px dashed var(--mute)', borderRadius: 6, padding: '24px 12px', color: 'var(--mute)', fontSize: '0.8em', textAlign: 'center' }}>
              Figure placeholder
            </div>
            <div style={{ fontSize: '0.85em', margin: '0.4em 0', textAlign: 'center' }}>
              <b>{lab}.</b> {obj.caption}
            </div>
          </div>
        );
      }
      return ln.trim() ? (
        <div key={ix} style={{ marginBottom: 'var(--wps)' }}>{renderInline(ln, ix)}</div>
      ) : null;
    });
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>{activeSection.title}</h1>
          <p className="hint">{activeSection.hint}</p>
        </div>
        <div className="row">
          <button type="button" className="g" onClick={() => setHideAi(!hideAi)}>
            {hideAi ? 'Show AI' : 'Hide AI'}
          </button>
          <button type="button" className="g" onClick={() => setPreview(!preview)}>
            {preview ? 'Back to writing' : 'Preview'}
          </button>
          <button type="button" className="g" onClick={onSaveVersion}>
            Save version
          </button>
        </div>
      </div>

      {hasThemes && (
        <div className="row" style={{ marginBottom: 16 }}>
          {activeSection.themes!.map((th) => {
            const k = `${activeSection.key}.${th.key}`;
            const on = !readAll && currentSub?.key === th.key;
            return (
              <button
                key={th.key}
                type="button"
                className={on ? 'b sm' : 'g sm'}
                aria-pressed={on}
                onClick={() => {
                  setActiveSub(th.key);
                  setReadAll(false);
                }}
              >
                {th.title} · {wordCount(textMap[k] || '')}
              </button>
            );
          })}
          <button type="button" className="g sm" onClick={() => setReadAll(!readAll)}>
            {readAll ? 'Back to writing' : 'Read all'}
          </button>
          <button type="button" className="g sm" onClick={() => setShowAddTheme(!showAddTheme)}>
            + Add theme
          </button>
        </div>
      )}

      {showAddTheme && (
        <form className="row" onSubmit={addTheme} style={{ marginBottom: 16 }}>
          <input
            type="text"
            value={newTheme}
            onChange={(e) => setNewTheme(e.target.value)}
            placeholder="New literature theme name"
            style={{ maxWidth: 320 }}
          />
          <button type="submit" className="b sm">Add theme</button>
          <button type="button" className="g sm" onClick={() => setShowAddTheme(false)}>Cancel</button>
        </form>
      )}

      {hasThemes && readAll ? (
        <div>
          {activeSection.themes!.map((th) => {
            const k = `${activeSection.key}.${th.key}`;
            const txt = textMap[k] || '';
            return (
              <details key={th.key} open style={{ marginBottom: 12 }}>
                <summary style={{ fontWeight: 600, padding: '8px 0', minHeight: 44, cursor: 'pointer' }}>
                  {th.title} · {wordCount(txt)} words
                </summary>
                <div className="diff" style={{ whiteSpace: 'normal', fontFamily: 'var(--wf)', fontSize: 'var(--wsz)', lineHeight: 'var(--wlh)' }}>
                  {renderPreviewBlock(k, txt)}
                </div>
                <button
                  type="button"
                  className="g sm"
                  onClick={() => {
                    setActiveSub(th.key);
                    setReadAll(false);
                  }}
                >
                  Edit this theme
                </button>
              </details>
            );
          })}
        </div>
      ) : preview ? (
        <div>
          <div className="diff" style={{ whiteSpace: 'normal', minHeight: 260, fontFamily: 'var(--wf)', fontSize: 'var(--wsz)', lineHeight: 'var(--wlh)' }}>
            {renderPreviewBlock(activeKey, currentText)}
          </div>
          <p className="tag">
            Preview shows numbered headings, MathML equations, styled tables, figures, and citations as they will export.
          </p>
        </div>
      ) : (
        <div className={`split${hideAi ? ' one' : ''}`}>
          {!hideAi && (
            <aside className="ai">
              <div className="tabs">
                {(['discuss', 'points', 'draft'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={aiTab === m ? 'b sm' : 'g sm'}
                    aria-pressed={aiTab === m}
                    onClick={() => {
                      setAiTab(m);
                      if (m !== 'discuss') loadGuidance(m);
                    }}
                  >
                    {m === 'discuss' ? 'Discuss' : m === 'points' ? 'AI points' : 'AI draft'}
                  </button>
                ))}
              </div>

              {aiTab === 'discuss' && (
                <div>
                  <div className="tag" style={{ margin: '2px 0 8px' }}>
                    Talk it through before you write. Say what you know, what you are unsure about, and what you want to argue.
                  </div>
                  {(state.discuss_json.length > 0
                    ? state.discuss_json
                    : [{ role: 'ai' as const, text: `What is the central point you want to establish in ${activeTitle}?` }]
                  ).map((m, idx) => (
                    <div
                      key={idx}
                      style={{
                        margin: '8px 0',
                        padding: '10px 12px',
                        borderRadius: 8,
                        fontSize: 14,
                        background: m.role === 'ai' ? 'var(--bg)' : 'transparent',
                        border: m.role === 'user' ? '1px solid var(--line)' : undefined,
                      }}
                    >
                      <div className="tag" style={{ marginBottom: 2 }}>{m.role === 'ai' ? 'AI' : 'You'}</div>
                      {m.text}
                    </div>
                  ))}

                  {state.brief_finalized ? (
                    <div className="okbox" style={{ marginTop: 10 }}>
                      <b>Your brief</b>
                      <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{state.brief_text}</div>
                      <div className="row" style={{ marginTop: 10 }}>
                        <button type="button" className="g sm" onClick={reopenBrief}>Edit brief</button>
                        <button type="button" className="b sm" onClick={() => setAiTab('points')}>See AI points</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <form className="row" onSubmit={sendDiscuss} style={{ marginTop: 8 }}>
                        <input
                          type="text"
                          value={discussInput}
                          onChange={(e) => setDiscussInput(e.target.value)}
                          placeholder="Tell the AI your thinking"
                          aria-label="Discuss input"
                        />
                        <button type="submit" className="g sm" disabled={aiBusy}>Send</button>
                      </form>
                      {state.discuss_json.some((m) => m.role === 'user') && (
                        <div style={{ marginTop: 10 }}>
                          <button type="button" className="b sm" onClick={finalizeBrief}>
                            Finalize brief
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {aiTab === 'points' && (
                <div>
                  <div className="tag" style={{ margin: '2px 0 6px' }}>
                    {state.brief_finalized
                      ? 'Based on your brief. Tap a source to see the exact line.'
                      : 'Ideas to write from. Tip: talk it through in Discuss first.'}
                  </div>
                  {aiBusy && !aiData && <div className="tag">Indexing source lines…</div>}
                  {aiData?.points.map((pt) => {
                    const done = Boolean(state.done_points_json[pt.id]);
                    const isLong = pt.text.length > 150;
                    const exp = Boolean(expandedPts[pt.id]);
                    const trashed = pt.file_id !== null && !activeFileIds.has(pt.file_id);
                    return (
                      <div key={pt.id} className={`pt${done ? ' done' : ''}`}>
                        <div className="t">
                          <span className={`d${done ? ' f' : ''}`} style={{ marginTop: 5 }} />
                          <span className={isLong && !exp ? 'clamp' : ''}>{pt.text}</span>
                        </div>
                        {isLong && (
                          <button
                            type="button"
                            className="chk"
                            onClick={() => setExpandedPts({ ...expandedPts, [pt.id]: !exp })}
                          >
                            {exp ? 'Show less' : 'Show more'}
                          </button>
                        )}
                        {pt.file_id !== null ? (
                          trashed ? (
                            <div className="src x">Source removed: {pt.filename}</div>
                          ) : (
                            <button
                              type="button"
                              className="src"
                              onClick={() => onOpenLine(pt.file_id!, pt.line, pt.text)}
                            >
                              {pt.filename} · line {pt.line}
                            </button>
                          )
                        ) : (
                          <div className="src x">No uploaded source matched</div>
                        )}
                        <br />
                        <button type="button" className="chk" onClick={() => togglePointDone(pt.id)}>
                          {done ? 'Mark as not written' : 'I wrote it'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {aiTab === 'draft' && (
                <div>
                  <div className="tag" style={{ margin: '2px 0 10px' }}>
                    Reference only. Read it, then write in your own words.
                  </div>
                  <div className="dtx">
                    {aiBusy && !aiData && <span className="tag">Preparing reference…</span>}
                    {aiData?.draft_sentences.map((s, idx) => {
                      const trashed = s.file_id !== null && !activeFileIds.has(s.file_id);
                      return (
                        <span key={idx}>
                          {s.text}{' '}
                          {s.file_id !== null ? (
                            trashed ? (
                              <span className="tag">[source removed] </span>
                            ) : (
                              <button
                                type="button"
                                className="sr"
                                aria-label="Show source"
                                onClick={() => onOpenLine(s.file_id!, s.line, s.text)}
                              >
                                {idx + 1}
                              </button>
                            )
                          ) : (
                            <span className="tag">[no source] </span>
                          )}{' '}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {aiTab !== 'discuss' && (
                <div className="pt" style={{ marginTop: 10 }}>
                  <form className="row" onSubmit={handleAsk}>
                    <input
                      type="text"
                      value={askInput}
                      onChange={(e) => setAskInput(e.target.value)}
                      placeholder="Confused? Ask here"
                      aria-label="Ask a question"
                    />
                    <button type="submit" className="g sm" disabled={aiBusy}>Ask</button>
                  </form>
                  {askAnswer && <div className="ans">{askAnswer}</div>}
                </div>
              )}
            </aside>
          )}

          <div>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              Your writing{currentSub ? ` · ${currentSub.title}` : ''}
            </div>
            <textarea
              ref={editorRef}
              className="editor"
              value={currentText}
              onChange={(e) => onChangeText(activeKey, activeTitle, e.target.value)}
              placeholder="Start writing in your own words…"
              aria-label="Your writing"
            />
            <div className="meta">
              <span>{wordCount(currentText)} words</span>
              <span>{saveStatus}</span>
            </div>

            <div className="tag" style={{ marginTop: 10 }}>
              Headings: start a line with <code># </code> for a sub-heading or <code>## </code> for a smaller one. Contents builds itself.
            </div>

            {figures.length > 0 && (
              <>
                <div className="row" style={{ marginTop: 8 }}>
                  <span className="tag">Refer to:</span>
                  {figures.map((f) => {
                    const rk = f.ref_key || `o${f.id}`;
                    return (
                      <button key={f.id} type="button" className="g sm" onClick={() => insertAtCursor(`{{${rk}}}`)}>
                        {figNums[rk] || f.kind}
                      </button>
                    );
                  })}
                </div>
                <div className="row" style={{ marginTop: 6 }}>
                  <span className="tag">Place here:</span>
                  {figures.map((f) => {
                    const rk = f.ref_key || `o${f.id}`;
                    return (
                      <button key={f.id} type="button" className="g sm" onClick={() => insertAtCursor(`\n[[${rk}]]\n`)}>
                        {figNums[rk] || f.kind}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {references.length > 0 && (
              <div className="row" style={{ marginTop: 6 }}>
                <span className="tag">Cite:</span>
                {references.map((r) => (
                  <button key={r.id} type="button" className="g sm" onClick={() => insertAtCursor(`((${r.cite_key}))`)}>
                    {r.authors} {r.year}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
