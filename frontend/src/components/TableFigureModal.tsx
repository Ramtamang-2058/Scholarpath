import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api/client';
import { renderMathML, type SectionDef } from '../lib/docEngine';
import type { Figure, FigureData } from '../lib/types';
import FigureImage from './FigureImage';

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function getFileExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

function normalizeSectionKey(raw: string | undefined, sections: SectionDef[]): string {
  if (!raw) {
    return sections.find((s) => s.key === 'findings')?.key || sections[0]?.key || 'intro';
  }
  if (raw.startsWith('lit.') && sections.some((s) => s.key === 'lit')) return 'lit';
  if (sections.some((s) => s.key === raw)) return raw;
  const parent = raw.split('.')[0];
  if (parent && sections.some((s) => s.key === parent)) return parent;
  return raw;
}

export default function TableFigureModal({
  projectId,
  sections,
  figure = null,
  initialKind = 'figure',
  defaultSectionKey,
  allowInsertIntoSection = false,
  onInsertMarkers,
  onReload,
  toast,
  onClose,
}: {
  projectId: number;
  sections: SectionDef[];
  figure?: Figure | null;
  initialKind?: 'figure' | 'table' | 'equation';
  defaultSectionKey?: string;
  allowInsertIntoSection?: boolean;
  onInsertMarkers?: (refKey: string, insertBlock: boolean, insertInline: boolean) => Promise<void> | void;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [activeFigure, setActiveFigure] = useState<Figure | null>(figure);
  const isEdit = Boolean(activeFigure);
  const [createdInSession, setCreatedInSession] = useState(false);
  const markersInsertedRef = useRef(false);

  const [kind, setKind] = useState<'figure' | 'table' | 'equation'>(
    figure?.kind || initialKind,
  );
  const [caption, setCaption] = useState(figure?.caption || '');
  const [sectionKey, setSectionKey] = useState(() =>
    normalizeSectionKey(figure?.section_key || defaultSectionKey, sections),
  );

  const [cols, setCols] = useState<string[]>(() => {
    if (figure?.kind === 'table' && figure.data_json?.cols?.length) {
      return [...figure.data_json.cols];
    }
    return ['Group', 'n', 'Mean'];
  });
  const [rows, setRows] = useState<string[][]>(() => {
    if (figure?.kind === 'table' && Array.isArray(figure.data_json?.rows)) {
      const cLen = figure.data_json?.cols?.length || 3;
      return figure.data_json.rows.map((r) =>
        Array.from({ length: cLen }, (_, i) => r[i] ?? ''),
      );
    }
    return [
      ['Sample A', '12', '3.4'],
      ['Sample B', '12', '2.9'],
    ];
  });

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string>('');
  const [pendingRemoveImage, setPendingRemoveImage] = useState(false);

  const [insertBlock, setInsertBlock] = useState(allowInsertIntoSection);
  const [insertInline, setInsertInline] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const hasExistingImage = Boolean(
    activeFigure &&
      (activeFigure.has_image ||
        activeFigure.image_url ||
        activeFigure.data_json?.image_filename),
  );

  const orphanedSectionKey = !sections.some((s) => s.key === sectionKey)
    ? sectionKey
    : activeFigure?.section_key && !sections.some((s) => s.key === normalizeSectionKey(activeFigure.section_key, sections))
      ? activeFigure.section_key
      : null;

  function clearPendingFile() {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setLocalPreviewUrl('');
    setPendingFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = getFileExt(file.name);
    if (!ALLOWED_IMAGE_EXTS.has(ext)) {
      setError('Unsupported file type. Choose PNG, JPG, JPEG, WEBP, GIF, or SVG.');
      e.target.value = '';
      return;
    }
    if (file.size <= 0) {
      setError('Selected image file is empty.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Image file exceeds the 10 MB limit.');
      e.target.value = '';
      return;
    }

    setError('');
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    const objUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(objUrl);
    setPendingFile(file);
    setPendingRemoveImage(false);
  }

  function updateColHeader(ci: number, value: string) {
    setCols((prev) => prev.map((c, i) => (i === ci ? value : c)));
  }

  function addColumn() {
    setCols((prev) => [...prev, `Column ${prev.length + 1}`]);
    setRows((prev) => prev.map((r) => [...r, '']));
  }

  function removeColumn(ci: number) {
    if (cols.length <= 1) return;
    setCols((prev) => prev.filter((_, i) => i !== ci));
    setRows((prev) => prev.map((r) => r.filter((_, i) => i !== ci)));
  }

  function updateCell(ri: number, ci: number, value: string) {
    setRows((prev) =>
      prev.map((row, rIdx) =>
        rIdx === ri ? row.map((cell, cIdx) => (cIdx === ci ? value : cell)) : row,
      ),
    );
  }

  function addRow() {
    setRows((prev) => [...prev, cols.map(() => '')]);
  }

  function removeRow(ri: number) {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== ri));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedCaption = caption.trim();
    if (!trimmedCaption) {
      setError(
        kind === 'equation'
          ? 'Please enter an equation formula.'
          : 'Please enter a caption.',
      );
      return;
    }

    if (kind === 'figure' && pendingFile) {
      const ext = getFileExt(pendingFile.name);
      if (!ALLOWED_IMAGE_EXTS.has(ext)) {
        setError('Unsupported file type. Choose PNG, JPG, JPEG, WEBP, GIF, or SVG.');
        return;
      }
      if (pendingFile.size <= 0) {
        setError('Selected image file is empty.');
        return;
      }
      if (pendingFile.size > MAX_IMAGE_BYTES) {
        setError('Image file exceeds the 10 MB limit.');
        return;
      }
    }

    setError('');
    setBusy(true);

    try {
      const dataPayload: FigureData =
        kind === 'table'
          ? {
              cols: cols.map((c, idx) => c.trim() || `Column ${idx + 1}`),
              rows: rows.map((r) => cols.map((_, ci) => r[ci] ?? '')),
            }
          : {};

      let savedFigure: Figure;
      let createdNow = false;
      if (activeFigure) {
        savedFigure = await api.updateFigure(projectId, activeFigure.id, {
          ref_key: activeFigure.ref_key,
          kind,
          section_key: sectionKey,
          caption: trimmedCaption,
          data_json: dataPayload,
          order: activeFigure.order,
        });
        setActiveFigure(savedFigure);
      } else {
        savedFigure = await api.createFigure(projectId, {
          kind,
          section_key: sectionKey,
          caption: trimmedCaption,
          data_json: dataPayload,
        });
        setCreatedInSession(true);
        createdNow = true;
      }

      if (kind === 'figure') {
        if (pendingFile) {
          try {
            savedFigure = await api.uploadFigureImage(projectId, savedFigure.id, pendingFile);
            setActiveFigure(savedFigure);
            clearPendingFile();
          } catch (uploadErr: unknown) {
            setActiveFigure(savedFigure);
            await onReload();
            setError(
              uploadErr instanceof Error
                ? `${uploadErr.message} Your figure record was saved — choose a valid image or save without changing the image.`
                : 'Image upload failed. Your figure record was saved — retry upload below.',
            );
            setBusy(false);
            return;
          }
        } else if (pendingRemoveImage && activeFigure) {
          savedFigure = await api.deleteFigureImage(projectId, savedFigure.id);
          setActiveFigure(savedFigure);
          setPendingRemoveImage(false);
        }
      }

      const shouldInsert =
        allowInsertIntoSection &&
        (!isEdit || createdInSession || createdNow) &&
        !markersInsertedRef.current &&
        Boolean(onInsertMarkers) &&
        (insertBlock || insertInline);

      if (shouldInsert && onInsertMarkers) {
        const refKey = savedFigure.ref_key || `o${savedFigure.id}`;
        await onInsertMarkers(refKey, insertBlock, insertInline);
        markersInsertedRef.current = true;
      }

      await onReload();
      toast(
        isEdit && !createdInSession && !createdNow
          ? `${kind.charAt(0).toUpperCase() + kind.slice(1)} updated`
          : `${kind.charAt(0).toUpperCase() + kind.slice(1)} added`,
      );
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save object');
    } finally {
      setBusy(false);
    }
  }

  const kindLabel = kind === 'figure' ? 'Figure' : kind === 'table' ? 'Table' : 'Equation';

  return (
    <div
      className="modal-ov"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="top" style={{ marginBottom: 14, alignItems: 'center' }}>
          <h2 id={titleId} style={{ margin: 0 }}>
            {isEdit ? `Edit ${kindLabel.toLowerCase()}` : `Add ${kindLabel.toLowerCase()}`}
          </h2>
          <button
            type="button"
            className="g sm"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {!isEdit && (
            <div className="field">
              <label>Object type</label>
              <div className="seg" role="tablist" aria-label="Object type">
                {(['figure', 'table', 'equation'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={kind === k}
                    className={`seg-btn${kind === k ? ' on' : ''}`}
                    onClick={() => {
                      setKind(k);
                      setError('');
                    }}
                  >
                    {k.charAt(0).toUpperCase() + k.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="tf-caption">
              {kind === 'equation' ? 'Formula (LaTeX-style)' : 'Caption'}
            </label>
            <input
              id="tf-caption"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={
                kind === 'equation'
                  ? 'e.g. M = \\frac{R}{S} + x^2'
                  : kind === 'table'
                    ? 'Descriptive table caption'
                    : 'Descriptive figure caption'
              }
              autoFocus
            />
          </div>

          {kind === 'equation' && (
            <div className="mb-3.5 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Mean', tex: '\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i' },
                  { label: 'Pearson r', tex: 'r = \\frac{\\sum (x_i - \\bar{x})(y_i - \\bar{y})}{\\sqrt{\\sum (x_i - \\bar{x})^2 \\sum (y_i - \\bar{y})^2}}' },
                  { label: 'Regression', tex: 'Y = \\beta_0 + \\beta_1 X + \\epsilon' },
                  { label: 'Chi-square', tex: '\\chi^2 = \\sum \\frac{(O_i - E_i)^2}{E_i}' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="chip"
                    onClick={() => setCaption(preset.tex)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {caption.trim() && (
                <div className="card-subtle">
                  <div className="subtle" style={{ marginBottom: 4 }}>Live MathML preview</div>
                  <div dangerouslySetInnerHTML={{ __html: renderMathML(caption, true) }} />
                </div>
              )}
            </div>
          )}

          <div className="field">
            <label htmlFor="tf-section">Section</label>
            <select
              id="tf-section"
              value={sectionKey}
              onChange={(e) => setSectionKey(e.target.value)}
            >
              {sections.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title}
                </option>
              ))}
              {orphanedSectionKey && (
                <option value={orphanedSectionKey}>
                  Other / Unassigned ({orphanedSectionKey})
                </option>
              )}
            </select>
          </div>

          {kind === 'table' && (
            <div className="field">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <label style={{ margin: 0 }}>Table cells</label>
                <div className="row">
                  <button type="button" className="g sm" onClick={addColumn}>
                    + Column
                  </button>
                  <button type="button" className="g sm" onClick={addRow}>
                    + Row
                  </button>
                </div>
              </div>
              <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface-subtle)', padding: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {cols.map((col, ci) => (
                        <th key={ci} style={{ padding: '4px', textAlign: 'left', minWidth: 110 }}>
                          <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                            <input
                              type="text"
                              value={col}
                              onChange={(e) => updateColHeader(ci, e.target.value)}
                              aria-label={`Column ${ci + 1} header`}
                              placeholder={`Column ${ci + 1}`}
                              style={{ minHeight: 32, padding: '5px 8px', fontSize: 13, fontWeight: 600 }}
                            />
                            <button
                              type="button"
                              className="g sm"
                              disabled={cols.length <= 1}
                              onClick={() => removeColumn(ci)}
                              aria-label={`Remove column ${ci + 1}`}
                              title="Remove column"
                              style={{ minHeight: 32, padding: '4px 8px' }}
                            >
                              ×
                            </button>
                          </div>
                        </th>
                      ))}
                      <th style={{ width: 36 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, ri) => (
                      <tr key={ri}>
                        {cols.map((_, ci) => (
                          <td key={ci} style={{ padding: '4px' }}>
                            <input
                              type="text"
                              value={row[ci] ?? ''}
                              onChange={(e) => updateCell(ri, ci, e.target.value)}
                              aria-label={`Row ${ri + 1} column ${ci + 1}`}
                              placeholder="Cell"
                              style={{ minHeight: 32, padding: '5px 8px', fontSize: 13 }}
                            />
                          </td>
                        ))}
                        <td style={{ padding: '4px', textAlign: 'right' }}>
                          <button
                            type="button"
                            className="g sm"
                            disabled={rows.length <= 1}
                            onClick={() => removeRow(ri)}
                            aria-label={`Remove row ${ri + 1}`}
                            title="Remove row"
                            style={{ minHeight: 32, padding: '4px 8px' }}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {kind === 'figure' && (
            <div className="field">
              <label htmlFor="tf-image">Figure image (PNG, JPG, WEBP, GIF, SVG · max 10 MB)</label>
              <input
                ref={fileInputRef}
                id="tf-image"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.gif,.svg"
                onChange={handleFileChange}
                style={{ display: 'block', width: '100%', padding: '8px 0' }}
              />

              {localPreviewUrl ? (
                <div className="card-subtle" style={{ marginTop: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="subtle">Selected: {pendingFile?.name}</span>
                    <button type="button" className="g sm" onClick={clearPendingFile}>
                      Clear file
                    </button>
                  </div>
                  <img
                    src={localPreviewUrl}
                    alt={caption || pendingFile?.name || 'Figure preview'}
                    style={{
                      display: 'block',
                      maxWidth: '100%',
                      maxHeight: 160,
                      margin: '0 auto',
                      borderRadius: 6,
                      border: '1px solid var(--line)',
                      background: 'var(--surface)',
                    }}
                  />
                </div>
              ) : activeFigure && hasExistingImage && !pendingRemoveImage ? (
                <div className="card-subtle" style={{ marginTop: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="subtle">
                      Current image: {activeFigure.data_json?.image_filename || 'Attached'}
                    </span>
                    <button
                      type="button"
                      className="g sm danger"
                      onClick={() => setPendingRemoveImage(true)}
                    >
                      Remove image
                    </button>
                  </div>
                  <FigureImage projectId={projectId} figure={activeFigure} maxHeight={160} />
                </div>
              ) : pendingRemoveImage ? (
                <div className="warnbox" style={{ marginTop: 10 }}>
                  Image will be removed when you save.{' '}
                  <button
                    type="button"
                    className="g sm"
                    style={{ marginLeft: 8 }}
                    onClick={() => setPendingRemoveImage(false)}
                  >
                    Undo
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {allowInsertIntoSection && (!isEdit || createdInSession) && (
            <div className="card-subtle" style={{ marginBottom: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer', marginBottom: 6 }}>
                <input
                  type="checkbox"
                  checked={insertBlock}
                  onChange={(e) => setInsertBlock(e.target.checked)}
                />
                <span>Insert block <code>{'[[tag]]'}</code> at cursor</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={insertInline}
                  onChange={(e) => setInsertInline(e.target.checked)}
                />
                <span>Insert inline reference <code>{'{{tag}}'}</code></span>
              </label>
            </div>
          )}

          {error && <div className="err" role="alert">{error}</div>}

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
            <button type="button" className="g" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="b" disabled={busy}>
              {busy ? 'Saving…' : isEdit ? 'Save changes' : `Save ${kindLabel.toLowerCase()}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
