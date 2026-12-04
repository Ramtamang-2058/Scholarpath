import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AuditReport } from '../lib/types';

export default function ReviewView({
  projectId,
  onNavigate,
}: {
  projectId: number;
  onNavigate: (view: string, secKey?: string) => void;
}) {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [busy, setBusy] = useState(false);

  const runAudit = useCallback(async () => {
    setBusy(true);
    try {
      const data = await api.audit(projectId);
      setReport(data);
    } finally {
      setBusy(false);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    api.audit(projectId).then((data) => {
      if (active) setReport(data);
    });
    return () => {
      active = false;
    };
  }, [projectId]);

  return (
    <div>
      <div className="top">
        <div>
          <h1>Review &amp; check</h1>
          <p className="hint">
            Inspects manuscript completeness, ethics references, broken cross-references, uncited sources, and section hygiene.
          </p>
        </div>
        <button type="button" className="g" onClick={runAudit} disabled={busy}>
          {busy ? 'Checking…' : 'Re-run audit'}
        </button>
      </div>

      {report && (
        <>
          <div className={report.issues.some((i) => i.severity === 'error' || i.severity === 'warn') ? 'warnbox' : 'okbox'} style={{ marginBottom: 18 }}>
            <b>Plan &amp; manuscript review:</b> {report.plan_verdict}
            <div className="tag" style={{ marginTop: 4 }}>Total drafted words: {report.total_words}</div>
          </div>

          <h2>Checks needing attention ({report.issues.length})</h2>
          {report.issues.length === 0 ? (
            <div className="okbox" style={{ marginBottom: 18 }}>No issues detected. Ready for export.</div>
          ) : (
            <div className="card" style={{ padding: '4px 16px', marginBottom: 20 }}>
              {report.issues.map((it, idx) => (
                <div key={idx} className="orow">
                  <div className="w">
                    <div>
                      <span className={`badge ${it.severity === 'error' ? 'err' : it.severity === 'warn' ? 'warn' : ''}`} style={{ marginRight: 8 }}>
                        {it.area}
                      </span>
                      {it.message}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="g sm"
                    onClick={() => {
                      if (['files', 'refs', 'figures'].includes(it.section)) {
                        onNavigate(it.section);
                      } else {
                        onNavigate('write', it.section);
                      }
                    }}
                  >
                    Go fix
                  </button>
                </div>
              ))}
            </div>
          )}

          <h2>Verified ({report.passes.length})</h2>
          <div className="card" style={{ padding: '4px 16px' }}>
            {report.passes.length === 0 ? (
              <div className="tag" style={{ padding: '12px 0' }}>Start drafting sections and uploading sources to build verification passes.</div>
            ) : (
              report.passes.map((p, idx) => (
                <div key={idx} className="orow">
                  <div className="w">
                    <span className="badge ok" style={{ marginRight: 8 }}>Pass</span>
                    {p}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
