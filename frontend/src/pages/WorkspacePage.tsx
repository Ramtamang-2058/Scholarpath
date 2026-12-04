import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Figure, Project, ProjectDetail, User } from '../lib/types'

const SECTIONS = [
  { key: 'intro', title: 'Introduction' },
  { key: 'lit.a', title: 'Literature: Devices & access' },
  { key: 'lit.r', title: 'Literature: Daily routine' },
  { key: 'lit.s', title: 'Literature: Support' },
  { key: 'methods', title: 'Methods' },
  { key: 'findings', title: 'Findings' },
  { key: 'discussion', title: 'Discussion' },
  { key: 'conclusion', title: 'Conclusion' },
]

export default function WorkspacePage({ project, user, onBack, onLogout }: { project: Project; user: User; onBack: () => void; onLogout: () => void }) {
  const [detail, setDetail] = useState<ProjectDetail | null>(null)
  const [key, setKey] = useState('intro')
  const [tab, setTab] = useState<'write' | 'files' | 'figures' | 'history'>('write')
  const [text, setText] = useState('')
  const [status, setStatus] = useState('Loaded')
  const [ai, setAi] = useState<any>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [err, setErr] = useState('')
  const saveTimer = useRef<any>(null)

  async function load() {
    try { const d = await api.project(project.id); setDetail(d); const s = d.sections.find(x => x.key === key); setText(s?.text_plain || '') }
    catch (e: any) { setErr(e.message) }
  }
  useEffect(() => { load() }, [project.id])
  useEffect(() => { const s = detail?.sections.find(x => x.key === key); setText(s?.text_plain || '') }, [key, detail])

  function queueSave(next: string) {
    setText(next); setStatus('Editing…')
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setStatus('Saving…')
      try {
        const sec = SECTIONS.find(s => s.key === key)!
        await api.saveSection(project.id, key, { key, title: sec.title, content_json: { type: 'doc', text: next }, text_plain: next, word_count: next.trim() ? next.trim().split(/\s+/).length : 0 })
        setStatus('Saved')
        load()
      } catch (e: any) { setStatus('Save failed'); setErr(e.message) }
    }, 800)
  }

  async function askAI(mode: string) {
    setAiBusy(true); setErr('')
    try { setAi(await api.aiGuidance(project.id, { section_key: key, text, mode })) }
    catch (e: any) { setErr(e.message) } finally { setAiBusy(false) }
  }
  async function saveVersion() {
    try { await api.createVersion(project.id, { label: 'Manual save', auto: false, snapshot_json: { sections: detail?.sections || [] } }); await load(); setStatus('Version saved') }
    catch (e: any) { setErr(e.message) }
  }
  async function upload(file: File) {
    try { await api.uploadFile(project.id, file, key.split('.')[0]); await load() } catch (e: any) { setErr(e.message) }
  }
  async function addFigure(kind: Figure['kind']) {
    try { await api.createFigure(project.id, { kind, section_key: key, caption: kind === 'equation' ? 'Describe equation' : 'New caption', data_json: kind === 'table' ? { cols: ['Col A', 'Col B'], rows: ['Row 1'], data: [['', '']] } : kind === 'equation' ? { latex: 'M = f(R,S)' } : {}, order: (detail?.figures.length || 0) + 1 }); await load() } catch (e: any) { setErr(e.message) }
  }
  async function exportMd() {
    try { const md = await api.exportMarkdown(project.id); const blob = new Blob([md], { type: 'text/markdown' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${project.title}.md`; a.click() }
    catch (e: any) { setErr(e.message) }
  }

  const section = SECTIONS.find(s => s.key === key)!
  const figs = (detail?.figures || []).filter(f => f.section_key === key)
  const wc = text.trim() ? text.trim().split(/\s+/).length : 0

  return <div className="shell">
    <aside className="side">
      <div className="brand">Scholarpath</div>
      <div className="sub">{project.doc_type} · {project.method}</div>
      <button className="navbtn" onClick={onBack}>← Projects</button>
      <div style={{ height: 8 }} />
      {SECTIONS.map(s => {
        const has = (detail?.sections || []).some(x => x.key === s.key && x.word_count > 0)
        return <button key={s.key} className={`navbtn ${tab === 'write' && key === s.key ? 'on' : ''}`} onClick={() => { setTab('write'); setKey(s.key) }}><span className={`dot ${has ? 'f' : ''}`} />{s.title}</button>
      })}
      <div style={{ height: 12 }} />
      {(['files', 'figures', 'history'] as const).map(t => <button key={t} className={`navbtn ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      <div style={{ height: 12 }} />
      <button className="navbtn" onClick={exportMd}>Export Markdown</button>
      <button className="navbtn" onClick={onLogout}>Sign out</button>
      <div className="muted" style={{ padding: 10 }}>{user.email}</div>
    </aside>
    <main className="main">
      <div className="top">
        <div><h1>{tab === 'write' ? section.title : tab[0].toUpperCase() + tab.slice(1)}</h1><p className="hint">{project.title}</p></div>
        {tab === 'write' && <div className="row"><button className="ghost sm" onClick={saveVersion}>Save version</button><button className="ghost sm" onClick={() => askAI('points')} disabled={aiBusy}>{aiBusy ? 'Thinking…' : 'AI points'}</button></div>}
      </div>
      {err && <div className="err">{err}</div>}
      {tab === 'write' && <div className="split">
        <div className="panel">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>AI guidance <span className="tag">reference only</span></div>
          <p className="muted">AI suggests points and sources. You write every sentence.</p>
          <div className="row" style={{ marginBottom: 8 }}><button className="ghost sm" onClick={() => askAI('points')} disabled={aiBusy}>Points</button><button className="ghost sm" onClick={() => askAI('draft')} disabled={aiBusy}>Draft reference</button></div>
          {!ai && <div className="muted">Ask for points to begin.</div>}
          {ai?.points?.map((p: string, i: number) => <div key={i} className="ai-point"><div>{p}</div></div>)}
          {ai?.draft_reference && <div className="ai-point"><div className="muted">Draft reference (do not copy-paste as final)</div><div style={{ whiteSpace: 'pre-wrap' }}>{ai.draft_reference}</div></div>}
          {ai?.note && <div className="muted" style={{ marginTop: 8 }}>{ai.note}</div>}
        </div>
        <div>
          <textarea value={text} onChange={e => queueSave(e.target.value)} placeholder="Write in your own words…" />
          <div className="meta"><span>{wc} words</span><span>{status}</span></div>
          {figs.length > 0 && <div style={{ marginTop: 16 }}><div style={{ fontWeight: 600, marginBottom: 8 }}>Figures/tables in this section</div>{figs.map(f => <div key={f.id} className="card" style={{ marginBottom: 8 }}><b>{f.kind} #{f.id}</b><div className="muted">{f.caption}</div></div>)}</div>}
        </div>
      </div>}
      {tab === 'files' && <div className="card"><div className="row" style={{ marginBottom: 12 }}><input type="file" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} /></div><div className="list">{(detail?.files || []).map(f => <div key={f.id} className="item"><div><div style={{ fontWeight: 600 }}>{f.filename}</div><div className="muted">{f.section_hint} · {f.mime}</div></div><button className="ghost sm" onClick={async () => { await api.deleteFile(project.id, f.id); load() }}>Delete</button></div>)}{!detail?.files?.length && <div className="muted">No files uploaded.</div>}</div></div>}
      {tab === 'figures' && <div className="card"><div className="row" style={{ marginBottom: 12 }}><button className="ghost sm" onClick={() => addFigure('figure')}>Add figure</button><button className="ghost sm" onClick={() => addFigure('table')}>Add table</button><button className="ghost sm" onClick={() => addFigure('equation')}>Add equation</button></div><div className="list">{(detail?.figures || []).map(f => <div key={f.id} className="item"><div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{f.kind} · {f.section_key}</div><input value={f.caption} onChange={e => { f.caption = e.target.value; setDetail({ ...detail! }) }} onBlur={() => api.updateFigure(project.id, f.id, { kind: f.kind, section_key: f.section_key, caption: f.caption, data_json: f.data_json, order: f.order })} /></div><button className="ghost sm" onClick={async () => { await api.deleteFigure(project.id, f.id); load() }}>Remove</button></div>)}{!detail?.figures?.length && <div className="muted">No figures/tables/equations.</div>}</div></div>}
      {tab === 'history' && <div className="card"><div className="list">{(detail?.versions || []).map(v => <div key={v.id} className="item"><div><div style={{ fontWeight: 600 }}>{v.label} {v.auto && <span className="tag">auto</span>}</div><div className="muted">{new Date(v.created_at).toLocaleString()}</div></div></div>)}{!detail?.versions?.length && <div className="muted">No versions yet. Save one.</div>}</div></div>}
    </main>
  </div>
}
