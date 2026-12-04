import { useState } from 'react'
import { api } from '../api/client'

export default function AuthPage({ onAuth }: { onAuth: (token: string) => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = mode === 'login' ? await api.login({ email, password }) : await api.register({ email, name, password })
      await onAuth(r.access_token)
    } catch (e: any) { setErr(e.message || 'Failed') } finally { setBusy(false) }
  }

  return <div className="auth card">
    <div className="brand" style={{ padding: 0 }}>Scholarpath</div>
    <p className="hint">A minimal, AI-guided workspace for writing research papers, theses, and manuscripts.</p>
    <div className="row" style={{ marginBottom: 16 }}>
      <button className={mode === 'login' ? 'btn sm' : 'ghost sm'} onClick={() => setMode('login')}>Sign in</button>
      <button className={mode === 'register' ? 'btn sm' : 'ghost sm'} onClick={() => setMode('register')}>Create account</button>
    </div>
    <form onSubmit={submit}>
      {mode === 'register' && <div className="field"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} /></div>}
      <div className="field"><label>Email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
      <div className="field"><label>Password</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} /></div>
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
  </div>
}
