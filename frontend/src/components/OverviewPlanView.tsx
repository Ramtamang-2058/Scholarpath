import { useState } from 'react';
import { api } from '../api/client';
import { type SectionDef, wordCount } from '../lib/docEngine';
import type { PlanStep, ProjectDetail } from '../lib/types';

export default function OverviewPlanView({
  detail,
  sections,
  textMap,
  onReload,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap?: Record<string, string>;
  onReload: () => Promise<void>;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [topic, setTopic] = useState(project.topic || '');
  const [prevPropTopic, setPrevPropTopic] = useState(project.topic || '');
  const [saving, setSaving] = useState(false);
  const [promoteTarget, setPromoteTarget] = useState<'thesis' | 'research_paper' | 'manuscript'>('thesis');
  const [promoting, setPromoting] = useState(false);

  const stages: Array<{ id: ProjectDetail['project']['stage']; label: string }> = [
    { id: 'proposal', label: '1. Proposal' },
    { id: 'concept', label: '2. Concept & Sources' },
    { id: 'drafting', label: '3. Drafting' },
    { id: 'final', label: '4. Final Manuscript' },
  ];
  const currentStage = project.stage || (project.doc_type === 'proposal' ? 'proposal' : 'drafting');

  async function setStage(stage: ProjectDetail['project']['stage']) {
    await api.updateProject(project.id, { stage });
    await onReload();
    toast(`Stage updated to ${stage}`);
  }

  async function promote() {
    setPromoting(true);
    try {
      await api.promoteProject(project.id, promoteTarget);
      await onReload();
      toast(`Promoted proposal to ${promoteTarget.replace('_', ' ')}`);
    } finally {
      setPromoting(false);
    }
  }

  if ((project.topic || '') !== prevPropTopic) {
    setPrevPropTopic(project.topic || '');
    setTopic(project.topic || '');
  }

  const totalWords = sections.reduce((acc, s) => {
    if (s.themes) {
      return acc + s.themes.reduce((tAcc, th) => {
        const k = `${s.key}.${th.key}`;
        const txt = textMap ? textMap[k] : detail.sections.find((sec) => sec.key === k)?.text_plain;
        return tAcc + wordCount(txt || '');
      }, 0);
    }
    const txt = textMap ? textMap[s.key] : detail.sections.find((sec) => sec.key === s.key)?.text_plain;
    return acc + wordCount(txt || '');
  }, 0);

  const draftedSections = sections.filter((s) => {
    if (s.themes) {
      return s.themes.some((th) => {
        const k = `${s.key}.${th.key}`;
        const txt = textMap ? textMap[k] : detail.sections.find((sec) => sec.key === k)?.text_plain;
        return wordCount(txt || '') > 0;
      });
    }
    const txt = textMap ? textMap[s.key] : detail.sections.find((sec) => sec.key === s.key)?.text_plain;
    return wordCount(txt || '') > 0;
  }).length;

  const activeFiles = detail.files.filter((f) => f.status === 'active').length;
  const plan: PlanStep[] = project.plan_json || [];
  const doneSteps = plan.filter((s) => s.status === 'done').length;

  async function saveTopic() {
    setSaving(true);
    try {
      await api.updateProject(project.id, { topic });
      await onReload();
      toast('Research topic updated');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStep(stepNum: number) {
    const nextPlan = plan.map((s) =>
      s.step === stepNum ? { ...s, status: s.status === 'done' ? 'pending' : 'done' } : s,
    ) as PlanStep[];
    await api.updateProject(project.id, { plan_json: nextPlan });
    await onReload();
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>Plan</h1>
          <p className="hint">
            Track your study from proposal through concept mapping, drafting, and final export.
          </p>
        </div>
        <div className="row">
          <button type="button" className="g" onClick={() => onNavigate('playground')}>
            Playground &amp; Map
          </button>
          <button type="button" className="g" onClick={() => onNavigate('sources')}>
            Sources &amp; screening
          </button>
          <button type="button" className="b" onClick={() => onNavigate('write', sections[0]?.key || 'intro')}>
            Write draft
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <strong style={{ fontSize: 13.5 }}>Research stage</strong>
          <span className="subtle">Click a stage to track where this project stands</span>
        </div>
        <div className="stage-bar">
          {stages.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`stage-pill${currentStage === st.id ? ' on' : ''}`}
              onClick={() => void setStage(st.id)}
            >
              {st.label}
            </button>
          ))}
        </div>

        {project.doc_type === 'proposal' && (
          <div className="note-bar" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Proposal mode active.</strong> Ready to expand into your full study? Promoting preserves all written text, concept maps, sources, and references.
            </div>
            <div className="row">
              <select
                value={promoteTarget}
                onChange={(e) => setPromoteTarget(e.target.value as typeof promoteTarget)}
                aria-label="Promote proposal target type"
                style={{ width: 170, minHeight: 36 }}
              >
                <option value="thesis">Thesis / Dissertation</option>
                <option value="research_paper">Research paper</option>
                <option value="manuscript">Journal manuscript</option>
              </select>
              <button type="button" className="b sm" onClick={promote} disabled={promoting}>
                {promoting ? 'Promoting…' : 'Promote proposal'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="stat-grid">
        <div className="card">
          <div className="tag">Drafted words</div>
          <div className="stat-val">{totalWords.toLocaleString()}</div>
          <div className="subtle" style={{ marginTop: 2 }}>{draftedSections} of {sections.length} sections started</div>
        </div>
        <div className="card">
          <div className="tag">Plan progress</div>
          <div className="stat-val">{doneSteps} / {plan.length}</div>
          <div className="subtle" style={{ marginTop: 2 }}>Milestones completed</div>
        </div>
        <div className="card">
          <div className="tag">Active sources</div>
          <div className="stat-val">{activeFiles}</div>
          <div className="subtle" style={{ marginTop: 2 }}>Indexed for AI grounding</div>
        </div>
        <div className="card">
          <div className="tag">Objects &amp; citations</div>
          <div className="stat-val">{detail.figures.length} · {detail.references.length}</div>
          <div className="subtle" style={{ marginTop: 2 }}>{detail.figures.length} tables/figs · {detail.references.length} refs</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 22 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="proj-topic">Core research question / topic</label>
          <div className="row">
            <input
              id="proj-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="State your research question or thesis aim"
            />
            <button type="button" className="g" onClick={saveTopic} disabled={saving}>
              {saving ? 'Saving…' : 'Update topic'}
            </button>
          </div>
        </div>
      </div>

      <h2>10-step research plan</h2>
      <p className="tag" style={{ marginBottom: 12 }}>
        Track your progress from literature framing through final audit.
      </p>
      <div className="card" style={{ padding: '4px 18px' }}>
        {plan.map((st) => (
          <div key={st.step} className="orow">
            <div className="w">
              <div style={{ fontWeight: 600 }}>
                <span className={`badge ${st.status === 'done' ? 'ok' : ''}`} style={{ marginRight: 8 }}>
                  {st.status === 'done' ? 'Done' : `Step ${st.step}`}
                </span>
                {st.title}
              </div>
              <div className="tag" style={{ marginTop: 3 }}>{st.ai_role}</div>
            </div>
            <button type="button" className={st.status === 'done' ? 'g sm' : 'b sm'} onClick={() => toggleStep(st.step)}>
              {st.status === 'done' ? 'Reopen' : 'Mark done'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
