import { useState } from 'react';
import { computeFigureNumbers, computeOutline, type SectionDef } from '../lib/docEngine';
import type { ProjectDetail } from '../lib/types';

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
  const figNums = computeFigureNumbers(sections, detail.figures, tpl.num || 'doc');

  const figuresOnly = detail.figures.filter((f) => f.kind === 'figure');
  const tablesOnly = detail.figures.filter((f) => f.kind === 'table');

  return (
    <div>
      <h1>Contents</h1>
      <p className="hint">
        Generated automatically from your sections, themes, and <code>#</code> / <code>##</code> headings. Page numbers are estimates; DOCX export computes exact pages.
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        <span className="tag">Levels shown:</span>
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            className={levels === n ? 'b sm' : 'g sm'}
            aria-pressed={levels === n}
            onClick={() => setLevels(n)}
          >
            {n}
          </button>
        ))}
      </div>

      <div>
        {outline.entries
          .filter((e) => e.level <= levels)
          .map((e, i) => (
            <button
              key={i}
              type="button"
              className="tc"
              style={{ paddingLeft: (e.level - 1) * 22, fontWeight: e.level === 1 ? 600 : 400 }}
              onClick={() => onJump(e.secKey, e.subKey)}
            >
              <span className="tn">{e.num}</span>
              <span className="tt">{e.title}</span>
              <span className="tp">p. ~{e.page}</span>
            </button>
          ))}
      </div>

      <div className="set">List of figures</div>
      {figuresOnly.length === 0 ? (
        <div className="tag">None yet.</div>
      ) : (
        figuresOnly.map((f) => (
          <div key={f.id} className="tc">
            <span className="tn" style={{ width: 90 }}>{figNums[f.ref_key || `o${f.id}`]}</span>
            <span className="tt">{f.caption}</span>
            <span className="tp">p. ~{outline.sectionStartPages[f.section_key] || 1}</span>
          </div>
        ))
      )}

      <div className="set">List of tables</div>
      {tablesOnly.length === 0 ? (
        <div className="tag">None yet.</div>
      ) : (
        tablesOnly.map((f) => (
          <div key={f.id} className="tc">
            <span className="tn" style={{ width: 90 }}>{figNums[f.ref_key || `o${f.id}`]}</span>
            <span className="tt">{f.caption}</span>
            <span className="tp">p. ~{outline.sectionStartPages[f.section_key] || 1}</span>
          </div>
        ))
      )}

      <p className="tag" style={{ marginTop: 18 }}>
        Tap any entry above to jump straight to that section.
        {tpl.pgf === 'roman' ? ' Front matter uses i, ii, iii; main body starts at 1.' : ''}
      </p>
    </div>
  );
}
