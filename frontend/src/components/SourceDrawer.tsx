import { useEffect } from 'react';

export type DrawerData = {
  filename: string;
  pointText: string;
  highlightLine: number | null;
  lines: string[];
};

export default function SourceDrawer({
  data,
  onClose,
}: {
  data: DrawerData | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;

  return (
    <div
      className="ov"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dr" role="dialog" aria-modal="true" aria-label={`Source: ${data.filename}`}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div style={{ font: '500 22px var(--serif)', overflowWrap: 'anywhere' }}>{data.filename}</div>
          <button type="button" className="g sm" onClick={onClose}>Close</button>
        </div>
        <div className="tag" style={{ margin: '8px 0 16px' }}>
          {data.pointText}
          {data.highlightLine ? (
            <>
              <br />
              <b>Line {data.highlightLine}</b> is what the AI cited.
            </>
          ) : null}
        </div>
        {data.lines.length === 0 ? (
          <div className="warnbox">No readable text lines were extracted from this file.</div>
        ) : (
          <div>
            {data.lines.map((line, i) => {
              const ln = i + 1;
              return (
                <div key={ln} className={`ln${ln === data.highlightLine ? ' h' : ''}`}>
                  <i>{ln}</i>
                  <span>{line}</span>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ marginTop: 22 }}>
          <button type="button" className="b" onClick={onClose}>Back to your draft</button>
        </div>
      </div>
    </div>
  );
}
