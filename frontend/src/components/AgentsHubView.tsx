import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { SectionDef } from '../lib/docEngine';
import type { AgentRunResponse, ContextBusResponse } from '../lib/types';

export default function AgentsHubView({
  projectId,
  sections,
  onBeforeRun,
  toast,
}: {
  projectId: number;
  sections: SectionDef[];
  onBeforeRun: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [bus, setBus] = useState<ContextBusResponse | null>(null);
  const [targetSection, setTargetSection] = useState(sections[0]?.key || 'intro');
  const [runResult, setRunResult] = useState<AgentRunResponse | null>(null);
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
      toast(`Multi-agent run complete (${res.context_bus.token_savings_pct}% tokens saved)`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Agent run failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Multi-Agent Finalizer &amp; Selective Context Bus</h2>
            <p className="tag" style={{ margin: '4px 0 0' }}>
              Each workspace shares only a compact summary packet—never full raw PDFs, datasets, or private scratchpads—cutting LLM token cost dramatically.
            </p>
          </div>
          <div className="row">
            <select
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value)}
              aria-label="Target section for agent run"
              style={{ width: 190, minHeight: 36 }}
            >
              {sections.map((s) => (
                <option key={s.key} value={s.key}>{s.title}</option>
              ))}
            </select>
            <button type="button" className="b sm" onClick={runPipeline} disabled={busy}>
              {busy ? 'Running agents…' : 'Run 5-agent pipeline'}
            </button>
          </div>
        </div>

        {bus && (
          <div className="stat-grid" style={{ marginBottom: 8 }}>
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

      {bus && (
        <div style={{ marginBottom: 20 }}>
          <h2>What each workspace shares (and keeps private)</h2>
          <div className="card" style={{ padding: '4px 18px' }}>
            {bus.packets.map((pkt, i) => (
              <div key={i} className="orow">
                <div className="w">
                  <div style={{ fontWeight: 600 }}>
                    {pkt.workspace}
                    <span className="badge ok" style={{ marginLeft: 8 }}>{pkt.tokens} tokens</span>
                  </div>
                  <div style={{ fontSize: 13.5, marginTop: 3 }}>{pkt.shared_result}</div>
                  <div className="subtle" style={{ marginTop: 2 }}>Withheld to save tokens: {pkt.withheld}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {runResult && (
        <div>
          <h2>Latest 5-agent execution trace</h2>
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
            <strong>Finalizer verdict:</strong> {runResult.audit_summary.plan_verdict} ·{' '}
            Voice score: {runResult.voice_summary.score}/100 ({runResult.voice_summary.suggestion_count} voice note(s))
          </div>
        </div>
      )}
    </div>
  );
}
