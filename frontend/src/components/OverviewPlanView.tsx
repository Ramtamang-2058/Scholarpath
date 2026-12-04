import { useState } from 'react';
import { api } from '../api/client';
import type { SectionDef } from '../lib/docEngine';
import type { PlanStep, ProjectDetail } from '../lib/types';

export default function OverviewPlanView({
  detail,
  sections,
  onReload,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  onReload: () => Promise<void>;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [topic, setTopic] = useState(project.topic || '');
  const [saving, setSaving] = useState(false);

  const totalWords = detail.sections.reduce((acc, s) => acc + (s.word_count || 0), 0);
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
          <h1>Project plan &amp; hygiene</h1>
          <p className="hint">
            Your 10-step research roadmap, live progress metrics, and section boundaries.
          </p>
        </div>
        <div className="row">
          <button type="button" className="g" onClick={() => onNavigate('research')}>
            Find &amp; screen papers
          </button>
          <button type="button" className="b" onClick={() => onNavigate('write', 'intro')}>
            Start writing
          </button>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 20 }}>
        <div className="card" style={{ flex: '1 1 160px' }}>
          <div className="tag">Total words</div>
          <div style={{ font: '500 26px var(--serif)', marginTop: 4 }}>{totalWords}</div>
        </div>
        <div className="card" style={{ flex: '1 1 160px' }}>
          <div className="tag">Plan progress</div>
          <div style={{ font: '500 26px var(--serif)', marginTop: 4 }}>{doneSteps} / {plan.length}</div>
        </div>
        <div className="card" style={{ flex: '1 1 160px' }}>
          <div className="tag">Active source files</div>
          <div style={{ font: '500 26px var(--serif)', marginTop: 4 }}>{activeFiles}</div>
        </div>
        <div className="card" style={{ flex: '1 1 160px' }}>
          <div className="tag">References &amp; objects</div>
          <div style={{ font: '500 26px var(--serif)', marginTop: 4 }}>
            {detail.references.length} refs · {detail.figures.length} figs
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 22 }}>
        <div className="field" style={{ marginBottom: 10 }}>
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

      <h2>Your 10-step research plan</h2>
      <p className="tag" style={{ marginBottom: 12 }}>
        Click any step to mark it complete as your research progresses.
      </p>
      <div className="card" style={{ padding: '4px 16px' }}>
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

      <div className="set">Section hygiene guide (what stays in vs out)</div>
      <div className="card" style={{ padding: '4px 16px' }}>
        {sections.map((s) => (
          <div key={s.key} className="orow">
            <div className="w">
              <b>{s.title}</b>
              <div className="tag">{s.hint}</div>
            </div>
            <button type="button" className="g sm" onClick={() => onNavigate('write', s.key)}>
              Open section
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
