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
            Research question, live manuscript progress, and your 10-step workflow roadmap.
          </p>
        </div>
        <div className="row">
          <button type="button" className="g" onClick={() => onNavigate('sources')}>
            Sources &amp; screening
          </button>
          <button type="button" className="b" onClick={() => onNavigate('write', 'intro')}>
            Write draft
          </button>
        </div>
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
