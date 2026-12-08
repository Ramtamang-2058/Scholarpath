import { useState } from 'react';
import { api } from '../api/client';
import { computeWordDiff, type SectionDef, wordCount } from '../lib/docEngine';
import type { ProjectDetail, Version } from '../lib/types';

function snapshotToMap(v: Version): Record<string, string> {
  const s = v.snapshot_json?.sections;
  if (!s) return {};
  if (Array.isArray(s)) {
    const out: Record<string, string> = {};
    s.forEach((item) => {
      if (item && item.key) out[item.key] = item.text_plain || '';
    });
    return out;
  }
  return s as Record<string, string>;
}

export default function HistoryView({
  detail,
  sections,
  textMap,
  onReload,
  onBeforeSave,
  toast,
  embedded = false,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onReload: () => Promise<void>;
  onBeforeSave?: () => Promise<void>;
  toast: (msg: string) => void;
  embedded?: boolean;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const versions = detail.versions;
  const selected = versions[selectedIdx] || versions[0];

  const allKeys: Array<{ key: string; label: string }> = [];
  sections.forEach((s) => {
    if (s.themes) {
      s.themes.forEach((t) => allKeys.push({ key: `${s.key}.${t.key}`, label: `${s.title}: ${t.title}` }));
    } else {
      allKeys.push({ key: s.key, label: s.title });
    }
  });

  async function saveNamed() {
    setBusy(true);
    try {
      if (onBeforeSave) await onBeforeSave();
      await api.createVersion(detail.project.id, {
        label: label.trim() || 'Saved by you',
        auto: false,
        snapshot_json: { sections: textMap },
      });
      setLabel('');
      setSelectedIdx(0);
      await onReload();
      toast('Version saved');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!selected) return;
    setBusy(true);
    try {
      if (onBeforeSave) await onBeforeSave();
      await api.restoreVersion(detail.project.id, selected.id);
      setSelectedIdx(0);
      await onReload();
      toast('Restored. Your previous text was saved first.');
    } finally {
      setBusy(false);
    }
  }

  const snapMap = selected ? snapshotToMap(selected) : {};
  const diffs = selected
    ? allKeys.filter((item) => (snapMap[item.key] || '') !== (textMap[item.key] || ''))
    : [];

  return (
    <div>
      {embedded ? (
        <>
          <h2>Version history</h2>
          <p className="tag" style={{ marginBottom: 14 }}>
            Snapshots save automatically while you write (up to 60 kept). Restoring always saves your current text first.
          </p>
        </>
      ) : (
        <>
          <h1>History</h1>
          <p className="hint">
            Versions save automatically while you write, and up to 60 snapshots are kept. Restoring never erases anything: your current text is saved first.
          </p>
        </>
      )}

      <div className="row" style={{ marginBottom: 20 }}>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Name this version (optional)"
          aria-label="Version name"
        />
        <button type="button" className="b sm" onClick={saveNamed} disabled={busy}>
          Save version
        </button>
      </div>

      {versions.length === 0 ? (
        <div className="note-bar">No versions recorded yet. Save one above.</div>
      ) : (
        <div className="vl">
          <div className="card" style={{ padding: 6 }}>
            {versions.map((v, idx) => {
              const vm = snapshotToMap(v);
              const words = Object.values(vm).reduce((acc, t) => acc + wordCount(t), 0);
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`v${idx === selectedIdx ? ' on' : ''}`}
                  onClick={() => setSelectedIdx(idx)}
                >
                  <b>{v.label}</b>
                  {v.auto && <span className="badge" style={{ marginLeft: 6 }}>Auto</span>}
                  <div className="tag" style={{ marginTop: 3 }}>
                    {new Date(v.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {words} words
                  </div>
                </button>
              );
            })}
          </div>

          <div>
            {selected && (
              <>
                <div style={{ fontWeight: 600, marginBottom: 10 }}>
                  Changes from “{selected.label}” to now
                </div>
                {diffs.length === 0 ? (
                  <div className="card tag">No differences. This version matches your current text.</div>
                ) : (
                  diffs.map((d) => {
                    const parts = computeWordDiff(snapMap[d.key] || '', textMap[d.key] || '');
                    return (
                      <div key={d.key}>
                        <div className="tag" style={{ margin: '10px 0 4px' }}>{d.label}</div>
                        <div className="diff">
                          {parts.map((p, pi) =>
                            p.kind === 'add' ? (
                              <ins key={pi}>{p.text}</ins>
                            ) : p.kind === 'del' ? (
                              <del key={pi}>{p.text}</del>
                            ) : (
                              <span key={pi}>{p.text}</span>
                            ),
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div className="tag" style={{ marginTop: 10, marginBottom: 12 }}>
                  Green underlined: added since. Red struck through: removed since.
                </div>
                {diffs.length > 0 && (
                  <button type="button" className="g" onClick={restore} disabled={busy}>
                    Restore this version
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
