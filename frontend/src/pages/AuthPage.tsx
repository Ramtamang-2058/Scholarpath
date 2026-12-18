import { CheckCircle2, FileCheck2, GitBranch, Layers } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

const WORKFLOW_STAGES = [
  {
    step: '01',
    icon: Layers,
    title: 'Index sources line-by-line',
    detail: 'PDF, DOCX, CSV & XLSX files trace back to exact line citations like [Smith_2024.pdf · L42].',
  },
  {
    step: '02',
    icon: GitBranch,
    title: 'Athena Points or Opt-in Drafts',
    detail: 'Let Athena surface cited points while you write, or opt into Athena draft & language polish.',
  },
  {
    step: '03',
    icon: CheckCircle2,
    title: 'Data Lab & Concept Mapping',
    detail: 'Compute local SPSS/Excel stats at 0 LLM token cost and map Yes/No source links.',
  },
  {
    step: '04',
    icon: FileCheck2,
    title: 'University .docx template export',
    detail: 'Extract margins, fonts, and page dimensions directly from your institution template.',
  },
];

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
    <main className="mx-auto flex min-h-screen w-full max-w-[980px] items-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-[1.15fr_minmax(0,420px)]">
        <section className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandLogo size="lg" />
            <Badge variant="soft">Athena-Assisted Studio</Badge>
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="m-0 font-serif text-[28px] leading-[1.2] font-medium tracking-tight text-foreground sm:text-[32px]">
              A quiet, source-grounded workspace for academic research.
            </h1>
            <p className="m-0 max-w-[54ch] text-[14.5px] leading-relaxed text-muted-foreground">
              Draft yourself from Athena&apos;s cited points, or opt into Athena drafting and language polish with every claim anchored to your sources.
            </p>
          </div>

          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="font-sans text-[15px] font-semibold">
                  Sample workflow · Evidence-to-Export
                </CardTitle>
                <CardDescription>
                  Opt-in Athena assistance across every stage
                </CardDescription>
              </div>
              <Badge variant="ok">Sample workflow</Badge>
            </CardHeader>
            <CardContent className="flex flex-col divide-y divide-border pt-1 pb-2">
              {WORKFLOW_STAGES.map((stage) => {
                const Icon = stage.icon;
                return (
                  <div key={stage.step} className="flex items-start gap-3 py-3">
                    <span className="mt-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                      {stage.step}
                    </span>
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-foreground">
                      <Icon className="size-3.5" aria-hidden="true" />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[13.5px] font-semibold text-foreground">{stage.title}</span>
                      <span className="text-[12.5px] leading-snug text-muted-foreground">{stage.detail}</span>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>

        <Card className="w-full p-6">
          <div className="mb-4 flex flex-col gap-1">
            <h2 className="m-0 font-serif text-[22px] font-medium text-foreground">
              {mode === 'login' ? 'Sign in to Paperwise' : 'Create researcher account'}
            </h2>
            <p className="m-0 text-[13px] text-muted-foreground">
              {mode === 'login'
                ? 'Resume your active proposal, mindmap, or manuscript.'
                : 'Start a Proposal or Full Study workspace in under a minute.'}
            </p>
          </div>

          <div className="seg mb-4 w-full" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`seg-btn flex-1 justify-center${mode === 'login' ? ' on' : ''}`}
              onClick={() => {
                setErr('');
                setMode('login');
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`seg-btn flex-1 justify-center${mode === 'register' ? ' on' : ''}`}
              onClick={() => {
                setErr('');
                setMode('register');
              }}
            >
              Create account
            </button>
          </div>

          <form onSubmit={submit} className="flex flex-col gap-3.5">
            {mode === 'register' && (
              <div className="field mb-0">
                <label htmlFor="auth-name">Full name</label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Maya Gurung"
                />
              </div>
            )}
            <div className="field mb-0">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="researcher@university.edu"
              />
            </div>
            <div className="field mb-0">
              <label htmlFor="auth-pass">Password</label>
              <input
                id="auth-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                placeholder="At least 8 characters"
              />
            </div>
            {err && <Alert variant="err">{err}</Alert>}
            <Button className="mt-1 w-full" disabled={busy} type="submit">
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create researcher account'}
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}
