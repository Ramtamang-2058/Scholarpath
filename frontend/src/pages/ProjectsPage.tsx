import { useEffect, useState } from 'react';
import { api } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import type { Project, User } from '../lib/types';

export default function ProjectsPage({
  user,
  onOpen,
  onLogout,
}: {
  user: User;
  onOpen: (p: Project) => void;
  onLogout: () => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [docType, setDocType] = useState<'proposal' | 'thesis' | 'research_paper' | 'manuscript'>('proposal');
  const [method, setMethod] = useState<'qualitative' | 'quantitative' | 'mixed'>('qualitative');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projects().then(setProjects).catch((e) => setErr(e.message));
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const p = await api.createProject({
        title: title.trim() || 'Untitled project',
        topic: topic.trim(),
        doc_type: docType,
        method,
      });
      setTitle('');
      setTopic('');
      setProjects([p, ...projects]);
      onOpen(p);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Could not create project');
    } finally {
      setBusy(false);
    }
  }

  async function loadSample() {
    setBusy(true);
    setErr('');
    try {
      const p = await api.seedDemo();
      setProjects([p, ...projects]);
      onOpen(p);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Could not seed sample');
    } finally {
      setBusy(false);
    }
  }

  async function removeProject(id: number) {
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Delete failed');
    }
  }

  return (
    <main className="page-wrap">
      <div className="top">
        <div>
          <BrandLogo size="lg" />
          <p className="hint" style={{ marginTop: 6, marginBottom: 0 }}>
            Structured writing, source-line grounding, and publication-ready formatting for researchers.
          </p>
        </div>
        <div className="row">
          <button type="button" className="g sm" onClick={loadSample} disabled={busy}>
            Load sample qualitative thesis
          </button>
          <span className="tag">{user.email}</span>
          <button type="button" className="g sm" onClick={onLogout}>Sign out</button>
        </div>
      </div>

      <div className="grid2">
        <form className="card" onSubmit={create}>
          <h2>Start a project</h2>
          <p className="tag" style={{ marginBottom: 14 }}>
            Define your topic, document type, and methodology. Paperwise generates a 10-step research plan.
          </p>
          <div className="field">
            <label htmlFor="p-title">Working title</label>
            <input
              id="p-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Remote learning and student motivation"
            />
          </div>
          <div className="field">
            <label htmlFor="p-topic">Research question / topic (1–2 sentences)</label>
            <textarea
              id="p-topic"
              className="plain"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What question is this study answering, and in what population or setting?"
            />
          </div>
          <div className="field">
            <label htmlFor="p-type">Document type</label>
            <select id="p-type" value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
              <option value="proposal">Research proposal (promote to thesis/paper later)</option>
              <option value="thesis">Thesis or dissertation</option>
              <option value="research_paper">Research paper</option>
              <option value="manuscript">Journal manuscript (with declarations &amp; cover letter)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="p-method">Research method</label>
            <select id="p-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="qualitative">Qualitative (Findings by theme)</option>
              <option value="quantitative">Quantitative (Hypotheses &amp; statistics)</option>
              <option value="mixed">Mixed methods (Convergent / sequential)</option>
            </select>
          </div>
          {err && <div className="err">{err}</div>}
          <button className="b" disabled={busy} type="submit" style={{ width: '100%' }}>
            {busy ? 'Building plan…' : 'Build my plan & open'}
          </button>
        </form>

        <div>
          <h2>Your projects</h2>
          {projects.length === 0 ? (
            <div className="card" style={{ marginTop: 10 }}>
              <p className="tag" style={{ margin: 0 }}>
                No projects yet. Start a new research project on the left or click <b>Load sample qualitative thesis</b> above to inspect a live populated project.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
              {projects.map((p) => (
                <div key={p.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontWeight: 600, fontSize: 16 }}>{p.title}</div>
                    {p.topic && <div className="tag" style={{ marginTop: 2 }}>{p.topic}</div>}
                    <div className="row" style={{ marginTop: 6 }}>
                      <span className="badge">{p.doc_type.replace('_', ' ')}</span>
                      <span className="badge">{p.method}</span>
                      <span className="subtle">Updated {new Date(p.updated_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" className="b sm" onClick={() => onOpen(p)}>Open workspace</button>
                    <button type="button" className="g sm danger" onClick={() => removeProject(p.id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
