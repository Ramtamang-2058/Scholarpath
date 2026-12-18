import { BookOpen, FolderOpen, FolderSearch, MoreHorizontal, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import { Alert } from '../components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Empty } from '../components/ui/empty';
import { ErrorState } from '../components/ui/error-state';
import { ProjectsSkeleton } from '../components/ui/page-skeletons';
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
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [docType, setDocType] = useState<'proposal' | 'thesis' | 'research_paper' | 'manuscript'>('proposal');
  const [method, setMethod] = useState<'qualitative' | 'quantitative' | 'mixed'>('qualitative');

  const [query, setQuery] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  const retryLoad = useCallback(async () => {
    setLoadingProjects(true);
    setLoadErr('');
    try {
      const list = await api.projects();
      setProjects(list);
    } catch (e: unknown) {
      setLoadErr(e instanceof Error ? e.message : 'Could not load projects');
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .projects()
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch((e: unknown) => {
        if (active) setLoadErr(e instanceof Error ? e.message : 'Could not load projects');
      })
      .finally(() => {
        if (active) setLoadingProjects(false);
      });
    return () => {
      active = false;
    };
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
      setProjects((prev) => [p, ...prev]);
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
      setProjects((prev) => [p, ...prev]);
      onOpen(p);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Could not seed sample');
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemoveProject() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteTarget.id);
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }

  if (loadingProjects) {
    return <ProjectsSkeleton />;
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filteredProjects = projects.filter((p) => {
    if (!normalizedQuery) return true;
    return (
      p.title.toLowerCase().includes(normalizedQuery) ||
      (p.topic || '').toLowerCase().includes(normalizedQuery) ||
      p.doc_type.toLowerCase().includes(normalizedQuery) ||
      p.method.toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <main className="page-wrap">
      <div className="top">
        <div className="min-w-0">
          <BrandLogo size="lg" />
          <p className="hint mb-0 mt-1.5">
            Structured writing, source-line grounding, and publication-ready formatting for researchers.
          </p>
        </div>
        <div className="row">
          <Button variant="outline" size="sm" onClick={loadSample} disabled={busy}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            Load sample qualitative thesis
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="max-w-[210px]">
                <span className="truncate">{user.email}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onLogout}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid2">
        <form className="card flex flex-col gap-3.5" onSubmit={create}>
          <div>
            <h2 className="m-0">Start a project</h2>
            <p className="tag m-0 mt-1">
              Define your topic, document type, and methodology. Paperwise generates a 10-step research plan.
            </p>
          </div>
          <div className="field mb-0">
            <label htmlFor="p-title">Working title</label>
            <input
              id="p-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Remote learning and student motivation"
            />
          </div>
          <div className="field mb-0">
            <label htmlFor="p-topic">Research question / topic (1–2 sentences)</label>
            <textarea
              id="p-topic"
              className="plain"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What question is this study answering, and in what population or setting?"
            />
          </div>
          <div className="field mb-0">
            <label htmlFor="p-type">Document type</label>
            <select id="p-type" value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
              <option value="proposal">Research proposal (promote to thesis/paper later)</option>
              <option value="thesis">Thesis or dissertation</option>
              <option value="research_paper">Research paper</option>
              <option value="manuscript">Journal manuscript (with declarations &amp; cover letter)</option>
            </select>
          </div>
          <div className="field mb-0">
            <label htmlFor="p-method">Research method</label>
            <select id="p-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="qualitative">Qualitative (Findings by theme)</option>
              <option value="quantitative">Quantitative (Hypotheses &amp; statistics)</option>
              <option value="mixed">Mixed methods (Convergent / sequential)</option>
            </select>
          </div>
          {err && <Alert variant="err">{err}</Alert>}
          <Button disabled={busy} type="submit" className="w-full">
            {busy ? 'Building plan…' : 'Build my plan & open'}
          </Button>
        </form>

        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0">
              Your projects{' '}
              <span className="font-sans text-sm font-normal text-muted-foreground tabular-nums">
                ({projects.length})
              </span>
            </h2>
            {projects.length > 0 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter studies…"
                aria-label="Filter studies"
                className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-[13px] text-foreground sm:w-56"
              />
            )}
          </div>

          {loadErr ? (
            <ErrorState
              title="Could not load your studies"
              message={loadErr}
              onRetry={() => void retryLoad()}
            />
          ) : projects.length === 0 ? (
            <Empty
              icon={<BookOpen className="size-5" aria-hidden="true" />}
              title="No research projects yet"
              description="Create a project on the left or load the sample qualitative thesis to explore an active workspace."
              action={
                <Button variant="outline" size="sm" onClick={loadSample} disabled={busy}>
                  <Plus className="size-4" aria-hidden="true" />
                  Load sample qualitative thesis
                </Button>
              }
            />
          ) : filteredProjects.length === 0 ? (
            <Empty
              icon={<FolderSearch className="size-5" aria-hidden="true" />}
              title={`No studies match "${query.trim()}"`}
              description="Clear the search filter to see all saved projects."
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Clear search
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredProjects.map((p) => (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpen(p)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpen(p);
                    }
                  }}
                  className="card group flex cursor-pointer items-start justify-between gap-3 transition-colors hover:border-primary/60 hover:bg-secondary/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15.5px] font-semibold text-foreground group-hover:text-primary" title={p.title}>
                      {p.title}
                    </div>
                    {p.topic && (
                      <div className="tag mt-1 line-clamp-2" title={p.topic}>
                        {p.topic}
                      </div>
                    )}
                    <div className="row mt-2">
                      <Badge>{p.doc_type.replace('_', ' ')}</Badge>
                      <Badge>{p.method}</Badge>
                      <span className="subtle tabular-nums">
                        Updated {new Date(p.updated_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  <div
                    className="shrink-0"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Project actions for ${p.title}`}
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onOpen(p)}>
                          <FolderOpen className="size-3.5" aria-hidden="true" />
                          Open workspace
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => setDeleteTarget(p)}>
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          Delete project
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `This permanently deletes "${deleteTarget.title}", including all sections, indexed sources, mindmaps, and references.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmRemoveProject();
              }}
            >
              {deleting ? 'Deleting…' : 'Delete project'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
