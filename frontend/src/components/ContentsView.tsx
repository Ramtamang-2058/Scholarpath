import { useState } from 'react';
import {
  computeFigureNumbers,
  computeOutline,
  renderMathML,
  type SectionDef,
} from '../lib/docEngine';
import type { Figure, ProjectDetail } from '../lib/types';

export default function ContentsView({
  detail,
  sections,
  textMap,
  onJump,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onJump: (secKey: string, subKey: string | null) => void;
}) {
  const [levels, setLevels] = useState(3);
  const tpl = detail.project.template_json;
  const outline = computeOutline(sections, textMap, tpl);
  const sortedFigures = [...detail.figures].sort((a, b) => (a.order - b.order) || (a.id - b.id));
  const figNums = computeFigureNumbers(sections, sortedFigures, tpl.num || 'doc');

  // Canonical order matching computeFigureNumbers: section-by-section, then orphaned
  const canonicalFigures: Figure[] = [];
  const assignedIds = new Set<number>();
  sections.forEach((sec) => {
    sortedFigures.forEach((f) => {
      if (f.section_key === sec.key || f.section_key.startsWith(`${sec.key}.`)) {
        assignedIds.add(f.id);
        canonicalFigures.push(f);
      }
    });
  });
  sortedFigures.forEach((f) => {
    if (!assignedIds.has(f.id)) {
      canonicalFigures.push(f);
    }
  });

  const figuresOnly = canonicalFigures.filter((f) => f.kind === 'figure');
  const tablesOnly = canonicalFigures.filter((f) => f.kind === 'table');
  const equationsOnly = canonicalFigures.filter((f) => f.kind === 'equation');

  function resolveJumpTarget(secKey: string): { secKey: string; subKey: string | null } | null {
    if (secKey.includes('.')) {
      const [parent, sub] = secKey.split('.', 2);
      if (sections.some((s) => s.key === parent)) {
        return { secKey: parent, subKey: sub || null };
      }
    }
    if (sections.some((s) => s.key === secKey)) {
      return { secKey, subKey: null };
    }
    return null;
  }

  function resolvePageEstimate(secKey: string): number {
    const parent = secKey.includes('.') ? secKey.split('.')[0] : secKey;
    return outline.sectionStartPages[parent] || outline.sectionStartPages[secKey] || 1;
  }

  function renderObjectRows(list: Figure[]) {
    if (list.length === 0) {
      return <div className="tag">None yet.</div>;
    }
    return list.map((f) => {
      const rkey = f.ref_key || `o${f.id}`;
      const target = resolveJumpTarget(f.section_key);
      const pageNum = resolvePageEstimate(f.section_key);
      const label = figNums[rkey] || f.kind;
      const content =
        f.kind === 'equation' ? (
          <span dangerouslySetInnerHTML={{ __html: renderMathML(f.caption, false) }} />
        ) : (
          <span>{f.caption}</span>
        );

      if (target) {
        return (
          <button
            key={f.id}
            type="button"
            className="tc"
            onClick={() => onJump(target.secKey, target.subKey)}
          >
            <span className="tn" style={{ width: 96 }}>{label}</span>
            <span className="tt">{content}</span>
            <span className="tp">p. ~{pageNum}</span>
          </button>
        );
      }
      return (
        <div key={f.id} className="tc">
          <span className="tn" style={{ width: 96 }}>{label}</span>
          <span className="tt">
            {content}{' '}
            <span className="badge warn" style={{ marginLeft: 6 }}>Unassigned section</span>
          </span>
          <span className="tp">p. ~{pageNum}</span>
        </div>
      );
    });
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ marginBottom: 4 }}>Table of contents</h2>
          <p className="tag" style={{ margin: 0 }}>
            Generated from your sections, themes, and <code>#</code> / <code>##</code> headings. Tap any item to jump to that section.
          </p>
        </div>
        <div className="row">
          <span className="tag">Levels:</span>
          <div className="seg" role="tablist" aria-label="Outline heading levels">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                role="tab"
                aria-selected={levels === n}
                className={`seg-btn${levels === n ? ' on' : ''}`}
                onClick={() => setLevels(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        {outline.entries
          .filter((e) => e.level <= levels)
          .map((e, i) => (
            <button
              key={i}
              type="button"
              className="tc"
              style={{ paddingLeft: 4 + (e.level - 1) * 20, fontWeight: e.level === 1 ? 600 : 400 }}
              onClick={() => onJump(e.secKey, e.subKey)}
            >
              <span className="tn">{e.num}</span>
              <span className="tt">{e.title}</span>
              <span className="tp">p. ~{e.page}</span>
            </button>
          ))}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="set" style={{ marginTop: 0 }}>List of figures</div>
        {renderObjectRows(figuresOnly)}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="set" style={{ marginTop: 0 }}>List of tables</div>
        {renderObjectRows(tablesOnly)}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="set" style={{ marginTop: 0 }}>List of equations</div>
        {renderObjectRows(equationsOnly)}
      </div>

      {tpl.pgf === 'roman' && (
        <p className="tag" style={{ marginTop: 12 }}>
          Front matter uses i, ii, iii; main body starts at 1 in exported DOCX.
        </p>
      )}
    </div>
  );
}
