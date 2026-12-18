import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  computeCiteOrder,
  computeFigureNumbers,
  computeOutline,
  formatCiteLabel,
  formatMargin,
  renderMathML,
  resolveMargins,
  type SectionDef,
  wordCount,
} from '../lib/docEngine';
import type { AIGuidanceResponse, Figure, HumanizeResponse, ProjectDetail, SectionState } from '../lib/types';
import FigureImage from './FigureImage';
import TableFigureModal from './TableFigureModal';

type SelectionRange = { start: number; end: number };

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
  onCloseSection,
  onOpenMindmap,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  activeSection: SectionDef;
  activeSub: string;
  setActiveSub: (sub: string) => void;
  textMap: Record<string, string>;
  onChangeText: (key: string, title: string, next: string, immediate?: boolean) => Promise<void> | void;
  saveStatus: string;
  onSaveVersion: () => Promise<void>;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  onCloseSection: () => void;
  onOpenMindmap: () => void;
  toast: (msg: string) => void;
}) {
  const { project, figures, references } = detail;
  const [hideAi, setHideAi] = useState(false);
  const [preview, setPreview] = useState(false);
  const [splitPreview, setSplitPreview] = useState(false);
  const [previewScope, setPreviewScope] = useState<'section' | 'full'>('section');
  const [readAll, setReadAll] = useState(false);
  const [aiTab, setAiTab] = useState<'discuss' | 'points' | 'draft'>('discuss');
  const [discussInput, setDiscussInput] = useState('');
  const [askInput, setAskInput] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [aiData, setAiData] = useState<AIGuidanceResponse | null>(null);
  const [autoHumanizeDraft, setAutoHumanizeDraft] = useState(true);
  const [humanizedDraftText, setHumanizedDraftText] = useState('');
  const [voiceData, setVoiceData] = useState<HumanizeResponse | null>(null);
  const [showInlineVoice, setShowInlineVoice] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [expandedPts, setExpandedPts] = useState<Record<string, boolean>>({});
  const [newTheme, setNewTheme] = useState('');
  const [showAddTheme, setShowAddTheme] = useState(false);
  const [litUploading, setLitUploading] = useState(false);

  // Modal & popover states
  const [modalConfig, setModalConfig] = useState<{
    mode: 'create' | 'edit';
    initialKind?: 'figure' | 'table' | 'equation';
    figure?: Figure | null;
  } | null>(null);
  const [citePopoverKey, setCitePopoverKey] = useState<string | null>(null);
  const [citeAuthors, setCiteAuthors] = useState('');
  const [citeYear, setCiteYear] = useState('');
  const [citeTitle, setCiteTitle] = useState('');
  const [citeError, setCiteError] = useState('');
  const [citeBusy, setCiteBusy] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const latestTextRef = useRef('');
  const selectionRef = useRef<{ start: number; end: number; focused: boolean }>({
    start: 0,
    end: 0,
    focused: false,
  });
  const capturedRangeRef = useRef<SelectionRange | null>(null);

  const hasThemes = Boolean(activeSection.themes && activeSection.themes.length > 0);
  const currentSub = hasThemes
    ? activeSection.themes!.find((t) => t.key === activeSub) || activeSection.themes![0]
    : null;
  const activeKey = currentSub ? `${activeSection.key}.${currentSub.key}` : activeSection.key;
  const activeTitle = currentSub ? currentSub.title : activeSection.title;
  const currentText = textMap[activeKey] || '';
  const showCitePopover = citePopoverKey === activeKey;

  useEffect(() => {
    latestTextRef.current = currentText;
  }, [currentText]);

  // Reset selection tracking whenever switching sections/themes
  useEffect(() => {
    selectionRef.current = { start: 0, end: 0, focused: false };
    capturedRangeRef.current = null;
  }, [activeKey]);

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
          text: latestTextRef.current,
          mode,
          brief_text: state.brief_text,
        });
        setAiData(res);
        if (mode === 'draft' && res.draft_reference) {
          const v = await api.humanizeDraft(project.id, {
            text: res.draft_reference,
            section_key: activeKey,
          });
          setHumanizedDraftText(v.polished_preview || res.draft_reference);
        }
      } catch {
        // Ignore transient errors
      } finally {
        setAiBusy(false);
      }
    },
    [project.id, activeKey, state.brief_text],
  );

  async function runInlineHumanize() {
    if (!currentText.trim()) {
      toast('Write a few sentences first to run Athena Polish');
      return;
    }
    setAiBusy(true);
    try {
      const v = await api.humanizeDraft(project.id, {
        text: currentText,
        section_key: activeKey,
      });
      setVoiceData(v);
      setShowInlineVoice(true);
    } finally {
      setAiBusy(false);
    }
  }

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
      .then(async (res) => {
        if (!active) return;
        setAiData(res);
        if (aiTab === 'draft' && res.draft_reference) {
          const v = await api.humanizeDraft(project.id, {
            text: res.draft_reference,
            section_key: activeKey,
          });
          if (active) setHumanizedDraftText(v.polished_preview || res.draft_reference);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [aiTab, activeKey, state.brief_finalized, state.brief_text, project.id]);

  function captureSelection() {
    const ta = editorRef.current;
    if (!ta) return;
    selectionRef.current = {
      start: ta.selectionStart ?? latestTextRef.current.length,
      end: ta.selectionEnd ?? ta.selectionStart ?? latestTextRef.current.length,
      focused: true,
    };
  }

  function getEffectiveRange(): SelectionRange {
    const textLen = latestTextRef.current.length;
    if (!selectionRef.current.focused) {
      return { start: textLen, end: textLen };
    }
    const start = Math.max(0, Math.min(selectionRef.current.start, textLen));
    const end = Math.max(start, Math.min(selectionRef.current.end, textLen));
    return { start, end };
  }

  function snapshotSelection(): SelectionRange {
    captureSelectionIfActive();
    const range = getEffectiveRange();
    capturedRangeRef.current = range;
    return range;
  }

  function captureSelectionIfActive() {
    const ta = editorRef.current;
    if (ta && document.activeElement === ta) {
      captureSelection();
    }
  }

  async function applyInsertion(snippet: string, range: SelectionRange, immediate = false) {
    const text = latestTextRef.current;
    const start = Math.max(0, Math.min(range.start, text.length));
    const end = Math.max(start, Math.min(range.end, text.length));
    const next = text.slice(0, start) + snippet + text.slice(end);
    latestTextRef.current = next;
    const nextPos = start + snippet.length;
    selectionRef.current = { start: nextPos, end: nextPos, focused: true };
    await onChangeText(activeKey, activeTitle, next, immediate);
    requestAnimationFrame(() => {
      const ta = editorRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(nextPos, nextPos);
      }
    });
  }

  function buildOwnLineSnippet(lineText: string, text: string, start: number, end: number): string {
    const before = text.slice(0, start);
    const after = text.slice(end);
    const leading = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const trailing = after.length > 0 && !after.startsWith('\n') ? '\n' : after.length === 0 ? '\n' : '';
    return `${leading}${lineText}${trailing}`;
  }

  async function handleInsertFromModal(refKey: string, insertBlock: boolean, insertInline: boolean) {
    const text = latestTextRef.current;
    const range = capturedRangeRef.current || getEffectiveRange();
    const start = Math.max(0, Math.min(range.start, text.length));
    const end = Math.max(start, Math.min(range.end, text.length));
    const before = text.slice(0, start);
    const after = text.slice(end);

    let snippet = '';
    if (insertInline) {
      snippet += `{{${refKey}}}`;
    }
    if (insertBlock) {
      const beforeWithInline = before + snippet;
      const leading = beforeWithInline.length > 0 && !beforeWithInline.endsWith('\n') ? '\n' : '';
      const trailing = after.length > 0 && !after.startsWith('\n') ? '\n' : after.length === 0 ? '\n' : '';
      snippet += `${leading}[[${refKey}]]${trailing}`;
    }

    if (snippet) {
      await applyInsertion(snippet, { start, end }, true);
    }
  }

  async function insertHeading(level: 1 | 2 = 2) {
    const range = snapshotSelection();
    const prefix = level === 1 ? '# Section heading' : '## Subheading';
    const snippet = buildOwnLineSnippet(prefix, latestTextRef.current, range.start, range.end);
    await applyInsertion(snippet, range, false);
  }

  async function wrapSelection(prefix: string, suffix: string, fallback: string) {
    const range = snapshotSelection();
    const text = latestTextRef.current;
    const selected = text.slice(range.start, range.end) || fallback;
    await applyInsertion(`${prefix}${selected}${suffix}`, range, false);
  }

  async function insertLinePrefix(linePrefix: string, fallback: string) {
    const range = snapshotSelection();
    const text = latestTextRef.current;
    const selected = text.slice(range.start, range.end).trim() || fallback;
    const snippet = buildOwnLineSnippet(`${linePrefix}${selected}`, text, range.start, range.end);
    await applyInsertion(snippet, range, false);
  }

  async function insertBlockMarker(refKey: string) {
    const range = snapshotSelection();
    const snippet = buildOwnLineSnippet(`[[${refKey}]]`, latestTextRef.current, range.start, range.end);
    await applyInsertion(snippet, range, true);
  }

  async function insertInlineMarker(refKey: string) {
    const range = snapshotSelection();
    await applyInsertion(`{{${refKey}}}`, range, true);
  }

  async function insertCitationKey(citeKey: string) {
    const range = capturedRangeRef.current || getEffectiveRange();
    setCitePopoverKey(null);
    await applyInsertion(`((${citeKey}))`, range, true);
  }

  async function quickAddReference(e: React.FormEvent) {
    e.preventDefault();
    if (!citeAuthors.trim() || !citeYear.trim() || !citeTitle.trim()) {
      setCiteError('Author, year, and title are required.');
      return;
    }
    setCiteError('');
    setCiteBusy(true);
    try {
      const created = await api.createReference(project.id, {
        authors: citeAuthors.trim(),
        year: citeYear.trim(),
        title: citeTitle.trim(),
        venue: 'Journal',
        doi_url: '',
      });
      setCiteAuthors('');
      setCiteYear('');
      setCiteTitle('');
      const range = capturedRangeRef.current || getEffectiveRange();
      setCitePopoverKey(null);
      await applyInsertion(`((${created.cite_key}))`, range, true);
      await onReload();
      toast('Reference added and cited');
    } catch (err: unknown) {
      setCiteError(err instanceof Error ? err.message : 'Failed to add reference');
    } finally {
      setCiteBusy(false);
    }
  }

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

  const tpl = project.template_json;
  const margins = resolveMargins(tpl);
  const marginSummary = `Margins: T ${formatMargin(margins.top)}" · B ${formatMargin(margins.bottom)}" · L ${formatMargin(margins.left)}" · R ${formatMargin(margins.right)}"`;
  const figNums = computeFigureNumbers(sections, figures, tpl.num || 'doc');
  const outline = computeOutline(sections, textMap, tpl);
  const citeOrder = computeCiteOrder(sections, textMap);
  const activeFileIds = new Set(detail.files.filter((f) => f.status === 'active').map((f) => f.id));
  const litPapers = detail.files.filter(
    (f) => f.status === 'active' && f.section_hint.toLowerCase().includes('lit'),
  );

  async function handleLitUpload(file: File) {
    setLitUploading(true);
    try {
      const uploaded = await api.uploadFile(project.id, file, 'Literature review');
      await onReload();
      toast(`Added "${uploaded.filename}" to Literature review (${uploaded.line_count} lines)`);
      if (aiTab === 'points' || aiTab === 'draft') {
        void loadGuidance(aiTab);
      }
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setLitUploading(false);
    }
  }

  function renderInline(line: string, lineIdx: number) {
    const parts: React.ReactNode[] = [];
    const re = /(\{\{\w+\}\}|\(\([\w,-]+\)\)|\*\*[^*]+\*\*|\*[^*]+\*|\$[^$]+\$)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) parts.push(line.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('{{')) {
        const id = tok.slice(2, -2);
        parts.push(
          figNums[id] ? (
            <strong key={`${lineIdx}-${m.index}`}>{figNums[id]}</strong>
          ) : (
            <span key={`${lineIdx}-${m.index}`} className="tag">[missing]</span>
          ),
        );
      } else if (tok.startsWith('((')) {
        const ids = tok.slice(2, -2).split(',').map((s) => s.trim());
        parts.push(
          <strong key={`${lineIdx}-${m.index}`}>{formatCiteLabel(ids, references, citeOrder, tpl.cite || 'ay')}</strong>,
        );
      } else if (tok.startsWith('**') && tok.endsWith('**')) {
        parts.push(<strong key={`${lineIdx}-${m.index}`}>{tok.slice(2, -2)}</strong>);
      } else if (tok.startsWith('*') && tok.endsWith('*')) {
        parts.push(<em key={`${lineIdx}-${m.index}`}>{tok.slice(1, -1)}</em>);
      } else if (tok.startsWith('$') && tok.endsWith('$')) {
        parts.push(
          <span
            key={`${lineIdx}-${m.index}`}
            dangerouslySetInnerHTML={{ __html: renderMathML(tok.slice(1, -1), false) }}
          />,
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
          const cols = obj.data_json?.cols?.length ? obj.data_json.cols : ['Column 1'];
          const rows = Array.isArray(obj.data_json?.rows) ? obj.data_json.rows : [];
          const tb = tpl.tb || 'academic';
          return (
            <div key={ix} style={{ margin: '1em 0' }}>
              <div style={{ fontSize: '0.88em', margin: '0.4em 0', textAlign: 'center' }}>
                <strong>{lab}.</strong> {obj.caption}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: '0.88em', margin: '0 auto' }}>
                  <thead>
                    <tr>
                      {cols.map((c, ci) => (
                        <th
                          key={ci}
                          style={{
                            padding: '5px 12px',
                            border: tb === 'grid' ? '1px solid var(--ink)' : undefined,
                            borderTop: tb === 'academic' ? '1.5px solid var(--ink)' : undefined,
                            borderBottom: '1px solid var(--ink)',
                            textAlign: 'left',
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
                              padding: '5px 12px',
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
          <div key={ix} style={{ margin: '1em 0', textAlign: 'center' }}>
            <FigureImage projectId={project.id} figure={obj} maxHeight={340} />
            <div style={{ fontSize: '0.88em', marginTop: '0.45em' }}>
              <strong>{lab}.</strong> {obj.caption}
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
          <p className="hint" style={{ marginBottom: 0 }}>{activeSection.hint}</p>
        </div>
        <div className="row">
          <div className="seg" role="tablist" aria-label="Editor view mode">
            <button
              type="button"
              role="tab"
              aria-selected={!preview}
              className={`seg-btn${!preview ? ' on' : ''}`}
              onClick={() => setPreview(false)}
            >
              Edit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={preview}
              className={`seg-btn${preview ? ' on' : ''}`}
              onClick={() => {
                setReadAll(false);
                setPreview(true);
              }}
            >
              Preview
            </button>
          </div>
          {!preview && (
            <button type="button" className="g sm" onClick={() => setHideAi(!hideAi)}>
              {hideAi ? 'Show AI' : 'Hide AI'}
            </button>
          )}
          <button type="button" className="g sm" onClick={onSaveVersion}>
            Save version
          </button>
          <button type="button" className="g sm" onClick={onCloseSection}>
            Study Home
          </button>
        </div>
      </div>

      {activeSection.key === 'intro' && state.brief_finalized && state.brief_text.includes('Proposal carry-over') && (
        <div className="note-bar" style={{ marginBottom: 14 }}>
          <strong>Brought from your Proposal:</strong> Your proposal background, problem gap, and objectives are loaded in the AI brief so you can expand your Introduction smoothly.
        </div>
      )}

      {hasThemes && (
        <div style={{ marginBottom: 14 }}>
          <div className="row" style={{ marginBottom: activeSection.key === 'lit' ? 10 : 0 }}>
            <div className="seg" role="tablist" aria-label="Section themes">
              {activeSection.themes!.map((th) => {
                const k = `${activeSection.key}.${th.key}`;
                const on = !readAll && currentSub?.key === th.key;
                return (
                  <button
                    key={th.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`seg-btn${on ? ' on' : ''}`}
                    onClick={() => {
                      setActiveSub(th.key);
                      setReadAll(false);
                    }}
                  >
                    {th.title} · {wordCount(textMap[k] || '')}
                  </button>
                );
              })}
              <button
                type="button"
                role="tab"
                aria-selected={readAll}
                className={`seg-btn${readAll ? ' on' : ''}`}
                onClick={() => {
                  setPreview(false);
                  setReadAll(!readAll);
                }}
              >
                Read all
              </button>
            </div>
            <button type="button" className="g sm" onClick={() => setShowAddTheme(!showAddTheme)}>
              + Add theme
            </button>
          </div>

          {activeSection.key === 'lit' && (
            <div className="card-subtle row" style={{ justifyContent: 'space-between', padding: '10px 14px' }}>
              <div className="row" style={{ flex: 1 }}>
                <strong style={{ fontSize: 13 }}>Literature papers ({litPapers.length}):</strong>
                {litPapers.length === 0 ? (
                  <span className="subtle">Upload PDFs, DOCX, or paper scans directly here for line-grounded AI points.</span>
                ) : (
                  litPapers.map((pf) => (
                    <button
                      key={pf.id}
                      type="button"
                      className="chip"
                      onClick={() => onOpenLine(pf.id, null, pf.analysis?.stance_reason || pf.filename)}
                      title="Read indexed lines"
                    >
                      {pf.filename} · {pf.line_count}L
                    </button>
                  ))
                )}
              </div>
              <div className="row" style={{ flex: 'none' }}>
                <button type="button" className="g sm" onClick={onOpenMindmap}>
                  View Yes/No Mindmap
                </button>
                <label className="b sm" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer', flex: 'none' }}>
                  {litUploading ? 'Indexing…' : '+ Upload paper / scan'}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                    style={{ display: 'none' }}
                    disabled={litUploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLitUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          )}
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
                <div className="diff manuscript-sheet" style={{ whiteSpace: 'normal', fontFamily: 'var(--wf)', fontSize: 'var(--wsz)', lineHeight: 'var(--wlh)' }}>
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
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div className="seg" role="tablist" aria-label="Preview scope">
              <button
                type="button"
                role="tab"
                aria-selected={previewScope === 'section'}
                className={`seg-btn${previewScope === 'section' ? ' on' : ''}`}
                onClick={() => setPreviewScope('section')}
              >
                This section
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewScope === 'full'}
                className={`seg-btn${previewScope === 'full' ? ' on' : ''}`}
                onClick={() => setPreviewScope('full')}
              >
                Full manuscript
              </button>
            </div>
            <div className="row">
              <span className="badge" title="Active page margins">{marginSummary}</span>
              <span className="subtle">
                Numbers, figures, tables, equations, and citations reflect your export layout.
              </span>
            </div>
          </div>

          <div
            className="diff manuscript-sheet"
            style={{
              whiteSpace: 'normal',
              minHeight: 280,
              fontFamily: 'var(--wf)',
              fontSize: 'var(--wsz)',
              lineHeight: 'var(--wlh)',
            }}
          >
            {previewScope === 'section' ? (
              renderPreviewBlock(activeKey, currentText)
            ) : (
              <div>
                <div style={{ textAlign: 'center', marginBottom: '1.5em', paddingBottom: '1em', borderBottom: '1px solid var(--line)' }}>
                  <div style={{ fontSize: '1.4em', fontWeight: 500 }}>{tpl.title || project.title}</div>
                  {tpl.sub && <div className="tag" style={{ marginTop: 4 }}>{tpl.sub}</div>}
                  {tpl.author && <div className="tag" style={{ marginTop: 4 }}>{tpl.author}</div>}
                </div>
                {sections.map((sec, idx) => (
                  <section key={sec.key} style={{ marginBottom: '1.6em' }}>
                    <h2 style={{ fontSize: '1.22em', marginBottom: '0.5em' }}>
                      {idx + 1}. {sec.title}
                    </h2>
                    {sec.themes ? (
                      sec.themes.map((th, ti) => (
                        <div key={th.key} style={{ marginBottom: '1em' }}>
                          <div style={{ fontWeight: 600, marginBottom: '0.35em' }}>
                            {idx + 1}.{ti + 1} {th.title}
                          </div>
                          {renderPreviewBlock(`${sec.key}.${th.key}`, textMap[`${sec.key}.${th.key}`] || '')}
                        </div>
                      ))
                    ) : (
                      renderPreviewBlock(sec.key, textMap[sec.key] || '')
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className={`split${hideAi ? ' one' : ''}`}>
          {!hideAi && (
            <aside className="ai">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--acc)' }}>Athena Research AI</span>
                <span className="badge ok">Grounded</span>
              </div>
              <div className="seg" role="tablist" aria-label="AI guidance modes" style={{ marginBottom: 12, width: '100%' }}>
                {(['discuss', 'points', 'draft'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={aiTab === m}
                    className={`seg-btn${aiTab === m ? ' on' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => {
                      setAiTab(m);
                      if (m !== 'discuss') void loadGuidance(m);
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
                        background: m.role === 'ai' ? 'var(--surface)' : 'transparent',
                        border: '1px solid var(--line)',
                      }}
                    >
                      <div className="subtle" style={{ marginBottom: 2 }}>{m.role === 'ai' ? 'AI' : 'You'}</div>
                      {m.text}
                    </div>
                  ))}

                  {state.brief_finalized ? (
                    <div className="okbox" style={{ marginTop: 10 }}>
                      <strong>Your brief</strong>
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
                  <div className="row" style={{ justifyContent: 'space-between', margin: '2px 0 10px' }}>
                    <span className="tag">Opt-in AI draft</span>
                    <label className="row" style={{ fontSize: 12.5, gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={autoHumanizeDraft}
                        onChange={(e) => setAutoHumanizeDraft(e.target.checked)}
                      />
                      Auto-polish
                    </label>
                  </div>
                  {autoHumanizeDraft && humanizedDraftText ? (
                    <div className="dtx">
                      <div className="subtle" style={{ marginBottom: 6 }}>Athena polished draft reference:</div>
                      {humanizedDraftText}
                    </div>
                  ) : (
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
                  )}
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

          <div className="min-w-0">
            <div className="overflow-hidden rounded-[10px] border border-border bg-card shadow-xs">
              {/* Integrated Manuscript Sheet Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/45 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[14px] font-semibold text-foreground">
                    {activeTitle}
                  </span>
                  <Badge className="tabular-nums">{wordCount(currentText)} words</Badge>
                  <span className="subtle">{saveStatus}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant={splitPreview ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setSplitPreview((v) => !v)}
                  >
                    {splitPreview ? 'Hide live sheet' : 'Live sheet'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void runInlineHumanize()}
                    disabled={aiBusy}
                  >
                    {aiBusy ? 'Checking…' : 'Athena Polish'}
                  </Button>
                </div>
              </div>

              {/* Structured Formatting & Academic Insert Toolbar */}
              <div
                className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card px-3 py-2"
                role="toolbar"
                aria-label="Format and insert into manuscript"
              >
                <button type="button" className="g sm" onClick={() => void insertHeading(1)} title="Section heading">
                  H1
                </button>
                <button type="button" className="g sm" onClick={() => void insertHeading(2)} title="Subheading">
                  H2
                </button>
                <button type="button" className="g sm" onClick={() => void wrapSelection('**', '**', 'bold text')} title="Bold">
                  <strong>B</strong>
                </button>
                <button type="button" className="g sm" onClick={() => void wrapSelection('*', '*', 'emphasis')} title="Italic">
                  <em>I</em>
                </button>
                <button type="button" className="g sm" onClick={() => void insertLinePrefix('- ', 'List point')} title="Bullet list">
                  • List
                </button>
                <button type="button" className="g sm" onClick={() => void insertLinePrefix('> ', 'Quoted excerpt')} title="Blockquote">
                  Quote
                </button>
                <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
                <button
                  type="button"
                  className="g sm"
                  onClick={() => {
                    snapshotSelection();
                    setCitePopoverKey(null);
                    setModalConfig({ mode: 'create', initialKind: 'table' });
                  }}
                >
                  + Table
                </button>
                <button
                  type="button"
                  className="g sm"
                  onClick={() => {
                    snapshotSelection();
                    setCitePopoverKey(null);
                    setModalConfig({ mode: 'create', initialKind: 'figure' });
                  }}
                >
                  + Figure
                </button>
                <button
                  type="button"
                  className="g sm"
                  onClick={() => {
                    snapshotSelection();
                    setCitePopoverKey(null);
                    setModalConfig({ mode: 'create', initialKind: 'equation' });
                  }}
                >
                  + Equation
                </button>
                <button
                  type="button"
                  className="g sm"
                  aria-expanded={showCitePopover}
                  onClick={() => {
                    if (!showCitePopover) snapshotSelection();
                    setCiteError('');
                    setCitePopoverKey(showCitePopover ? null : activeKey);
                  }}
                >
                  + Cite
                </button>
              </div>

              {showInlineVoice && voiceData && (
                <div className="border-b border-border bg-secondary/35 p-4">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong>Athena Language Polish · Clarity {voiceData.score}/100</strong>
                    <div className="row">
                      {voiceData.polished_preview && voiceData.polished_preview !== currentText && (
                        <button
                          type="button"
                          className="b sm"
                          onClick={() => {
                            onChangeText(activeKey, activeTitle, voiceData.polished_preview);
                            setShowInlineVoice(false);
                            toast('Applied Athena Language Polish cleanups');
                          }}
                        >
                          Apply all cleanups
                        </button>
                      )}
                      <button type="button" className="g sm" onClick={() => setShowInlineVoice(false)}>
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="tag" style={{ marginBottom: 8 }}>{voiceData.cadence_note}</div>
                  {voiceData.suggestions.map((sug, i) => (
                    <div key={i} className="orow" style={{ padding: '6px 0' }}>
                      <div className="w" style={{ fontSize: 13 }}>
                        <span className="badge" style={{ marginRight: 6 }}>{sug.kind}</span>
                        <del>{sug.original}</del> → <ins>{sug.replacement}</ins>
                        <div className="subtle">{sug.reason}</div>
                      </div>
                      {currentText.includes(sug.original) && (
                        <button
                          type="button"
                          className="g sm"
                          onClick={() => {
                            onChangeText(activeKey, activeTitle, currentText.replace(sug.original, sug.replacement));
                            toast('Applied edit');
                          }}
                        >
                          Apply
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {showCitePopover && (
                <div className="border-b border-border bg-secondary/35 p-4" role="region" aria-label="Insert citation">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                    <strong style={{ fontSize: 13.5 }}>Cite a reference</strong>
                    <button type="button" className="g sm" onClick={() => setCitePopoverKey(null)}>
                      Close
                    </button>
                  </div>

                  {references.length > 0 ? (
                    <div className="row" style={{ marginBottom: 12 }}>
                      {references.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="chip"
                          onClick={() => void insertCitationKey(r.cite_key)}
                          title={r.title}
                        >
                          {r.authors} ({r.year})
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="tag" style={{ margin: '0 0 10px' }}>
                      No references in this project yet. Add one below to cite it immediately.
                    </p>
                  )}

                  <form onSubmit={quickAddReference} className="card-subtle">
                    <div className="subtle" style={{ marginBottom: 8, fontWeight: 600 }}>
                      Quick-add reference
                    </div>
                    <div className="row" style={{ marginBottom: 8 }}>
                      <input
                        type="text"
                        value={citeAuthors}
                        onChange={(e) => setCiteAuthors(e.target.value)}
                        placeholder="Author(s), e.g. Sharma, R."
                        aria-label="Reference author"
                        style={{ flex: '2 1 160px' }}
                      />
                      <input
                        type="text"
                        value={citeYear}
                        onChange={(e) => setCiteYear(e.target.value)}
                        placeholder="Year"
                        aria-label="Reference year"
                        style={{ flex: '0 1 84px' }}
                      />
                    </div>
                    <div className="row">
                      <input
                        type="text"
                        value={citeTitle}
                        onChange={(e) => setCiteTitle(e.target.value)}
                        placeholder="Paper or book title"
                        aria-label="Reference title"
                        style={{ flex: '1 1 220px' }}
                      />
                      <button type="submit" className="b sm" disabled={citeBusy}>
                        {citeBusy ? 'Adding…' : 'Add & cite'}
                      </button>
                    </div>
                    {citeError && <div className="err">{citeError}</div>}
                  </form>
                </div>
              )}

              <div className={splitPreview ? 'grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0' : ''}>
                <textarea
                  ref={editorRef}
                  className="editor border-0 rounded-none shadow-none focus-visible:outline-none"
                  value={currentText}
                  onChange={(e) => onChangeText(activeKey, activeTitle, e.target.value)}
                  onSelect={captureSelection}
                  onClick={captureSelection}
                  onKeyUp={captureSelection}
                  onBlur={captureSelection}
                  placeholder="Write in your own words, use Athena Points for cited structure, or insert tables, LaTeX equations ($x^2$), and citations…"
                  aria-label="Your writing"
                />
                {splitPreview && (
                  <div
                    className="overflow-y-auto bg-card px-6 py-6"
                    style={{
                      minHeight: 460,
                      maxHeight: 680,
                      fontFamily: 'var(--wf)',
                      fontSize: 'var(--wsz)',
                      lineHeight: 'var(--wlh)',
                    }}
                  >
                    <div className="mb-3 font-sans text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Live formatted sheet
                    </div>
                    {renderPreviewBlock(activeKey, currentText)}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-secondary/35 px-4 py-2 text-[12.5px] text-muted-foreground">
                <span>
                  Supports <code># Heading</code>, <code>**bold**</code>, <code>*italic*</code>, and inline math <code>$a^2 + b^2 = c^2$</code>
                </span>
                <span className="tabular-nums">{wordCount(currentText)} words · {saveStatus}</span>
              </div>
            </div>

            {figures.length > 0 && (
              <div className="card-subtle" style={{ marginTop: 16 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>Objects in manuscript</strong>
                  <span className="subtle">Place block, cite inline, or edit caption &amp; data</span>
                </div>
                {figures.map((f) => {
                  const rk = f.ref_key || `o${f.id}`;
                  const label = figNums[rk] || f.kind;
                  return (
                    <div key={f.id} className="orow" style={{ padding: '8px 0' }}>
                      <div className="w" style={{ fontSize: 13.5 }}>
                        <strong>{label}</strong> ·{' '}
                        {f.kind === 'equation' ? (
                          <span dangerouslySetInnerHTML={{ __html: renderMathML(f.caption, false) }} />
                        ) : (
                          <span>{f.caption}</span>
                        )}
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="chip"
                          onClick={() => void insertBlockMarker(rk)}
                        >
                          Place <code>{`[[${rk}]]`}</code>
                        </button>
                        <button
                          type="button"
                          className="chip"
                          onClick={() => void insertInlineMarker(rk)}
                        >
                          Cite <code>{`{{${rk}}}`}</code>
                        </button>
                        <button
                          type="button"
                          className="g sm"
                          onClick={() => {
                            setModalConfig({ mode: 'edit', figure: f });
                          }}
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {modalConfig && (
        <TableFigureModal
          projectId={project.id}
          sections={sections}
          figure={modalConfig.mode === 'edit' ? modalConfig.figure : null}
          initialKind={modalConfig.initialKind}
          defaultSectionKey={activeKey}
          allowInsertIntoSection={modalConfig.mode === 'create'}
          onInsertMarkers={handleInsertFromModal}
          onReload={onReload}
          toast={toast}
          onClose={() => setModalConfig(null)}
        />
      )}
    </div>
  );
}
