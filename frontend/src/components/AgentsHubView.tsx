import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { SectionDef } from '../lib/docEngine';
import type { AgentRunResponse, ContextBusResponse, HumanizeAllResponse } from '../lib/types';

export default function AgentsHubView({
  projectId,
  sections,
  onBeforeRun,
  onReload,
  toast,
}: {
  projectId: number;
  sections: SectionDef[];
  onBeforeRun: () => Promise<void>;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [bus, setBus] = useState<ContextBusResponse | null>(null);
  const [targetSection, setTargetSection] = useState(sections[0]?.key || 'intro');
  const [runResult, setRunResult] = useState<AgentRunResponse | null>(null);
  const [humanizeAll, setHumanizeAll] = useState<HumanizeAllResponse | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .contextBus(projectId)
      .then((res) => {
        if (active) setBus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId]);

  async function runPipeline() {
    setBusy(true);
    try {
      await onBeforeRun();
      const res = await api.runAgents(projectId, targetSection);
      setRunResult(res);
      setBus(res.context_bus);
      toast(`Athena 5-agent run complete (${res.context_bus.token_savings_pct}% tokens saved)`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Agent run failed');
    } finally {
      setBusy(false);
    }
  }

  async function runHumanizeAll() {
    setBusy(true);
    try {
      await onBeforeRun();
      const res = await api.humanizeAllSections(projectId);
      setHumanizeAll(res);
      toast(`Athena Voice checked ${res.section_count} section(s) · avg score ${res.average_score}/100`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Section-by-section humanizer failed');
    } finally {
      setBusy(false);
    }
  }

  async function applySectionPolish(key: string, title: string, polished: string) {
    await api.saveSection(projectId, key, {
      key,
      title,
      content_json: { type: 'doc', text: polished },
      text_plain: polished,
      word_count: polished.trim() ? polished.trim().split(/\s+/).length : 0,
    });
    await onReload();
    toast(`Applied Athena Voice polish to "${title}"`);
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div className="badge ok" style={{ marginBottom: 6 }}>Athena · Multi-Agent Research AI</div>
            <h2 style={{ margin: 0 }}>Athena Agents &amp; Selective Context Bus</h2>
            <p className="tag" style={{ margin: '4px 0 0' }}>
              Specialists (Athena Router, Ground, Analyst, Voice, Verifier) share only compact summaries—cutting LLM token cost—and can polish your manuscript language section by section before export.
            </p>
          </div>
          <div className="row">
            <select
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value)}
              aria-label="Target section for agent run"
              style={{ width: 175, minHeight: 36 }}
            >
              {sections.map((s) => (
                <option key={s.key} value={s.key}>{s.title}</option>
              ))}
            </select>
            <button type="button" className="g sm" onClick={runPipeline} disabled={busy}>
              {busy ? 'Running…' : 'Run Athena pipeline'}
            </button>
            <button type="button" className="b sm" onClick={runHumanizeAll} disabled={busy}>
              {busy ? 'Polishing…' : 'Athena Polish all sections'}
            </button>
          </div>
        </div>

        {bus && (
          <div className="stat-grid" style={{ marginBottom: 4 }}>
            <div className="card-subtle">
              <div className="subtle">Selective context sent</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{bus.selective_tokens_estimate} tokens</div>
            </div>
            <div className="card-subtle">
              <div className="subtle">Naive full-context baseline</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{bus.raw_tokens_estimate} tokens</div>
            </div>
            <div className="card-subtle">
              <div className="subtle">Token cost saved</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: 'var(--ok)' }}>{bus.token_savings_pct}%</div>
            </div>
          </div>
        )}
      </div>

      {humanizeAll && (
        <div style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>
              Athena Voice · Section-by-Section Review (Avg {humanizeAll.average_score}/100)
            </h2>
          </div>
          {humanizeAll.sections.length === 0 ? (
            <div className="tag">No drafted sections yet.</div>
          ) : (
            <div className="card" style={{ padding: '4px 18px' }}>
              {humanizeAll.sections.map((sec) => {
                const hasChanges = sec.polished_preview && sec.polished_preview !== sec.original_text;
                return (
                  <div key={sec.key} className="orow">
                    <div className="w">
                      <div style={{ fontWeight: 600 }}>
                        {sec.title}
                        <span className={`badge ${sec.score >= 82 ? 'ok' : 'warn'}`} style={{ marginLeft: 8 }}>
                          Voice {sec.score}/100
                        </span>
                      </div>
                      <div className="tag" style={{ marginTop: 3 }}>{sec.cadence_note}</div>
                      {sec.suggestions.length > 0 && (
                        <div className="subtle" style={{ marginTop: 4 }}>
                          {sec.suggestions.slice(0, 3).map((sg, i) => (
                            <div key={i}>• {sg.original} → <strong>{sg.replacement}</strong></div>
                          ))}
                        </div>
                      )}
                    </div>
                    {hasChanges ? (
                      <button
                        type="button"
                        className="b sm"
                        onClick={() => void applySectionPolish(sec.key, sec.title, sec.polished_preview)}
                      >
                        Apply to section
                      </button>
                    ) : (
                      <span className="badge ok">Natural voice</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {bus && (
        <div style={{ marginBottom: 20 }}>
          <h2>Selective Context Bus (what each workspace shares)</h2>
          <div className="card" style={{ padding: '4px 18px' }}>
            {bus.packets.map((pkt, i) => (
              <div key={i} className="orow">
                <div className="w">
                  <div style={{ fontWeight: 600 }}>
                    {pkt.workspace}
                    <span className="badge ok" style={{ marginLeft: 8 }}>{pkt.tokens} tokens</span>
                  </div>
                  <div style={{ fontSize: 13.5, marginTop: 3 }}>{pkt.shared_result}</div>
                  <div className="subtle" style={{ marginTop: 2 }}>Withheld: {pkt.withheld}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {runResult && (
        <div>
          <h2>Athena 5-agent execution trace</h2>
          <div className="card" style={{ padding: '4px 18px', marginBottom: 16 }}>
            {runResult.agent_trace.map((step, i) => (
              <div key={i} className="orow">
                <div className="w">
                  <div>
                    <span className="badge ok" style={{ marginRight: 8 }}>{step.status}</span>
                    <strong>{step.agent}</strong>
                    <span className="subtle" style={{ marginLeft: 8 }}>· {step.mode}</span>
                  </div>
                  <div className="tag" style={{ marginTop: 3 }}>{step.action}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="okbox">
            <strong>Athena Verifier:</strong> {runResult.audit_summary.plan_verdict} ·{' '}
            Athena Voice: {runResult.voice_summary.score}/100 ({runResult.voice_summary.suggestion_count} note(s))
          </div>
        </div>
      )}
    </div>
  );
}
