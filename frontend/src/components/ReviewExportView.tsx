import { useState } from 'react';
import {
  computeCiteOrder,
  computeFigureNumbers,
  computeOutline,
  formatCiteLabel,
  formatMargin,
  renderMathML,
  resolveMargins,
  type SectionDef,
} from '../lib/docEngine';
import type { ProjectDetail } from '../lib/types';
import AgentsHubView from './AgentsHubView';
import ContentsView from './ContentsView';
import FigureImage from './FigureImage';
import HistoryView from './HistoryView';
import ReviewView from './ReviewView';

export type ReviewTab = 'audit' | 'agents' | 'contents' | 'history';

export default function ReviewExportView({
  detail,
  sections,
  textMap,
  tab,
  setTab,
  onNavigate,
  onJump,
  onReload,
  onBeforeExportOrAudit,
  onExportDocx,
  onExportMd,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  tab: ReviewTab;
  setTab: (t: ReviewTab) => void;
  onNavigate: (view: string, secKey?: string) => void;
  onJump: (secKey: string, subKey: string | null) => void;
  onReload: () => Promise<void>;
  onBeforeExportOrAudit: () => Promise<void>;
  onExportDocx: () => Promise<void>;
  onExportMd: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [exporting, setExporting] = useState<'docx' | 'md' | null>(null);
  const [contentsMode, setContentsMode] = useState<'toc' | 'preview'>('toc');

  const { project, figures, references } = detail;
  const tpl = project.template_json;
  const margins = resolveMargins(tpl);
  const marginSummary = `Margins: T ${formatMargin(margins.top)}" · B ${formatMargin(margins.bottom)}" · L ${formatMargin(margins.left)}" · R ${formatMargin(margins.right)}"`;
  const figNums = computeFigureNumbers(sections, figures, tpl.num || 'doc');
  const outline = computeOutline(sections, textMap, tpl);
  const citeOrder = computeCiteOrder(sections, textMap);

  async function runExport(kind: 'docx' | 'md') {
    setExporting(kind);
    try {
      if (kind === 'docx') await onExportDocx();
      else await onExportMd();
    } finally {
      setExporting(null);
    }
  }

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

  function renderPreviewText(key: string, txt: string) {
    if (!txt.trim()) return <p className="tag">Nothing drafted in this section yet.</p>;
    return txt.split('\n').map((ln, ix) => {
      const h = /^(#{1,2})\s+(.+)$/.exec(ln);
      const b = /^\[\[(\w+)\]\]$/.exec(ln.trim());
      if (h) {
        const num = outline.headingMap[`${key}:${ix}`] || '';
        return (
          <div key={ix} style={{ fontWeight: 600, fontSize: '1.1em', margin: '0.85em 0 0.25em' }}>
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
          const rows = obj.data_json?.rows || [];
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
                            borderBottom: '1px solid var(--ink)',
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
          <div key={ix} style={{ margin: '1em 0', textAlign: 'center' }}>
            <FigureImage projectId={project.id} figure={obj} maxHeight={340} />
            <div style={{ fontSize: '0.85em', marginTop: '0.4em' }}>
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
          <h1>Review &amp; Export</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Audit manuscript consistency, inspect outline and versions, and export formatted Word or Markdown files.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="g sm"
            onClick={() => runExport('md')}
            disabled={exporting !== null}
          >
            {exporting === 'md' ? 'Exporting…' : 'Export .md'}
          </button>
          <button
            type="button"
            className="b sm"
            onClick={() => runExport('docx')}
            disabled={exporting !== null}
          >
            {exporting === 'docx' ? 'Exporting…' : 'Export .docx'}
          </button>
        </div>
      </div>

      <div className="seg" role="tablist" aria-label="Review & Export tabs" style={{ marginBottom: 20 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={`seg-btn${tab === 'audit' ? ' on' : ''}`}
          onClick={() => setTab('audit')}
        >
          Audit
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'agents'}
          className={`seg-btn${tab === 'agents' ? ' on' : ''}`}
          onClick={() => setTab('agents')}
        >
          Athena AI
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'contents'}
          className={`seg-btn${tab === 'contents' ? ' on' : ''}`}
          onClick={() => setTab('contents')}
        >
          Contents &amp; Preview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={`seg-btn${tab === 'history' ? ' on' : ''}`}
          onClick={() => setTab('history')}
        >
          History ({detail.versions.length})
        </button>
      </div>

      {tab === 'audit' && (
        <ReviewView
          embedded
          projectId={project.id}
          onBeforeAudit={onBeforeExportOrAudit}
          onNavigate={onNavigate}
        />
      )}

      {tab === 'agents' && (
        <AgentsHubView
          projectId={project.id}
          sections={sections}
          onBeforeRun={onBeforeExportOrAudit}
          onReload={onReload}
          toast={toast}
        />
      )}

      {tab === 'contents' && (
        <div>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div className="seg" role="tablist" aria-label="Contents or full preview">
              <button
                type="button"
                role="tab"
                aria-selected={contentsMode === 'toc'}
                className={`seg-btn${contentsMode === 'toc' ? ' on' : ''}`}
                onClick={() => setContentsMode('toc')}
              >
                Table of contents
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={contentsMode === 'preview'}
                className={`seg-btn${contentsMode === 'preview' ? ' on' : ''}`}
                onClick={() => setContentsMode('preview')}
              >
                Full manuscript preview
              </button>
            </div>
            <span className="badge" title="Active page margins">{marginSummary}</span>
          </div>

          {contentsMode === 'toc' ? (
            <ContentsView
              detail={detail}
              sections={sections}
              textMap={textMap}
              onJump={onJump}
            />
          ) : (
            <div
              className="diff manuscript-sheet"
              style={{
                whiteSpace: 'normal',
                fontFamily: 'var(--wf)',
                fontSize: 'var(--wsz)',
                lineHeight: 'var(--wlh)',
              }}
            >
              <div style={{ textAlign: 'center', marginBottom: '1.6em', paddingBottom: '1em', borderBottom: '1px solid var(--line)' }}>
                <div style={{ fontSize: '1.45em', fontWeight: 500 }}>{tpl.title || project.title}</div>
                {tpl.sub && <div className="tag" style={{ marginTop: 4 }}>{tpl.sub}</div>}
                {tpl.author && <div className="tag" style={{ marginTop: 6 }}>{tpl.author}</div>}
              </div>
              {sections.map((sec, idx) => (
                <section key={sec.key} style={{ marginBottom: '1.8em' }}>
                  <h2 style={{ fontSize: '1.25em', marginBottom: '0.5em' }}>
                    {idx + 1}. {sec.title}
                  </h2>
                  {sec.themes ? (
                    sec.themes.map((th, ti) => (
                      <div key={th.key} style={{ marginBottom: '1em' }}>
                        <div style={{ fontWeight: 600, marginBottom: '0.35em' }}>
                          {idx + 1}.{ti + 1} {th.title}
                        </div>
                        {renderPreviewText(`${sec.key}.${th.key}`, textMap[`${sec.key}.${th.key}`] || '')}
                      </div>
                    ))
                  ) : (
                    renderPreviewText(sec.key, textMap[sec.key] || '')
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <HistoryView
          embedded
          detail={detail}
          sections={sections}
          textMap={textMap}
          onReload={onReload}
          onBeforeSave={onBeforeExportOrAudit}
          toast={toast}
        />
      )}
    </div>
  );
}
