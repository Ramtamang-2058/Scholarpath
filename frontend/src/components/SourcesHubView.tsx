import type { ProjectDetail } from '../lib/types';
import FilesView from './FilesView';
import ResearchView from './ResearchView';

export type SourcesTab = 'files' | 'analysis' | 'screen';

export default function SourcesHubView({
  detail,
  tab,
  setTab,
  onReload,
  onOpenLine,
  toast,
}: {
  detail: ProjectDetail;
  tab: SourcesTab;
  setTab: (t: SourcesTab) => void;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  toast: (msg: string) => void;
}) {
  const activeCount = detail.files.filter((f) => f.status !== 'trash').length;
  const screenCount = detail.screening_items.length;

  return (
    <div>
      <div className="top">
        <div>
          <h1>Sources</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Upload source papers, compare evidence and consensus, and screen literature search results.
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="Sources tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'files'}
            className={`seg-btn${tab === 'files' ? ' on' : ''}`}
            onClick={() => setTab('files')}
          >
            Files ({activeCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'analysis'}
            className={`seg-btn${tab === 'analysis' ? ' on' : ''}`}
            onClick={() => setTab('analysis')}
          >
            Analysis &amp; Consensus
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'screen'}
            className={`seg-btn${tab === 'screen' ? ' on' : ''}`}
            onClick={() => setTab('screen')}
          >
            Keywords &amp; Screening{screenCount > 0 ? ` (${screenCount})` : ''}
          </button>
        </div>
      </div>

      {tab === 'files' && (
        <FilesView
          embedded
          detail={detail}
          onReload={onReload}
          onOpenFile={(fid) => onOpenLine(fid, null, 'Full source document')}
          toast={toast}
        />
      )}
      {tab === 'analysis' && (
        <ResearchView
          embedded
          mode="analysis"
          detail={detail}
          onReload={onReload}
          onOpenLine={onOpenLine}
          toast={toast}
        />
      )}
      {tab === 'screen' && (
        <ResearchView
          embedded
          mode="screen"
          detail={detail}
          onReload={onReload}
          onOpenLine={onOpenLine}
          toast={toast}
        />
      )}
    </div>
  );
}
