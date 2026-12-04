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
    await api.updateProject(project.id, {
      template_json: { ...project.template_json, cite },
    });
    await onReload();
    toast(cite === 'num' ? 'Switched to Numbered citations' : 'Switched to Author-year citations');
  }

  async function addRef(e: React.FormEvent) {
    e.preventDefault();
    if (!authors.trim() || !year.trim() || !title.trim()) {
      toast('Add author, year, and title');
      return;
    }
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
  }

  async function importBib() {
    if (!bibtex.trim()) return;
    const res = await api.importBibtex(project.id, bibtex);
    setBibtex('');
    setShowBib(false);
    await onReload();
    toast(`Imported ${res.imported} reference(s)`);
  }

  async function removeRef(r: Reference) {
    const c = countCited(r.cite_key);
    await api.deleteReference(project.id, r.id);
    await onReload();
    toast(c ? 'Removed. Its in-text citations now show ?' : 'Reference removed');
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
          <p className="hint">
            Add each source once. In-text citations <code>((key))</code> and this bibliography stay matched automatically.
          </p>
        </div>
        <button type="button" className="g sm" onClick={() => setShowBib(!showBib)}>
          {showBib ? 'Hide BibTeX import' : 'Import BibTeX'}
        </button>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <span className="tag">Citation style:</span>
        <button type="button" className={citeStyle === 'ay' ? 'b sm' : 'g sm'} aria-pressed={citeStyle === 'ay'} onClick={() => setStyle('ay')}>
          Author-year (APA/Harvard)
        </button>
        <button type="button" className={citeStyle === 'num' ? 'b sm' : 'g sm'} aria-pressed={citeStyle === 'num'} onClick={() => setStyle('num')}>
          Numbered (IEEE)
        </button>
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
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="b sm" onClick={importBib}>Import entries</button>
          </div>
        </div>
      )}

      <form className="row" onSubmit={addRef} style={{ marginBottom: 14 }}>
        <input type="text" value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="Author(s)" aria-label="Author" style={{ flex: '1 1 140px' }} />
        <input type="text" value={year} onChange={(e) => setYear(e.target.value)} placeholder="Year" aria-label="Year" style={{ flex: '0 1 85px' }} />
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" style={{ flex: '2 1 220px' }} />
        <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Journal or publisher" aria-label="Venue" style={{ flex: '1 1 150px' }} />
        <input type="text" value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="DOI / URL (optional)" aria-label="DOI" style={{ flex: '1 1 130px' }} />
        <button type="submit" className="b">Add</button>
      </form>

      <div className="set">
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
                    [{numStr}] {r.authors}, “{r.title},” <i>{r.venue}</i>, {r.year}.
                  </>
                ) : (
                  <>
                    {r.authors} ({r.year}). {r.title}. <i>{r.venue}</i>.
                  </>
                )}
                <div className="tag" style={{ marginTop: 2 }}>
                  Key: <code>(({r.cite_key}))</code> ·{' '}
                  {cited ? `Cited ${cited} time${cited === 1 ? '' : 's'}` : 'Not cited yet — flagged in Review'}
                </div>
              </div>
              <button type="button" className="g sm" onClick={() => removeRef(r)}>Remove</button>
            </div>
          );
        })
      )}
    </div>
  );
}
