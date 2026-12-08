import { useState } from 'react';
import { api } from '../api/client';
import { computeCiteOrder, type SectionDef } from '../lib/docEngine';
import type { ProjectDetail, Reference } from '../lib/types';

export default function ReferencesView({
  detail,
  sections,
  textMap,
  onReload,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onReload: () => Promise<void>;
  toast: (msg: string) => void;
}) {
  const { project, references } = detail;
  const citeStyle = project.template_json.cite || 'ay';
  const [authors, setAuthors] = useState('');
  const [year, setYear] = useState('');
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [doi, setDoi] = useState('');
  const [showBib, setShowBib] = useState(false);
  const [bibtex, setBibtex] = useState('');
  const [formErr, setFormErr] = useState('');
  const [bibErr, setBibErr] = useState('');
  const [busy, setBusy] = useState(false);

  const order = computeCiteOrder(sections, textMap);

  function countCited(citeKey: string): number {
    let n = 0;
    Object.values(textMap).forEach((t) => {
      const re = /\(\(([\w,-]+)\)\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(t || '')) !== null) {
        if (m[1].split(',').map((s) => s.trim()).includes(citeKey)) n++;
      }
    });
    return n;
  }

  async function setStyle(cite: 'ay' | 'num') {
    if (cite === citeStyle) return;
    setBusy(true);
    try {
      await api.updateProject(project.id, {
        template_json: { ...project.template_json, cite },
      });
      await onReload();
      toast(cite === 'num' ? 'Switched to Numbered citations' : 'Switched to Author-year citations');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to update citation style');
    } finally {
      setBusy(false);
    }
  }

  async function addRef(e: React.FormEvent) {
    e.preventDefault();
    if (!authors.trim() || !year.trim() || !title.trim()) {
      setFormErr('Author(s), year, and title are required.');
      return;
    }
    setFormErr('');
    setBusy(true);
    try {
      await api.createReference(project.id, {
        authors: authors.trim(),
        year: year.trim(),
        title: title.trim(),
        venue: venue.trim() || 'Journal',
        doi_url: doi.trim(),
      });
      setAuthors('');
      setYear('');
      setTitle('');
      setVenue('');
      setDoi('');
      await onReload();
      toast('Reference added');
    } catch (err: unknown) {
      setFormErr(err instanceof Error ? err.message : 'Failed to add reference');
    } finally {
      setBusy(false);
    }
  }

  async function importBib() {
    if (!bibtex.trim()) {
      setBibErr('Paste at least one BibTeX entry first.');
      return;
    }
    setBibErr('');
    setBusy(true);
    try {
      const res = await api.importBibtex(project.id, bibtex);
      setBibtex('');
      setShowBib(false);
      await onReload();
      toast(`Imported ${res.imported} reference(s)`);
    } catch (err: unknown) {
      setBibErr(err instanceof Error ? err.message : 'BibTeX import failed');
    } finally {
      setBusy(false);
    }
  }

  async function removeRef(r: Reference) {
    const c = countCited(r.cite_key);
    setBusy(true);
    try {
      await api.deleteReference(project.id, r.id);
      await onReload();
      toast(c ? 'Removed. Its in-text citations now show ?' : 'Reference removed');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to remove reference');
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...references];
  if (citeStyle === 'num') {
    sorted.sort((a, b) => {
      const x = order.indexOf(a.cite_key);
      const y = order.indexOf(b.cite_key);
      return (x < 0 ? 999 : x) - (y < 0 ? 999 : y);
    });
  } else {
    sorted.sort((a, b) => a.authors.localeCompare(b.authors));
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>References</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Add each source once. In-text citations <code>((key))</code> and this bibliography stay matched automatically.
          </p>
        </div>
        <button type="button" className="g sm" onClick={() => setShowBib(!showBib)}>
          {showBib ? 'Hide BibTeX import' : 'Import BibTeX'}
        </button>
      </div>

      <div className="row" style={{ marginBottom: 16 }}>
        <span className="tag">Citation style:</span>
        <div className="seg" role="tablist" aria-label="Citation style">
          <button
            type="button"
            role="tab"
            aria-selected={citeStyle === 'ay'}
            className={`seg-btn${citeStyle === 'ay' ? ' on' : ''}`}
            disabled={busy}
            onClick={() => void setStyle('ay')}
          >
            Author-year (APA/Harvard)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={citeStyle === 'num'}
            className={`seg-btn${citeStyle === 'num' ? ' on' : ''}`}
            disabled={busy}
            onClick={() => void setStyle('num')}
          >
            Numbered (IEEE)
          </button>
        </div>
      </div>

      {showBib && (
        <div className="card" style={{ marginBottom: 16 }}>
          <label htmlFor="bib-in" style={{ fontWeight: 600, fontSize: 13, display: 'block', marginBottom: 6 }}>
            Paste BibTeX entries
          </label>
          <textarea
            id="bib-in"
            className="plain"
            value={bibtex}
            onChange={(e) => setBibtex(e.target.value)}
            placeholder={'@article{sharma2020,\n  author = {Sharma, R.},\n  year = {2020},\n  title = {Remote schooling},\n  journal = {Education Review}\n}'}
          />
          {bibErr && <div className="err">{bibErr}</div>}
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="b sm" disabled={busy} onClick={() => void importBib()}>
              {busy ? 'Importing…' : 'Import entries'}
            </button>
            <button type="button" className="g sm" onClick={() => setShowBib(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <form className="card" onSubmit={addRef} style={{ marginBottom: 18 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <input
            type="text"
            value={authors}
            onChange={(e) => setAuthors(e.target.value)}
            placeholder="Author(s)"
            aria-label="Author"
            style={{ flex: '1 1 160px' }}
          />
          <input
            type="text"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="Year"
            aria-label="Year"
            style={{ flex: '0 1 90px' }}
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            aria-label="Title"
            style={{ flex: '2 1 220px' }}
          />
        </div>
        <div className="row">
          <input
            type="text"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Journal or publisher"
            aria-label="Venue"
            style={{ flex: '1 1 180px' }}
          />
          <input
            type="text"
            value={doi}
            onChange={(e) => setDoi(e.target.value)}
            placeholder="DOI / URL (optional)"
            aria-label="DOI"
            style={{ flex: '1 1 160px' }}
          />
          <button type="submit" className="b" disabled={busy}>
            {busy ? 'Adding…' : 'Add reference'}
          </button>
        </div>
        {formErr && <div className="err">{formErr}</div>}
      </form>

      <div className="card">
        <div className="set" style={{ marginTop: 0 }}>
          {citeStyle === 'num' ? 'References, in order of first citation' : 'References, A to Z'}
        </div>

        {sorted.length === 0 ? (
          <div className="tag">No references yet.</div>
        ) : (
          sorted.map((r) => {
            const cited = countCited(r.cite_key);
            const idx = order.indexOf(r.cite_key);
            const numStr = idx >= 0 ? String(idx + 1) : '–';
            return (
              <div key={r.id} className="orow">
                <div className="w">
                  {citeStyle === 'num' ? (
                    <>
                      [{numStr}] {r.authors}, “{r.title},” <em>{r.venue}</em>, {r.year}.
                    </>
                  ) : (
                    <>
                      {r.authors} ({r.year}). {r.title}. <em>{r.venue}</em>.
                    </>
                  )}
                  <div className="tag" style={{ marginTop: 3 }}>
                    Key: <code>(({r.cite_key}))</code> ·{' '}
                    {cited ? `Cited ${cited} time${cited === 1 ? '' : 's'}` : 'Not cited yet — flagged in Review'}
                  </div>
                </div>
                <button
                  type="button"
                  className="g sm danger"
                  disabled={busy}
                  onClick={() => void removeRef(r)}
                >
                  Remove
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
