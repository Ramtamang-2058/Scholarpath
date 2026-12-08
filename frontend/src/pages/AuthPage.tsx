import { useState } from 'react';
import { api } from '../api/client';

export default function AuthPage({ onAuth }: { onAuth: (token: string) => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ email, name, password });
      await onAuth(r.access_token);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth card">
      <div className="brand" style={{ padding: 0, fontSize: 26 }}>Paperwise</div>
      <p className="hint" style={{ marginTop: 6 }}>
        A quiet, source-grounded writing workspace for researchers. AI guides and verifies; you write every word.
      </p>
      <div className="seg" role="tablist" aria-label="Authentication mode" style={{ marginBottom: 18 }}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          className={`seg-btn${mode === 'login' ? ' on' : ''}`}
          onClick={() => setMode('login')}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          className={`seg-btn${mode === 'register' ? ' on' : ''}`}
          onClick={() => setMode('register')}
        >
          Create account
        </button>
      </div>
      <form onSubmit={submit}>
        {mode === 'register' && (
          <div className="field">
            <label htmlFor="auth-name">Full name</label>
            <input id="auth-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Maya Gurung" />
          </div>
        )}
        <div className="field">
          <label htmlFor="auth-email">Email</label>
          <input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="researcher@university.edu" />
        </div>
        <div className="field">
          <label htmlFor="auth-pass">Password</label>
          <input id="auth-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters" />
        </div>
        {err && <div className="err">{err}</div>}
        <button className="b" disabled={busy} type="submit" style={{ width: '100%' }}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create researcher account'}
        </button>
      </form>
    </div>
  );
}
