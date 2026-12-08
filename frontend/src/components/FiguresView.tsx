import { useState } from 'react';
import { api } from '../api/client';
import { computeFigureNumbers, renderMathML, type SectionDef } from '../lib/docEngine';
import type { Figure, ProjectDetail } from '../lib/types';
import FigureImage from './FigureImage';
import TableFigureModal from './TableFigureModal';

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
  const [modalConfig, setModalConfig] = useState<{
    mode: 'create' | 'edit';
    initialKind?: 'figure' | 'table' | 'equation';
    figure?: Figure | null;
  } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { project, figures } = detail;
  const sortedFigures = [...figures].sort((a, b) => (a.order - b.order) || (a.id - b.id));
  const figNums = computeFigureNumbers(sections, sortedFigures, project.template_json.num || 'doc');
  const defaultSecKey = sections.find((s) => s.key === 'findings')?.key || sections[0]?.key || 'intro';

  function mentions(refKey: string): number {
    let n = 0;
    Object.values(textMap).forEach((txt) => {
      n += (txt || '').split(`{{${refKey}}}`).length - 1;
      n += (txt || '').split(`[[${refKey}]]`).length - 1;
    });
    return n;
  }

  function findSectionForFigure(secKey: string): SectionDef | undefined {
    return sections.find((s) => secKey === s.key || secKey.startsWith(`${s.key}.`));
  }

  function normalizeGroupSectionKey(secKey: string): string {
    const matched = findSectionForFigure(secKey);
    return matched ? matched.key : secKey;
  }

  function getGroupForFigure(fig: Figure): Figure[] {
    const targetGroupKey = normalizeGroupSectionKey(fig.section_key);
    return sortedFigures.filter(
      (f) => f.kind === fig.kind && normalizeGroupSectionKey(f.section_key) === targetGroupKey,
    );
  }

  async function move(fig: Figure, delta: -1 | 1) {
    const group = getGroupForFigure(fig);
    const idx = group.findIndex((f) => f.id === fig.id);
    const target = group[idx + delta];
    if (!target) return;

    const orderedIds = sortedFigures.map((f) => f.id);
    const posA = orderedIds.indexOf(fig.id);
    const posB = orderedIds.indexOf(target.id);
    if (posA < 0 || posB < 0) return;
    [orderedIds[posA], orderedIds[posB]] = [orderedIds[posB], orderedIds[posA]];

    setBusyId(fig.id);
    try {
      await api.reorderFigures(project.id, orderedIds);
      await onReload();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Reorder failed');
    } finally {
      setBusyId(null);
    }
  }

  async function moveToFindings(fig: Figure) {
    setBusyId(fig.id);
    try {
      await api.updateFigure(project.id, fig.id, {
        ref_key: fig.ref_key,
        kind: fig.kind,
        section_key: 'findings',
        caption: fig.caption,
        data_json: fig.data_json,
        order: fig.order,
      });
      await onReload();
      toast('Moved to Findings/Results');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not move item');
    } finally {
      setBusyId(null);
    }
  }

  async function removeFigure(fig: Figure) {
    setBusyId(fig.id);
    try {
      await api.deleteFigure(project.id, fig.id);
      await onReload();
      toast('Removed. Numbers updated.');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not remove item');
    } finally {
      setBusyId(null);
    }
  }

  const assignedIds = new Set<number>();
  const matchedByKind: Record<Figure['kind'], Figure[]> = {
    figure: [],
    table: [],
    equation: [],
  };

  sections.forEach((s) => {
    sortedFigures.forEach((f) => {
      if (f.section_key === s.key || f.section_key.startsWith(`${s.key}.`)) {
        assignedIds.add(f.id);
        matchedByKind[f.kind].push(f);
      }
    });
  });

  const orphanedFigures = sortedFigures.filter((f) => !assignedIds.has(f.id));

  const groups: Array<{ kind: Figure['kind']; title: string }> = [
    { kind: 'figure', title: 'List of figures' },
    { kind: 'table', title: 'List of tables' },
    { kind: 'equation', title: 'List of equations' },
  ];

  function renderFigureRow(f: Figure, isOrphaned = false) {
    const rkey = f.ref_key || `o${f.id}`;
    const matchedSec = findSectionForFigure(f.section_key);
    const secTitle = matchedSec ? matchedSec.title : `Other / Unassigned (${f.section_key})`;
    const mCount = mentions(rkey);
    const hygieneWarn =
      (f.section_key === 'lit' || f.section_key.startsWith('lit.')) && f.kind !== 'equation';
    const sameGroup = getGroupForFigure(f);
    const groupIdx = sameGroup.findIndex((item) => item.id === f.id);
    const isBusy = busyId === f.id;
    const tableCols = f.data_json?.cols || [];
    const tableRows = f.data_json?.rows || [];

    return (
      <div key={f.id} className="orow" style={{ alignItems: 'center' }}>
        {f.kind === 'figure' && (
          <div style={{ width: 88, flexShrink: 0 }}>
            <FigureImage
              projectId={project.id}
              figure={f}
              maxHeight={64}
              placeholderLabel="No image"
              style={{ padding: '10px 6px', fontSize: 11.5 }}
            />
          </div>
        )}

        <div className="w">
          <div>
            <strong>{figNums[rkey] || f.kind}</strong> ·{' '}
            {f.kind === 'equation' ? (
              <span dangerouslySetInnerHTML={{ __html: renderMathML(f.caption, false) }} />
            ) : (
              <span>{f.caption}</span>
            )}
          </div>
          {f.kind === 'table' && (
            <div className="subtle" style={{ marginTop: 2 }}>
              {tableCols.length} col{tableCols.length === 1 ? '' : 's'} × {tableRows.length} row
              {tableRows.length === 1 ? '' : 's'}
              {tableCols.length > 0 ? ` · ${tableCols.slice(0, 4).join(' | ')}` : ''}
            </div>
          )}
          <div className="tag" style={{ marginTop: 2 }}>
            {isOrphaned ? <span className="badge warn">{secTitle}</span> : secTitle} · tag{' '}
            <code>{`{{${rkey}}}`}</code> · mentioned {mCount} time{mCount === 1 ? '' : 's'}
            {hygieneWarn && (
              <span style={{ color: 'var(--warn)' }}> · Usually belongs in Findings/Results</span>
            )}
          </div>
        </div>

        <div className="row">
          {hygieneWarn && (
            <button
              type="button"
              className="g sm"
              disabled={isBusy}
              onClick={() => void moveToFindings(f)}
            >
              Move to Findings
            </button>
          )}
          <button
            type="button"
            className="g sm"
            disabled={isBusy}
            onClick={() => setModalConfig({ mode: 'edit', figure: f })}
          >
            Edit
          </button>
          <button
            type="button"
            className="g sm"
            disabled={isBusy || groupIdx <= 0}
            onClick={() => void move(f, -1)}
          >
            Up
          </button>
          <button
            type="button"
            className="g sm"
            disabled={isBusy || groupIdx < 0 || groupIdx >= sameGroup.length - 1}
            onClick={() => void move(f, 1)}
          >
            Down
          </button>
          <button
            type="button"
            className="g sm danger"
            disabled={isBusy}
            onClick={() => void removeFigure(f)}
          >
            Remove
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>Tables &amp; Figures</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Create figures, tables, and equations once. Captions, numbering, previews, and exports stay synchronized automatically.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="b sm"
            onClick={() => setModalConfig({ mode: 'create', initialKind: 'figure' })}
          >
            + Add Figure
          </button>
          <button
            type="button"
            className="b sm"
            onClick={() => setModalConfig({ mode: 'create', initialKind: 'table' })}
          >
            + Add Table
          </button>
          <button
            type="button"
            className="g sm"
            onClick={() => setModalConfig({ mode: 'create', initialKind: 'equation' })}
          >
            + Add Equation
          </button>
        </div>
      </div>

      {groups.map((g) => {
        const list = matchedByKind[g.kind];
        return (
          <div key={g.kind} className="card" style={{ marginBottom: 16 }}>
            <div className="set" style={{ marginTop: 0 }}>{g.title}</div>
            {list.length === 0 ? (
              <div className="tag">None yet.</div>
            ) : (
              list.map((f) => renderFigureRow(f, false))
            )}
          </div>
        );
      })}

      {orphanedFigures.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="set" style={{ marginTop: 0 }}>Other / Unassigned</div>
          <p className="tag" style={{ marginTop: 0 }}>
            These items are assigned to a section not in the current document structure. Edit them to assign a section.
          </p>
          {orphanedFigures.map((f) => renderFigureRow(f, true))}
        </div>
      )}

      {modalConfig && (
        <TableFigureModal
          projectId={project.id}
          sections={sections}
          figure={modalConfig.mode === 'edit' ? modalConfig.figure : null}
          initialKind={modalConfig.initialKind}
          defaultSectionKey={defaultSecKey}
          allowInsertIntoSection={false}
          onReload={onReload}
          toast={toast}
          onClose={() => setModalConfig(null)}
        />
      )}
    </div>
  );
}
