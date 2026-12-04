import { useState } from 'react';
import { api } from '../api/client';
import { FONT_STACKS, renderMathML, TEMPLATE_PRESETS } from '../lib/docEngine';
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

export default function TemplateView({
  project,
  onReload,
  toast,
}: {
  project: Project;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [tpl, setTpl] = useState<TemplateConfig>(project.template_json);
  const [saving, setSaving] = useState(false);

  async function commit(next: TemplateConfig) {
    setTpl(next);
    setSaving(true);
    try {
      await api.updateProject(project.id, { template_json: next });
      await onReload();
    } finally {
      setSaving(false);
    }
  }

  function setField<K extends keyof TemplateConfig>(k: K, v: TemplateConfig[K], markCustom = true) {
    const next = { ...tpl, [k]: v, name: markCustom ? 'Custom' : tpl.name };
    commit(next);
  }

  function applyPreset(name: string) {
    const p = TEMPLATE_PRESETS[name];
    if (!p) return;
    commit({ ...tpl, ...p, name });
    toast(`Applied ${name} preset`);
  }

  const m = parseFloat(tpl.margin || '1.25');
  const pgPos: React.CSSProperties = {
    position: 'absolute',
    top: tpl.pgp === 'tr' ? '3%' : undefined,
    bottom: tpl.pgp === 'tr' ? undefined : '3%',
    left: 0,
    right: 0,
    padding: '0 7%',
    textAlign: tpl.pgp === 'bc' ? 'center' : 'right',
    fontSize: '0.8em',
    color: '#555',
  };

  return (
    <div>
      <div className="top">
        <div>
          <h1>Template</h1>
          <p className="hint">
            One master template controls typography, spacing, margins, numbering, tables, and title block for the writing space and DOCX export.
          </p>
        </div>
        {saving && <span className="tag">Saving…</span>}
      </div>

      <div className="tpl">
        <div>
          <label className="f" style={{ marginTop: 0 }}>Start from</label>
          <div className="row">
            {Object.keys(TEMPLATE_PRESETS).map((n) => (
              <button
                key={n}
                type="button"
                className={tpl.name === n ? 'b sm' : 'g sm'}
                aria-pressed={tpl.name === n}
                onClick={() => applyPreset(n)}
              >
                {n}
              </button>
            ))}
          </div>

          <label className="f" htmlFor="tpl-title">Title</label>
          <input id="tpl-title" type="text" value={tpl.title} onChange={(e) => setTpl({ ...tpl, title: e.target.value })} onBlur={() => commit(tpl)} style={{ width: '100%' }} />

          <label className="f" htmlFor="tpl-sub">Subtitle</label>
          <input id="tpl-sub" type="text" value={tpl.sub} placeholder="Optional" onChange={(e) => setTpl({ ...tpl, sub: e.target.value })} onBlur={() => commit(tpl)} style={{ width: '100%' }} />

          <label className="f" htmlFor="tpl-author">Author</label>
          <input id="tpl-author" type="text" value={tpl.author} placeholder="Your name" onChange={(e) => setTpl({ ...tpl, author: e.target.value })} onBlur={() => commit(tpl)} style={{ width: '100%' }} />

          <label className="f" htmlFor="tpl-ver">Version</label>
          <input id="tpl-ver" type="text" value={tpl.version} onChange={(e) => setTpl({ ...tpl, version: e.target.value })} onBlur={() => commit(tpl)} style={{ width: '100%' }} />

          <label className="f">Font</label>
          <div className="row">
            {Object.keys(FONT_STACKS).map((f) => (
              <button key={f} type="button" className={tpl.font === f ? 'b sm' : 'g sm'} onClick={() => setField('font', f)}>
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
          <div className="row">
            {[['1.15', 'Single'], ['1.5', '1.5 lines'], ['2', 'Double']].map(([v, l]) => (
              <button key={v} type="button" className={tpl.lh === v ? 'b sm' : 'g sm'} onClick={() => setField('lh', v)}>
                {l}
              </button>
            ))}
          </div>

          <label className="f">Margins</label>
          <div className="row">
            {[['1', 'Narrow'], ['1.25', 'Normal'], ['1.5', 'Wide']].map(([v, l]) => (
              <button key={v} type="button" className={tpl.margin === v ? 'b sm' : 'g sm'} onClick={() => setField('margin', v)}>
                {l}
              </button>
            ))}
          </div>

          <label className="f">Paragraph spacing</label>
          <div className="row">
            {[['0', 'None'], ['6', 'Small'], ['12', 'Large']].map(([v, l]) => (
              <button key={v} type="button" className={tpl.ps === v ? 'b sm' : 'g sm'} onClick={() => setField('ps', v)}>
                {l}
              </button>
            ))}
          </div>

          <label className="f">Figure and table numbers</label>
          <div className="row">
            <button type="button" className={tpl.num === 'doc' ? 'b sm' : 'g sm'} onClick={() => setField('num', 'doc')}>
              Continuous: 1, 2, 3
            </button>
            <button type="button" className={tpl.num === 'chap' ? 'b sm' : 'g sm'} onClick={() => setField('num', 'chap')}>
              By chapter: 2.1, 2.2
            </button>
          </div>

          <label className="f">Table style</label>
          <div className="row">
            {(['academic', 'grid', 'minimal'] as const).map((tb) => (
              <button key={tb} type="button" className={tpl.tb === tb ? 'b sm' : 'g sm'} onClick={() => setField('tb', tb)}>
                {tb.charAt(0).toUpperCase() + tb.slice(1)}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 10 }}>
            <TablePreview style={tpl.tb} />
          </div>

          <label className="f">Page numbers</label>
          <div className="row">
            <button type="button" className={tpl.pgf === 'roman' ? 'b sm' : 'g sm'} onClick={() => setField('pgf', 'roman')}>
              i, ii for front matter, then 1, 2
            </button>
            <button type="button" className={tpl.pgf === 'arabic' ? 'b sm' : 'g sm'} onClick={() => setField('pgf', 'arabic')}>
              1, 2, 3 throughout
            </button>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className={tpl.pgp === 'bc' ? 'b sm' : 'g sm'} onClick={() => setField('pgp', 'bc')}>
              Bottom centre
            </button>
            <button type="button" className={tpl.pgp === 'br' ? 'b sm' : 'g sm'} onClick={() => setField('pgp', 'br')}>
              Bottom right
            </button>
            <button type="button" className={tpl.pgp === 'tr' ? 'b sm' : 'g sm'} onClick={() => setField('pgp', 'tr')}>
              Top right
            </button>
          </div>
        </div>

        <div>
          <div
            style={{
              background: '#fff',
              color: '#111',
              border: '1px solid var(--line)',
              borderRadius: 4,
              aspectRatio: '1 / 1.35',
              position: 'relative',
              padding: `${m * 8}% ${m * 7}%`,
              fontFamily: FONT_STACKS[tpl.font] || FONT_STACKS.Newsreader,
              fontSize: `${tpl.size * 0.78}px`,
              lineHeight: parseFloat(tpl.lh || '1.5'),
              overflow: 'hidden',
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '1.4em' }}>
              <div style={{ fontSize: '1.8em', fontWeight: 500, lineHeight: 1.2 }}>
                {tpl.title || project.title || 'Your title'}
              </div>
              {tpl.sub && <div style={{ fontSize: '1.15em', marginTop: '0.3em' }}>{tpl.sub}</div>}
              <div style={{ marginTop: '0.8em' }}>{tpl.author || 'Author name'}</div>
              <div style={{ color: '#555' }}>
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
            <div style={{ textAlign: 'center', fontSize: '0.85em', color: '#444' }}>
              Figure 1. Motivation by school.
            </div>
            <div style={pgPos}>{tpl.pgf === 'roman' ? 'ii' : '1'}</div>
          </div>
          <p className="tag" style={{ marginTop: 10 }}>
            Live page preview updates immediately and governs your DOCX export.
          </p>
        </div>
      </div>
    </div>
  );
}
