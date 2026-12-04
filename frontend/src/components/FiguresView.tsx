import { useState } from 'react';
import { api } from '../api/client';
import { computeFigureNumbers, renderMathML, type SectionDef } from '../lib/docEngine';
import type { Figure, ProjectDetail } from '../lib/types';

export default function FiguresView({
  detail,
  sections,
  textMap,
  onReload,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [kind, setKind] = useState<'figure' | 'table' | 'equation'>('figure');
  const [caption, setCaption] = useState('');
  const [secKey, setSecKey] = useState('findings');
  const [editingTableId, setEditingTableId] = useState<number | null>(null);
  const [colsText, setColsText] = useState('');
  const [rowsText, setRowsText] = useState('');

  const { project, figures } = detail;
  const figNums = computeFigureNumbers(sections, figures, project.template_json.num || 'doc');

  function mentions(refKey: string): number {
    let n = 0;
    Object.values(textMap).forEach((txt) => {
      n += (txt || '').split(`{{${refKey}}}`).length - 1;
      n += (txt || '').split(`[[${refKey}]]`).length - 1;
    });
    return n;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!caption.trim()) {
      toast('Add a caption or formula first');
      return;
    }
    await api.createFigure(project.id, {
      kind,
      section_key: secKey,
      caption: caption.trim(),
      data_json:
        kind === 'table'
          ? { cols: ['Group', 'n', 'Mean'], rows: [['Group A', '12', '3.4'], ['Group B', '12', '2.9']] }
          : {},
      order: figures.length + 1,
    });
    setCaption('');
    await onReload();
    toast(`${kind} added`);
  }

  async function move(fig: Figure, delta: number) {
    const sameSec = figures.filter((f) => f.section_key === fig.section_key);
    const idx = sameSec.findIndex((f) => f.id === fig.id);
    const target = sameSec[idx + delta];
    if (!target) return;
    await api.updateFigure(project.id, fig.id, { ...fig, order: target.order });
    await api.updateFigure(project.id, target.id, { ...target, order: fig.order });
    await onReload();
  }

  async function moveToFindings(fig: Figure) {
    await api.updateFigure(project.id, fig.id, { ...fig, section_key: 'findings' });
    await onReload();
    toast('Moved to Findings/Results');
  }

  function startEditTable(fig: Figure) {
    if (editingTableId === fig.id) {
      setEditingTableId(null);
      return;
    }
    const cols = fig.data_json?.cols || ['Group', 'n', 'Mean'];
    const rows = fig.data_json?.rows || [['A', '10', '3.1']];
    setColsText(cols.join(' | '));
    setRowsText(rows.map((r) => r.join(' | ')).join('\n'));
    setEditingTableId(fig.id);
  }

  async function saveTableData(fig: Figure) {
    const cols = colsText.split('|').map((s) => s.trim()).filter(Boolean);
    const rows = rowsText
      .split('\n')
      .map((line) => line.split('|').map((c) => c.trim()))
      .filter((r) => r.some(Boolean));
    await api.updateFigure(project.id, fig.id, { ...fig, data_json: { ...fig.data_json, cols, rows } });
    setEditingTableId(null);
    await onReload();
    toast('Table data saved');
  }

  const groups: Array<{ kind: Figure['kind']; title: string }> = [
    { kind: 'figure', title: 'List of figures' },
    { kind: 'table', title: 'List of tables' },
    { kind: 'equation', title: 'List of equations' },
  ];

  return (
    <div>
      <h1>Figures, tables &amp; equations</h1>
      <p className="hint">
        Add each object once. Numbers, in-text references <code>{'{{id}}'}</code>, placed blocks <code>{'[[id]]'}</code>, and lists update automatically when anything moves.
      </p>

      <div className="row" style={{ marginBottom: 10 }}>
        {(['figure', 'table', 'equation'] as const).map((k) => (
          <button
            key={k}
            type="button"
            className={kind === k ? 'b sm' : 'g sm'}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {k.charAt(0).toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>

      <form className="row" onSubmit={add} style={{ marginBottom: 10 }}>
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          aria-label="Caption or formula"
          placeholder={kind === 'equation' ? 'Formula, e.g. M = \\frac{R}{S} + x^2' : 'Caption'}
        />
        <select value={secKey} onChange={(e) => setSecKey(e.target.value)} aria-label="Section" style={{ flex: '0 1 200px' }}>
          {sections.map((s) => (
            <option key={s.key} value={s.key}>{s.title}</option>
          ))}
        </select>
        <button type="submit" className="b">Add</button>
      </form>

      {kind === 'equation' && caption.trim() && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="tag" style={{ marginBottom: 4 }}>Live MathML preview</div>
          <div dangerouslySetInnerHTML={{ __html: renderMathML(caption, true) }} />
        </div>
      )}

      {groups.map((g) => {
        const list: Figure[] = [];
        sections.forEach((s) => {
          figures.forEach((f) => {
            if (f.kind === g.kind && f.section_key === s.key) list.push(f);
          });
        });

        return (
          <div key={g.kind}>
            <div className="set">{g.title}</div>
            {list.length === 0 ? (
              <div className="tag">None yet.</div>
            ) : (
              list.map((f) => {
                const rkey = f.ref_key || `o${f.id}`;
                const secTitle = sections.find((s) => s.key === f.section_key)?.title || f.section_key;
                const mCount = mentions(rkey);
                const hygieneWarn = f.section_key === 'lit' && f.kind !== 'equation';
                return (
                  <div key={f.id}>
                    <div className="orow">
                      <div className="w">
                        <b>{figNums[rkey]}</b> ·{' '}
                        {f.kind === 'equation' ? (
                          <span dangerouslySetInnerHTML={{ __html: renderMathML(f.caption, false) }} />
                        ) : (
                          <span>{f.caption}</span>
                        )}
                        <div className="tag" style={{ marginTop: 2 }}>
                          {secTitle} · tag <code>{`{{${rkey}}}`}</code> · mentioned {mCount} time{mCount === 1 ? '' : 's'}
                          {hygieneWarn && <span style={{ color: 'var(--warn)' }}> · Usually belongs in Findings/Results</span>}
                        </div>
                      </div>
                      <div className="row">
                        {hygieneWarn && (
                          <button type="button" className="g sm" onClick={() => moveToFindings(f)}>
                            Move to Findings
                          </button>
                        )}
                        {f.kind === 'table' && (
                          <button type="button" className="g sm" onClick={() => startEditTable(f)}>
                            {editingTableId === f.id ? 'Close cells' : 'Edit cells'}
                          </button>
                        )}
                        <button type="button" className="g sm" onClick={() => move(f, -1)}>Up</button>
                        <button type="button" className="g sm" onClick={() => move(f, 1)}>Down</button>
                        <button
                          type="button"
                          className="g sm"
                          onClick={async () => {
                            await api.deleteFigure(project.id, f.id);
                            await onReload();
                            toast('Removed. Numbers updated.');
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {editingTableId === f.id && (
                      <div className="card" style={{ marginBottom: 12 }}>
                        <div className="field">
                          <label>Columns (separated by |)</label>
                          <input type="text" value={colsText} onChange={(e) => setColsText(e.target.value)} />
                        </div>
                        <div className="field">
                          <label>Rows (one per line, cells separated by |)</label>
                          <textarea className="plain" value={rowsText} onChange={(e) => setRowsText(e.target.value)} />
                        </div>
                        <button type="button" className="b sm" onClick={() => saveTableData(f)}>Save table</button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        );
      })}
    </div>
  );
}
