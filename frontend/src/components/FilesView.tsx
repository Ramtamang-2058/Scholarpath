import { useState } from 'react';
import { api } from '../api/client';
import type { ProjectDetail, SourceFile } from '../lib/types';

const FOLDERS = ['Literature review', 'Methods', 'Findings', 'General'];

export default function FilesView({
  detail,
  onReload,
  onOpenFile,
  toast,
  embedded = false,
}: {
  detail: ProjectDetail;
  onReload: () => Promise<void>;
  onOpenFile: (fileId: number) => void;
  toast: (msg: string) => void;
  embedded?: boolean;
}) {
  const [confirmTrashId, setConfirmTrashId] = useState<number | null>(null);
  const [confirmPermId, setConfirmPermId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sectionHint, setSectionHint] = useState('auto');

  const active = detail.files.filter((f) => f.status !== 'trash');
  const trashed = detail.files.filter((f) => f.status === 'trash');

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const uploaded = await api.uploadFile(detail.project.id, file, sectionHint);
      await onReload();
      toast(`Uploaded ${uploaded.filename} (${uploaded.line_count} lines indexed)`);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function moveToTrash(id: number) {
    await api.trashFile(detail.project.id, id);
    setConfirmTrashId(null);
    await onReload();
    toast('Moved to Trash');
  }

  async function restore(id: number) {
    await api.restoreFile(detail.project.id, id);
    await onReload();
    toast('Restored');
  }

  async function deleteForever(id: number) {
    if (confirmPermId !== id) {
      setConfirmPermId(id);
      return;
    }
    await api.deleteFileForever(detail.project.id, id);
    setConfirmPermId(null);
    await onReload();
    toast('Deleted forever');
  }

  function folderFiles(name: string): SourceFile[] {
    if (name === 'General') {
      return active.filter((f) => !['Literature review', 'Methods', 'Findings'].includes(f.section_hint));
    }
    return active.filter((f) => f.section_hint === name);
  }

  return (
    <div>
      <div className="top">
        <div>
          {embedded ? (
            <>
              <h2>Indexed source files ({active.length})</h2>
              <p className="tag" style={{ margin: 0 }}>
                Upload PDF, DOCX, TXT, MD, or CSV files for line-level AI grounding.
              </p>
            </>
          ) : (
            <>
              <h1>Files ({active.length})</h1>
              <p className="hint">
                Organized by section. Upload PDF, DOCX, TXT, MD, or CSV files for line-level AI grounding.
              </p>
            </>
          )}
        </div>
        <div className="row">
          <select aria-label="Target folder" value={sectionHint} onChange={(e) => setSectionHint(e.target.value)}>
            <option value="auto">Auto-classify section</option>
            <option value="Literature review">Literature review</option>
            <option value="Methods">Methods</option>
            <option value="Findings">Findings</option>
          </select>
          <label className="b sm" style={{ cursor: 'pointer' }}>
            {uploading ? 'Indexing…' : '+ Upload file'}
            <input
              type="file"
              style={{ display: 'none' }}
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      <div className="card tree" style={{ padding: '4px 18px' }}>
        {FOLDERS.map((folder) => {
          const list = folderFiles(folder);
          if (folder === 'General' && list.length === 0) return null;
          return (
            <details key={folder} open>
              <summary>
                {folder} <span className="badge">{list.length}</span>
              </summary>
              <div className="kids">
                {list.length === 0 ? (
                  <div className="tag fr">Empty</div>
                ) : (
                  list.map((f) => (
                    <div key={f.id}>
                      <div className="fr">
                        <div className="w">
                          <b>{f.filename}</b>
                          <div className="tag">
                            {f.line_count > 0 ? `${f.line_count} indexed lines · ready for citations` : 'Binary/non-text file'}
                          </div>
                        </div>
                        <div className="row">
                          {f.line_count > 0 && (
                            <button type="button" className="g sm" onClick={() => onOpenFile(f.id)}>
                              Read lines
                            </button>
                          )}
                          {confirmTrashId !== f.id && (
                            <button type="button" className="g sm danger" onClick={() => setConfirmTrashId(f.id)}>
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                      {confirmTrashId === f.id && (
                        <div className="warnbox" style={{ marginBottom: 10 }}>
                          Move <b>{f.filename}</b> to Trash? Dependent AI citations will show as removed until restored.
                          <div className="row" style={{ marginTop: 8 }}>
                            <button type="button" className="b sm" onClick={() => moveToTrash(f.id)}>
                              Move to Trash
                            </button>
                            <button type="button" className="g sm" onClick={() => setConfirmTrashId(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
                {folder === 'Literature review' && (
                  <div className="subtle fr">Charts and data tables belong in Findings/Results.</div>
                )}
              </div>
            </details>
          );
        })}

        {trashed.length > 0 && (
          <details open>
            <summary>
              Trash <span className="badge">{trashed.length}</span>
            </summary>
            <div className="kids">
              {trashed.map((f) => (
                <div key={f.id} className="fr">
                  <div className="w">
                    <b>{f.filename}</b>
                    <div className="tag">{f.section_hint}</div>
                  </div>
                  <div className="row">
                    <button type="button" className="g sm" onClick={() => restore(f.id)}>
                      Restore
                    </button>
                    <button type="button" className="g sm danger" onClick={() => deleteForever(f.id)}>
                      {confirmPermId === f.id ? 'Confirm: delete forever' : 'Delete forever'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
