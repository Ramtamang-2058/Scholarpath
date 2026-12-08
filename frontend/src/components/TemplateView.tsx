import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import {
  applyTemplateStyles,
  clampMargin,
  FONT_STACKS,
  formatMargin,
  MARGIN_MAX,
  MARGIN_MIN,
  MARGIN_PRESETS,
  renderMathML,
  resolveMargins,
  TEMPLATE_PRESETS,
} from '../lib/docEngine';
import type { Project, TemplateConfig } from '../lib/types';

export function TablePreview({ style }: { style: TemplateConfig['tb'] }) {
  const rows = [
    ['Group', 'n', 'Mean'],
    ['School A', '12', '3.4'],
    ['School B', '12', '2.9'],
  ];
  const borderStyle = (ri: number): React.CSSProperties => {
    if (style === 'grid') return { border: '1px solid var(--ink)' };
    if (style === 'academic') {
      return {
        borderTop: ri === 0 ? '1.5px solid var(--ink)' : undefined,
        borderBottom: ri === 0 ? '1px solid var(--ink)' : ri === 2 ? '1.5px solid var(--ink)' : undefined,
      };
    }
    return { borderBottom: ri === 0 ? '1px solid var(--mute)' : undefined };
  };
  return (
    <table style={{ borderCollapse: 'collapse', fontSize: '0.85em', margin: '0 auto' }}>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((cell, ci) => (
              <td key={ci} style={{ padding: '4px 12px', fontWeight: ri === 0 ? 600 : 400, ...borderStyle(ri) }}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const TODAY_LABEL = new Date().toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });

type MarginSide = 'top' | 'bottom' | 'left' | 'right';

const MARGIN_KEY: Record<MarginSide, 'margin_top' | 'margin_bottom' | 'margin_left' | 'margin_right'> = {
  top: 'margin_top',
  bottom: 'margin_bottom',
  left: 'margin_left',
  right: 'margin_right',
};

const MARGIN_SIDES: Array<{ side: MarginSide; label: string; id: string }> = [
  { side: 'top', label: 'Top (in)', id: 'tpl-margin-top' },
  { side: 'bottom', label: 'Bottom (in)', id: 'tpl-margin-bottom' },
  { side: 'left', label: 'Left (in)', id: 'tpl-margin-left' },
  { side: 'right', label: 'Right (in)', id: 'tpl-margin-right' },
];

function draftsFromTpl(t: TemplateConfig): Record<MarginSide, string> {
  const m = resolveMargins(t);
  return {
    top: formatMargin(m.top),
    bottom: formatMargin(m.bottom),
    left: formatMargin(m.left),
    right: formatMargin(m.right),
  };
}

function buildMarginTpl(base: TemplateConfig, side: MarginSide, valStr: string): TemplateConfig {
  const prev = resolveMargins(base);
  const nextMargins = {
    top: formatMargin(prev.top),
    bottom: formatMargin(prev.bottom),
    left: formatMargin(prev.left),
    right: formatMargin(prev.right),
    [side]: valStr,
  };
  return {
    ...base,
    margin: nextMargins.top,
    margin_top: nextMargins.top,
    margin_bottom: nextMargins.bottom,
    margin_left: nextMargins.left,
    margin_right: nextMargins.right,
    name: 'Custom',
  };
}

export default function TemplateView({
  project,
  onReload,
  toast,
  embedded = false,
}: {
  project: Project;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
  embedded?: boolean;
}) {
  const [tpl, setTpl] = useState<TemplateConfig>(project.template_json);
  const [marginDrafts, setMarginDrafts] = useState<Record<MarginSide, string>>(() =>
    draftsFromTpl(project.template_json),
  );
  const [saving, setSaving] = useState(false);
  const [tplUploading, setTplUploading] = useState(false);

  async function handleUniversityUpload(file: File) {
    setTplUploading(true);
    try {
      const res = await api.uploadUniversityTemplate(project.id, file);
      setTpl(res.project.template_json);
      setMarginDrafts(draftsFromTpl(res.project.template_json));
      applyTemplateStyles(res.project.template_json);
      await onReload();
      toast(`Applied university template: ${file.name}`);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not parse university template');
    } finally {
      setTplUploading(false);
    }
  }

  async function clearCustomTemplate() {
    const updated = await api.clearUniversityTemplate(project.id);
    setTpl(updated.template_json);
    await onReload();
    toast('Removed custom university template');
  }

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const queuedTplRef = useRef<TemplateConfig | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDebouncedTplRef = useRef<TemplateConfig | null>(null);
  const editingTextFieldRef = useRef(false);
  const editingMarginRef = useRef(false);
  const onReloadRef = useRef(onReload);
  const toastRef = useRef(toast);

  useEffect(() => {
    onReloadRef.current = onReload;
    toastRef.current = toast;
  }, [onReload, toast]);

  const serializedPropTpl = JSON.stringify(project.template_json);

  useEffect(() => {
    if (
      inFlightRef.current ||
      queuedTplRef.current ||
      debounceTimerRef.current ||
      editingTextFieldRef.current ||
      editingMarginRef.current
    ) {
      return;
    }
    const nextTpl = JSON.parse(serializedPropTpl) as TemplateConfig;
    setTpl(nextTpl);
    setMarginDrafts(draftsFromTpl(nextTpl));
    applyTemplateStyles(nextTpl);
  }, [serializedPropTpl]);

  useEffect(() => {
    mountedRef.current = true;
    const projectId = project.id;
    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const pending = pendingDebouncedTplRef.current;
      pendingDebouncedTplRef.current = null;
      if (pending) {
        api
          .updateProject(projectId, { template_json: pending })
          .then(() => onReloadRef.current())
          .catch(() => {});
      }
    };
  }, [project.id]);

  async function flushCommitQueue() {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (mountedRef.current) setSaving(true);
    let didUpdate = false;
    try {
      while (queuedTplRef.current) {
        const toSend = queuedTplRef.current;
        queuedTplRef.current = null;
        await api.updateProject(project.id, { template_json: toSend });
        didUpdate = true;
      }
    } catch (err: unknown) {
      if (mountedRef.current) {
        toastRef.current(err instanceof Error ? err.message : 'Failed to save template');
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setSaving(false);
    }

    if (didUpdate && mountedRef.current && !inFlightRef.current && !queuedTplRef.current) {
      try {
        await onReloadRef.current();
      } catch (err: unknown) {
        if (mountedRef.current) {
          toastRef.current(err instanceof Error ? err.message : 'Failed to reload template');
        }
      }
    }
  }

  function commit(next: TemplateConfig) {
    setTpl(next);
    applyTemplateStyles(next);
    queuedTplRef.current = next;
    void flushCommitQueue();
  }

  function scheduleMarginCommit(next: TemplateConfig) {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    pendingDebouncedTplRef.current = next;
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const pending = pendingDebouncedTplRef.current;
      pendingDebouncedTplRef.current = null;
      if (pending && mountedRef.current) {
        queuedTplRef.current = pending;
        void flushCommitQueue();
      }
    }, 300);
  }

  function setField<K extends keyof TemplateConfig>(k: K, v: TemplateConfig[K], markCustom = true) {
    const next = { ...tpl, [k]: v, name: markCustom ? 'Custom' : tpl.name };
    commit(next);
  }

  function applyPreset(name: string) {
    const p = TEMPLATE_PRESETS[name];
    if (!p) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingDebouncedTplRef.current = null;
    const next = { ...tpl, ...p, name };
    setMarginDrafts(draftsFromTpl(next));
    commit(next);
    toast(`Applied ${name} preset`);
  }

  function applyMarginPreset(value: string) {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingDebouncedTplRef.current = null;
    const normalized = formatMargin(clampMargin(value, 1.25));
    setMarginDrafts({
      top: normalized,
      bottom: normalized,
      left: normalized,
      right: normalized,
    });
    const next: TemplateConfig = {
      ...tpl,
      margin: normalized,
      margin_top: normalized,
      margin_bottom: normalized,
      margin_left: normalized,
      margin_right: normalized,
      name: 'Custom',
    };
    commit(next);
  }

  function handleMarginChange(side: MarginSide, raw: string) {
    setMarginDrafts((prev) => ({ ...prev, [side]: raw }));
    const trimmed = raw.trim();
    if (!trimmed) return;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < MARGIN_MIN || num > MARGIN_MAX) return;
    const formatted = formatMargin(clampMargin(num));
    const next = buildMarginTpl(tpl, side, formatted);
    setTpl(next);
    applyTemplateStyles(next);
    scheduleMarginCommit(next);
  }

  function handleMarginBlur(side: MarginSide) {
    editingMarginRef.current = false;
    const hadPending = debounceTimerRef.current !== null;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingDebouncedTplRef.current = null;

    const currentResolved = resolveMargins(tpl);
    const clamped = clampMargin(marginDrafts[side], currentResolved[side]);
    const formatted = formatMargin(clamped);
    setMarginDrafts((prev) => ({ ...prev, [side]: formatted }));

    const next = buildMarginTpl(tpl, side, formatted);
    const currentKey = MARGIN_KEY[side];
    const changed =
      formatMargin(currentResolved[side]) !== formatted ||
      tpl[currentKey] !== formatted ||
      hadPending;
    if (changed) {
      commit(next);
    }
  }

  const margins = resolveMargins(tpl);
  const matchesPreset = (inches: number) =>
    Math.abs(margins.top - inches) < 0.001 &&
    Math.abs(margins.bottom - inches) < 0.001 &&
    Math.abs(margins.left - inches) < 0.001 &&
    Math.abs(margins.right - inches) < 0.001;

  const padTopPct = `${(margins.top / 8.5) * 100}%`;
  const padBottomPct = `${(margins.bottom / 8.5) * 100}%`;
  const padLeftPct = `${(margins.left / 8.5) * 100}%`;
  const padRightPct = `${(margins.right / 8.5) * 100}%`;

  const pgPos: React.CSSProperties = {
    position: 'absolute',
    top: tpl.pgp === 'tr' ? '3%' : undefined,
    bottom: tpl.pgp === 'tr' ? undefined : '3%',
    left: 0,
    right: 0,
    paddingLeft: padLeftPct,
    paddingRight: padRightPct,
    textAlign: tpl.pgp === 'bc' ? 'center' : 'right',
    fontSize: '0.8em',
    color: 'var(--paper-mute)',
  };

  return (
    <div>
      <div className="top">
        <div>
          {embedded ? (
            <>
              <h2>Document template</h2>
              <p className="tag" style={{ margin: 0 }}>
                Controls typography, spacing, margins, numbering, tables, and title block for writing and DOCX export.
              </p>
            </>
          ) : (
            <>
              <h1>Template</h1>
              <p className="hint">
                One master template controls typography, spacing, margins, numbering, tables, and title block for the writing space and DOCX export.
              </p>
            </>
          )}
        </div>
        {saving && <span className="tag">Saving…</span>}
      </div>

      <div className="tpl">
        <div className="card">
          <div className="card-subtle" style={{ marginBottom: 16 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ fontSize: 13.5 }}>College / University Template</strong>
              {tpl.custom_template_name && (
                <button type="button" className="g sm" onClick={clearCustomTemplate}>
                  Remove
                </button>
              )}
            </div>
            <p className="subtle" style={{ margin: '0 0 10px' }}>
              Upload your department&apos;s <code>.docx</code> template or formatting guide (<code>.pdf</code>/<code>.txt</code>). Paperwise extracts margins, font, spacing, and uses uploaded <code>.docx</code> headers/styles on export.
            </p>
            <div className="row">
              <label className="b sm" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
                {tplUploading ? 'Reading template…' : 'Upload university template'}
                <input
                  type="file"
                  accept=".docx,.pdf,.txt,.md"
                  style={{ display: 'none' }}
                  disabled={tplUploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUniversityUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
              {tpl.custom_template_name && (
                <span className="badge ok">Active: {tpl.custom_template_name}</span>
              )}
            </div>
          </div>

          <label className="f" style={{ marginTop: 0 }}>Start from preset</label>
          <div className="seg">
            {Object.keys(TEMPLATE_PRESETS).map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn${tpl.name === n ? ' on' : ''}`}
                aria-pressed={tpl.name === n}
                onClick={() => applyPreset(n)}
              >
                {n}
              </button>
            ))}
          </div>

          <label className="f" htmlFor="tpl-title">Title</label>
          <input
            id="tpl-title"
            type="text"
            value={tpl.title}
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, title: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <label className="f" htmlFor="tpl-sub">Subtitle</label>
          <input
            id="tpl-sub"
            type="text"
            value={tpl.sub}
            placeholder="Optional"
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, sub: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <label className="f" htmlFor="tpl-author">Author</label>
          <input
            id="tpl-author"
            type="text"
            value={tpl.author}
            placeholder="Your name"
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, author: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <label className="f" htmlFor="tpl-ver">Version</label>
          <input
            id="tpl-ver"
            type="text"
            value={tpl.version}
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, version: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <label className="f" htmlFor="tpl-inst">University / Institution (optional)</label>
          <input
            id="tpl-inst"
            type="text"
            value={tpl.institution || ''}
            placeholder="e.g. Tribhuvan University"
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, institution: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <div className="row" style={{ marginTop: 12 }}>
            <div style={{ flex: '1 1 140px' }}>
              <label className="f" htmlFor="tpl-deg" style={{ marginTop: 0 }}>Degree / Program</label>
              <input
                id="tpl-deg"
                type="text"
                value={tpl.degree || ''}
                placeholder="e.g. PhD / MPhil"
                onFocus={() => { editingTextFieldRef.current = true; }}
                onChange={(e) => setTpl({ ...tpl, degree: e.target.value })}
                onBlur={() => {
                  editingTextFieldRef.current = false;
                  commit(tpl);
                }}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <label className="f" htmlFor="tpl-dept" style={{ marginTop: 0 }}>Department</label>
              <input
                id="tpl-dept"
                type="text"
                value={tpl.department || ''}
                placeholder="e.g. Education"
                onFocus={() => { editingTextFieldRef.current = true; }}
                onChange={(e) => setTpl({ ...tpl, department: e.target.value })}
                onBlur={() => {
                  editingTextFieldRef.current = false;
                  commit(tpl);
                }}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <label className="f" htmlFor="tpl-sup">Supervisor (optional)</label>
          <input
            id="tpl-sup"
            type="text"
            value={tpl.supervisor || ''}
            placeholder="Advisor / Supervisor name"
            onFocus={() => { editingTextFieldRef.current = true; }}
            onChange={(e) => setTpl({ ...tpl, supervisor: e.target.value })}
            onBlur={() => {
              editingTextFieldRef.current = false;
              commit(tpl);
            }}
            style={{ width: '100%' }}
          />

          <label className="f">Font</label>
          <div className="seg">
            {Object.keys(FONT_STACKS).map((f) => (
              <button key={f} type="button" className={`seg-btn${tpl.font === f ? ' on' : ''}`} onClick={() => setField('font', f)}>
                {f}
              </button>
            ))}
          </div>

          <label className="f">Size</label>
          <div className="row">
            <button type="button" className="g sm" onClick={() => setField('size', Math.max(9, tpl.size - 1))}>−</button>
            <span style={{ minWidth: 48, textAlign: 'center' }}>{tpl.size} pt</span>
            <button type="button" className="g sm" onClick={() => setField('size', Math.min(16, tpl.size + 1))}>+</button>
          </div>

          <label className="f">Line spacing</label>
          <div className="seg">
            {[['1.15', 'Single'], ['1.5', '1.5 lines'], ['2', 'Double']].map(([v, l]) => (
              <button key={v} type="button" className={`seg-btn${tpl.lh === v ? ' on' : ''}`} onClick={() => setField('lh', v)}>
                {l}
              </button>
            ))}
          </div>

          <label className="f">Margins</label>
          <div className="seg" role="group" aria-label="Margin presets">
            {MARGIN_PRESETS.map((p) => {
              const active = matchesPreset(p.inches);
              return (
                <button
                  key={p.value}
                  type="button"
                  className={`seg-btn${active ? ' on' : ''}`}
                  aria-pressed={active}
                  onClick={() => applyMarginPreset(p.value)}
                >
                  {p.label} ({p.value}&quot;)
                </button>
              );
            })}
          </div>
          <div className="margin-grid">
            {MARGIN_SIDES.map(({ side, label, id }) => (
              <div key={side}>
                <label htmlFor={id}>{label}</label>
                <input
                  id={id}
                  type="number"
                  min={MARGIN_MIN}
                  max={MARGIN_MAX}
                  step={0.05}
                  value={marginDrafts[side]}
                  aria-label={label}
                  onFocus={() => { editingMarginRef.current = true; }}
                  onChange={(e) => handleMarginChange(side, e.target.value)}
                  onBlur={() => handleMarginBlur(side)}
                />
              </div>
            ))}
          </div>

          <label className="f">Paragraph spacing</label>
          <div className="seg">
            {[['0', 'None'], ['6', 'Small'], ['12', 'Large']].map(([v, l]) => (
              <button key={v} type="button" className={`seg-btn${tpl.ps === v ? ' on' : ''}`} onClick={() => setField('ps', v)}>
                {l}
              </button>
            ))}
          </div>

          <label className="f">Figure and table numbers</label>
          <div className="seg">
            <button type="button" className={`seg-btn${tpl.num === 'doc' ? ' on' : ''}`} onClick={() => setField('num', 'doc')}>
              Continuous: 1, 2, 3
            </button>
            <button type="button" className={`seg-btn${tpl.num === 'chap' ? ' on' : ''}`} onClick={() => setField('num', 'chap')}>
              By chapter: 2.1, 2.2
            </button>
          </div>

          <label className="f">Table style</label>
          <div className="seg">
            {(['academic', 'grid', 'minimal'] as const).map((tb) => (
              <button key={tb} type="button" className={`seg-btn${tpl.tb === tb ? ' on' : ''}`} onClick={() => setField('tb', tb)}>
                {tb.charAt(0).toUpperCase() + tb.slice(1)}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <TablePreview style={tpl.tb} />
          </div>

          <label className="f">Page numbers</label>
          <div className="seg" style={{ marginBottom: 8 }}>
            <button type="button" className={`seg-btn${tpl.pgf === 'roman' ? ' on' : ''}`} onClick={() => setField('pgf', 'roman')}>
              i, ii for front matter, then 1, 2
            </button>
            <button type="button" className={`seg-btn${tpl.pgf === 'arabic' ? ' on' : ''}`} onClick={() => setField('pgf', 'arabic')}>
              1, 2, 3 throughout
            </button>
          </div>
          <div className="seg">
            <button type="button" className={`seg-btn${tpl.pgp === 'bc' ? ' on' : ''}`} onClick={() => setField('pgp', 'bc')}>
              Bottom centre
            </button>
            <button type="button" className={`seg-btn${tpl.pgp === 'br' ? ' on' : ''}`} onClick={() => setField('pgp', 'br')}>
              Bottom right
            </button>
            <button type="button" className={`seg-btn${tpl.pgp === 'tr' ? ' on' : ''}`} onClick={() => setField('pgp', 'tr')}>
              Top right
            </button>
          </div>
        </div>

        <div>
          <div
            className="paper-sheet"
            style={{
              fontFamily: FONT_STACKS[tpl.font] || FONT_STACKS.Newsreader,
              fontSize: `${tpl.size * 0.78}px`,
              lineHeight: parseFloat(tpl.lh || '1.5'),
            }}
          >
            <div
              className="paper-sheet-inner"
              style={{
                paddingTop: padTopPct,
                paddingBottom: padBottomPct,
                paddingLeft: padLeftPct,
                paddingRight: padRightPct,
              }}
            >
              <div className="paper-margin-guide">
                <div style={{ textAlign: 'center', marginBottom: '1.4em' }}>
                  <div style={{ fontSize: '1.8em', fontWeight: 500, lineHeight: 1.2 }}>
                    {tpl.title || project.title || 'Your title'}
                  </div>
                  {tpl.sub && <div style={{ fontSize: '1.15em', marginTop: '0.3em' }}>{tpl.sub}</div>}
                  {(tpl.degree || tpl.department || tpl.institution) && (
                    <div className="paper-mute" style={{ marginTop: '0.45em', fontSize: '0.9em' }}>
                      {[tpl.degree, tpl.department, tpl.institution].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <div style={{ marginTop: '0.8em' }}>{tpl.author || 'Author name'}</div>
                  <div className="paper-mute">
                    Version {tpl.version || '1.0'} · {TODAY_LABEL}
                  </div>
                </div>
                <div style={{ fontWeight: 600, fontSize: '1.2em', marginBottom: '0.4em' }}>1. Introduction</div>
                <div>
                  Students in rural schools lost routine when schools closed. The link between routine and motivation can be written as
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0.7em 0' }}>
                  <span style={{ width: '2.5em' }} />
                  <span style={{ flex: 1, textAlign: 'center' }} dangerouslySetInnerHTML={{ __html: renderMathML('M = \\frac{R}{S} + x^2', true) }} />
                  <span style={{ width: '2.5em', textAlign: 'right' }}>(1)</span>
                </div>
                <div className="paper-mute" style={{ textAlign: 'center', fontSize: '0.85em' }}>
                  Figure 1. Motivation by school.
                </div>
              </div>
            </div>
            <div style={pgPos}>{tpl.pgf === 'roman' ? 'ii' : '1'}</div>
          </div>
          <p className="subtle" style={{ marginTop: 8, marginBottom: 4 }}>
            Margins: Top {formatMargin(margins.top)}&quot; · Bottom {formatMargin(margins.bottom)}&quot; · Left {formatMargin(margins.left)}&quot; · Right {formatMargin(margins.right)}&quot;
          </p>
          <p className="tag" style={{ marginTop: 4 }}>
            Live page preview updates immediately and governs your DOCX export.
          </p>
        </div>
      </div>
    </div>
  );
}
