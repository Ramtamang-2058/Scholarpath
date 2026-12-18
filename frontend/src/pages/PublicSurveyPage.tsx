import { CheckCircle2, ClipboardList, Lock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Empty } from '../components/ui/empty';
import { ErrorState } from '../components/ui/error-state';
import { Skeleton } from '../components/ui/skeleton';
import type { PublicSurvey } from '../lib/types';

export default function PublicSurveyPage({ shareToken }: { shareToken: string }) {
  const [survey, setSurvey] = useState<PublicSurvey | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [respondentLabel, setRespondentLabel] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | number | string[]>>({});
  const [submitErr, setSubmitErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const fetchSurvey = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const data = await api.getPublicSurvey(shareToken);
      setSurvey(data);
    } catch (e: unknown) {
      setLoadErr(e instanceof Error ? e.message : 'Could not load survey');
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    let active = true;
    api
      .getPublicSurvey(shareToken)
      .then((data) => {
        if (active) setSurvey(data);
      })
      .catch((e: unknown) => {
        if (active) setLoadErr(e instanceof Error ? e.message : 'Could not load survey');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareToken]);

  function toggleCheckbox(qid: string, opt: string) {
    setAnswers((prev) => {
      const cur = Array.isArray(prev[qid]) ? (prev[qid] as string[]) : [];
      const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt];
      return { ...prev, [qid]: next };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!survey) return;
    setSubmitErr('');
    setSubmitting(true);
    try {
      await api.submitPublicSurvey(shareToken, {
        respondent_label: respondentLabel.trim() || 'Anonymous',
        answers,
      });
      setSubmitted(true);
    } catch (err: unknown) {
      setSubmitErr(err instanceof Error ? err.message : 'Could not submit response');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Card className="flex flex-col gap-4 p-6">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </Card>
      </main>
    );
  }

  if (loadErr || !survey) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <ErrorState
          title="Survey unavailable"
          message={loadErr || 'This survey link may be invalid or removed.'}
          onRetry={() => void fetchSurvey()}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-8 sm:py-12">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <BrandLogo size="sm" />
        <Badge variant={survey.is_open ? 'ok' : 'warn'}>
          {survey.is_open ? 'Accepting responses' : 'Closed'}
        </Badge>
      </div>

      <Card className="mb-5 border-t-4 border-t-primary">
        <CardHeader>
          <CardTitle className="text-2xl">{survey.title}</CardTitle>
          {survey.description && <CardDescription>{survey.description}</CardDescription>}
        </CardHeader>
      </Card>

      {!survey.is_open ? (
        <Empty
          icon={<Lock className="size-5" aria-hidden="true" />}
          title="This survey is closed"
          description="The researcher has paused new submissions for this questionnaire."
        />
      ) : submitted ? (
        <Card className="p-6 text-center">
          <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full border border-ok/30 bg-secondary text-ok">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </div>
          <h2 className="m-0 font-serif text-xl font-medium text-foreground">Response recorded</h2>
          <p className="mt-1.5 mb-5 text-[13.5px] text-muted-foreground">
            Thank you. Your response has been saved directly to the study dataset.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAnswers({});
              setRespondentLabel('');
              setSubmitted(false);
            }}
          >
            Submit another response
          </Button>
        </Card>
      ) : survey.questions.length === 0 ? (
        <Empty
          icon={<ClipboardList className="size-5" aria-hidden="true" />}
          title="No questions published yet"
          description="The study author has not added items to this questionnaire yet."
        />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Card>
            <CardContent className="pt-4">
              <div className="field mb-0">
                <label htmlFor="pub-resp-id">Participant label or code (optional)</label>
                <input
                  id="pub-resp-id"
                  type="text"
                  value={respondentLabel}
                  onChange={(e) => setRespondentLabel(e.target.value)}
                  placeholder="Leave blank for Anonymous"
                />
              </div>
            </CardContent>
          </Card>

          {survey.questions.map((q, idx) => (
            <Card key={q.id}>
              <CardContent className="flex flex-col gap-2.5 pt-4.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="text-[14.5px] font-semibold text-foreground" htmlFor={`q-${q.id}`}>
                    <span className="mr-1.5 font-mono text-xs text-muted-foreground tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {q.title}
                    {q.required && <span className="ml-1 text-destructive" aria-label="required">*</span>}
                  </label>
                </div>
                {q.description && (
                  <p className="m-0 text-[12.5px] text-muted-foreground">{q.description}</p>
                )}

                {q.type === 'short_text' && (
                  <input
                    id={`q-${q.id}`}
                    type="text"
                    required={q.required}
                    value={String(answers[q.id] ?? '')}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Your short answer…"
                  />
                )}

                {q.type === 'paragraph' && (
                  <textarea
                    id={`q-${q.id}`}
                    className="plain"
                    required={q.required}
                    value={String(answers[q.id] ?? '')}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Share your response…"
                  />
                )}

                {q.type === 'multiple_choice' && (
                  <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={q.title}>
                    {q.options.map((opt) => {
                      const checked = answers[q.id] === opt;
                      return (
                        <label
                          key={opt}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13.5px] transition-colors ${
                            checked ? 'border-primary bg-accent/50 font-medium' : 'border-border hover:bg-secondary/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            checked={checked}
                            required={q.required}
                            onChange={() => setAnswers({ ...answers, [q.id]: opt })}
                          />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {q.type === 'checkboxes' && (
                  <div className="flex flex-col gap-1.5">
                    {q.options.map((opt) => {
                      const selected = Array.isArray(answers[q.id]) && (answers[q.id] as string[]).includes(opt);
                      return (
                        <label
                          key={opt}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13.5px] transition-colors ${
                            selected ? 'border-primary bg-accent/50 font-medium' : 'border-border hover:bg-secondary/60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleCheckbox(q.id, opt)}
                          />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {q.type === 'likert_scale' && (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {Array.from(
                        { length: Math.max(2, (q.scale_max || 5) - (q.scale_min || 1) + 1) },
                        (_, offset) => (q.scale_min || 1) + offset,
                      ).map((num) => {
                        const active = Number(answers[q.id]) === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setAnswers({ ...answers, [q.id]: num })}
                            className={`flex min-h-10 min-w-10 flex-1 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums transition-colors ${
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-card text-foreground hover:bg-secondary'
                            }`}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{q.scale_low_label || 'Low'}</span>
                      <span>{q.scale_high_label || 'High'}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}

          {submitErr && <Alert variant="err">{submitErr}</Alert>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="subtle">Powered by Paperwise Research Studio</span>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit response'}
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}
