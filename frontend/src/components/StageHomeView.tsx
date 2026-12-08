import { useState } from 'react';
import { api } from '../api/client';
import { type SectionDef, wordCount } from '../lib/docEngine';
import type { ProjectDetail } from '../lib/types';

export default function StageHomeView({
  detail,
  sections,
  textMap,
  onReload,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onReload: () => Promise<void>;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [promoteTarget, setPromoteTarget] = useState<'thesis' | 'research_paper' | 'manuscript'>('thesis');
  const [promoting, setPromoting] = useState(false);
  const [newSecTitle, setNewSecTitle] = useState('');
  const [showAddSec, setShowAddSec] = useState(false);

  const isProposal = project.doc_type === 'proposal';
  const activeFiles = detail.files.filter((f) => f.status === 'active').length;
  const mapNodes = project.concept_map_json?.nodes?.length || 0;

  function wordsFor(sec: SectionDef): number {
    if (sec.themes) {
      return sec.themes.reduce((acc, t) => acc + wordCount(textMap[`${sec.key}.${t.key}`] || ''), 0);
    }
    return wordCount(textMap[sec.key] || '');
  }

  async function promote() {
    setPromoting(true);
    try {
      await api.promoteProject(project.id, promoteTarget);
      await onReload();
      toast(`Proposal unlocked as ${promoteTarget.replace('_', ' ')} — Introduction context carried over`);
    } finally {
      setPromoting(false);
    }
  }

  async function addCustomSection(e: React.FormEvent) {
    e.preventDefault();
    const title = newSecTitle.trim();
    if (!title) return;
    const key = `sec_${Date.now().toString(36).slice(-5)}`;
    const next = [...(project.custom_sections_json || []), { key, title }];
    await api.updateProject(project.id, { custom_sections_json: next });
    setNewSecTitle('');
    setShowAddSec(false);
    await onReload();
    toast(`Added section "${title}"`);
    onNavigate('write', key);
  }

  return (
    <div>
      <div className="top">
        <div>
          <div className="badge" style={{ marginBottom: 8 }}>
            {isProposal ? 'Stage 1 · Proposal Studio' : `Stage 2 · ${project.doc_type.replace('_', ' ')} Studio`}
          </div>
          <h1>{project.title}</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            {project.topic || 'Open one focused room at a time. When you finish a room, close it and step into the next.'}
          </p>
        </div>
        <button type="button" className="g sm" onClick={() => setShowAddSec(!showAddSec)}>
          + Add section
        </button>
      </div>

      {showAddSec && (
        <form className="card row" onSubmit={addCustomSection} style={{ marginBottom: 18 }}>
          <input
            type="text"
            value={newSecTitle}
            onChange={(e) => setNewSecTitle(e.target.value)}
            placeholder="New section title (e.g. Ethical Reflections, Case Context)…"
            aria-label="New section title"
          />
          <button type="submit" className="b sm">Create &amp; open</button>
          <button type="button" className="g sm" onClick={() => setShowAddSec(false)}>Cancel</button>
        </form>
      )}

      {isProposal ? (
        <>
          <div className="room-grid" style={{ marginBottom: 20 }}>
            <div className="card room-card">
              <div className="subtle">Room A · Think &amp; Connect</div>
              <h2>Discussion &amp; Mindmap</h2>
              <p className="tag">
                Talk through your proposal idea, scan initial papers, and see Yes/No mindmap links ({mapNodes} node{mapNodes === 1 ? '' : 's'}).
              </p>
              <button type="button" className="b sm" onClick={() => onNavigate('playground')}>
                Open Mindmap &amp; Playground
              </button>
            </div>

            {sections.map((s, idx) => {
              const wc = wordsFor(s);
              return (
                <div key={s.key} className="card room-card">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="subtle">Proposal {idx + 1}</span>
                    <span className={`badge ${wc > 0 ? 'ok' : ''}`}>{wc > 0 ? `${wc} words` : 'Not started'}</span>
                  </div>
                  <h2>{s.title}</h2>
                  <p className="tag">{s.hint}</p>
                  <button type="button" className={wc > 0 ? 'g sm' : 'b sm'} onClick={() => onNavigate('write', s.key)}>
                    {wc > 0 ? 'Continue writing' : 'Open section'}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="okbox" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div>
              <strong>Finished your Proposal?</strong> Unlock your full study workspace (Introduction with Proposal carry-over, Literature Upload, Data &amp; Analysis Lab, Methodology, and Export) while keeping this exact project.
            </div>
            <div className="row">
              <select
                value={promoteTarget}
                onChange={(e) => setPromoteTarget(e.target.value as typeof promoteTarget)}
                aria-label="Choose full study type"
                style={{ width: 175, minHeight: 36 }}
              >
                <option value="thesis">Thesis / Dissertation</option>
                <option value="research_paper">Research paper</option>
                <option value="manuscript">Journal manuscript</option>
              </select>
              <button type="button" className="b sm" onClick={promote} disabled={promoting}>
                {promoting ? 'Unlocking…' : 'Unlock full study →'}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="room-grid">
          <div className="card room-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="subtle">Room 1 · Concept &amp; Discuss</span>
              <span className="badge">{mapNodes} nodes</span>
            </div>
            <h2>Discussion &amp; Mindmap</h2>
            <p className="tag">
              Discuss your angle and view a Yes/No Mindmap generated from your scanned papers.
            </p>
            <button type="button" className="g sm" onClick={() => onNavigate('playground')}>
              Open Mindmap
            </button>
          </div>

          <div className="card room-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="subtle">Room 2 · Research Data</span>
              <span className="badge">{activeFiles} source{activeFiles === 1 ? '' : 's'}</span>
            </div>
            <h2>Data &amp; Analysis Lab</h2>
            <p className="tag">
              Clean datasets, run Excel/SPSS formulas &amp; correlations, generate PNG chart figures, and code qualitative themes.
            </p>
            <button type="button" className="g sm" onClick={() => onNavigate('data')}>
              Open Data Lab
            </button>
          </div>

          {sections.map((s, idx) => {
            const wc = wordsFor(s);
            const hasProposalBrief = s.key === 'intro' && Boolean(detail.section_states['intro']?.brief_text);
            return (
              <div key={s.key} className="card room-card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="subtle">Section {idx + 1}</span>
                  <div className="row">
                    {hasProposalBrief && <span className="badge ok">Proposal linked</span>}
                    <span className={`badge ${wc > 0 ? 'ok' : ''}`}>{wc > 0 ? `${wc} words` : 'Empty'}</span>
                  </div>
                </div>
                <h2>{s.title}</h2>
                <p className="tag">{s.hint}</p>
                <button type="button" className={wc > 0 ? 'g sm' : 'b sm'} onClick={() => onNavigate('write', s.key)}>
                  {wc > 0 ? 'Open & continue' : 'Open section'}
                </button>
              </div>
            );
          })}

          <div className="card room-card">
            <div className="subtle">Finish · Template &amp; Agents</div>
            <h2>University Template &amp; Export</h2>
            <p className="tag">
              Upload your college/university .docx template, run the 5-agent audit, and export Word or Markdown.
            </p>
            <div className="row">
              <button type="button" className="g sm" onClick={() => onNavigate('settings')}>
                University Template
              </button>
              <button type="button" className="b sm" onClick={() => onNavigate('review')}>
                Review &amp; Export
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
