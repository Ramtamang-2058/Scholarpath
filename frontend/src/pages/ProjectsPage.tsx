import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Project, User } from '../lib/types'

export default function ProjectsPage({ user, onOpen, onLogout }: { user: User; onOpen: (p: Project) => void; onLogout: () => void }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [title, setTitle] = useState('')
  const [docType, setDocType] = useState('thesis')
  const [method, setMethod] = useState('qualitative')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.projects().then(setProjects).catch(e => setErr(e.message)) }, [])

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { const p = await api.createProject({ title: title || 'Untitled project', doc_type: docType, method, template_json: {} }); setTitle(''); setProjects([p, ...projects]); onOpen(p) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  return <div className="main">
    <div className="top">
      <div><div className="brand" style={{ padding: 0 }}>Scholarpath</div><p className="hint">Your research projects. Minimal workspace, clear progress.</p></div>
      <div className="row"><span className="muted">{user.email}</span><button className="ghost sm" onClick={onLogout}>Sign out</button></div>
    </div>
    <div className="grid2">
      <form className="card" onSubmit={create}>
        <h2 style={{ margin: '0 0 12px', font: '500 24px var(--serif)' }}>New project</h2>
        <div className="field"><label>Title</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="My research project" /></div>
        <div className="field"><label>Document type</label><select value={docType} onChange={e => setDocType(e.target.value)}><option value="thesis">Thesis</option><option value="research_paper">Research paper</option><option value="manuscript">Journal manuscript</option></select></div>
        <div className="field"><label>Method</label><select value={method} onChange={e => setMethod(e.target.value)}><option value="qualitative">Qualitative</option><option value="quantitative">Quantitative</option><option value="mixed">Mixed methods</option></select></div>
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button>
      </form>
      <div>
        <h2 style={{ margin: '0 0 12px', font: '500 24px var(--serif)' }}>Projects</h2>
        <div className="list">
          {projects.length === 0 && <div className="muted">No projects yet. Create your first one.</div>}
          {projects.map(p => <div key={p.id} className="item">
            <div><div style={{ fontWeight: 600 }}>{p.title}</div><div className="muted">{p.doc_type} · {p.method}</div></div>
            <button className="ghost sm" onClick={() => onOpen(p)}>Open</button>
          </div>)}
        </div>
      </div>
    </div>
  </div>
}
