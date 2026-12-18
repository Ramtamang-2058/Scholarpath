import { BarChart3, BookOpen, ChevronRight, ClipboardList, FileCheck2, GitBranch, PenLine, Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Progress } from './ui/progress';
import { type SectionDef, wordCount } from '../lib/docEngine';
import type { ProjectDetail } from '../lib/types';

const BACKMATTER_KEYS = new Set(['acknowledgments', 'declarations', 'cover_letter']);

export default function StageHomeView({
  detail,
  sections,
  textMap,
  onReload,
  onNavigate,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  textMap: Record<string, string>;
  onReload: () => Promise<void>;
  onNavigate: (view: string, secKey?: string) => void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [promoteTarget, setPromoteTarget] = useState<'thesis' | 'research_paper' | 'manuscript'>('thesis');
  const [promoting, setPromoting] = useState(false);
  const [newSecTitle, setNewSecTitle] = useState('');
  const [showAddSec, setShowAddSec] = useState(false);

  const isProposal = project.doc_type === 'proposal';
  const activeFiles = detail.files.filter((f) => f.status === 'active').length;
  const mapNodes = project.concept_map_json?.nodes?.length || 0;

  function wordsFor(sec: SectionDef): number {
    if (sec.themes) {
      return sec.themes.reduce((acc, t) => acc + wordCount(textMap[`${sec.key}.${t.key}`] || ''), 0);
    }
    return wordCount(textMap[sec.key] || '');
  }

  const totalWords = sections.reduce((acc, sec) => acc + wordsFor(sec), 0);
  const startedSections = sections.filter((s) => wordsFor(s) > 0).length;
  const coreSections = sections.filter((s) => !BACKMATTER_KEYS.has(s.key));
  const nextSection =
    coreSections.find((s) => wordsFor(s) === 0) ||
    sections.find((s) => wordsFor(s) === 0) ||
    coreSections[0] ||
    sections[0];
  const nextWords = nextSection ? wordsFor(nextSection) : 0;

  async function promote() {
    setPromoting(true);
    try {
      await api.promoteProject(project.id, promoteTarget);
      await onReload();
      toast(`Proposal unlocked as ${promoteTarget.replace('_', ' ')} — Introduction context carried over`);
    } finally {
      setPromoting(false);
    }
  }

  async function addCustomSection(e: React.FormEvent) {
    e.preventDefault();
    const title = newSecTitle.trim();
    if (!title) return;
    const key = `sec_${Date.now().toString(36).slice(-5)}`;
    const next = [...(project.custom_sections_json || []), { key, title }];
    await api.updateProject(project.id, { custom_sections_json: next });
    setNewSecTitle('');
    setShowAddSec(false);
    await onReload();
    toast(`Added section "${title}"`);
    onNavigate('write', key);
  }

  const tools = [
    {
      id: 'playground',
      title: 'Mindmap & Knowledge Graph',
      desc: 'Obsidian-style graph, Yes/No evidence links & Athena analysis',
      meta: `${mapNodes} node${mapNodes === 1 ? '' : 's'}`,
      icon: GitBranch,
      onClick: () => onNavigate('playground'),
    },
    {
      id: 'sources',
      title: 'Sources & Screening',
      desc: 'Upload papers and inspect line-level evidence',
      meta: `${activeFiles} source${activeFiles === 1 ? '' : 's'}`,
      icon: BookOpen,
      onClick: () => onNavigate('sources'),
    },
    {
      id: 'surveys',
      title: 'Surveys & Google Forms',
      desc: 'Shareable questionnaires, Google Apps Script (.gs) & CSV sync',
      meta: 'Data collection',
      icon: ClipboardList,
      onClick: () => onNavigate('surveys'),
    },
    ...(!isProposal
      ? [
          {
            id: 'data',
            title: 'Data & Analysis Lab',
            desc: 'Run local Excel/SPSS formulas, charts & datasets',
            meta: `${detail.figures.length} figure${detail.figures.length === 1 ? '' : 's'}`,
            icon: BarChart3,
            onClick: () => onNavigate('data'),
          },
          {
            id: 'settings',
            title: 'University Template & Export',
            desc: 'Match .docx styles, run Athena verification & export',
            meta: project.template_json?.custom_template_name ? 'Template set' : 'Default style',
            icon: FileCheck2,
            onClick: () => onNavigate('settings'),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header with single primary CTA */}
      <div className="top mb-0">
        <div className="min-w-0">
          <Badge className="mb-2">
            {isProposal ? 'Stage 1 · Proposal Studio' : `Stage 2 · ${project.doc_type.replace('_', ' ')} Studio`}
          </Badge>
          <h1>{project.title}</h1>
          <p className="hint mb-0">
            {project.topic || 'Select any section in your outline to write, or open a research tool below.'}
          </p>
        </div>
        <div className="row shrink-0">
          <Button variant="outline" size="sm" onClick={() => setShowAddSec(!showAddSec)}>
            <Plus className="size-3.5" aria-hidden="true" />
            Add section
          </Button>
          {nextSection && (
            <Button size="sm" onClick={() => onNavigate('write', nextSection.key)}>
              <PenLine className="size-3.5" aria-hidden="true" />
              {nextWords > 0 ? `Continue ${nextSection.title}` : `Write ${nextSection.title}`}
            </Button>
          )}
        </div>
      </div>

      {showAddSec && (
        <form className="card row" onSubmit={addCustomSection}>
          <input
            type="text"
            value={newSecTitle}
            onChange={(e) => setNewSecTitle(e.target.value)}
            placeholder="New section title (e.g. Ethical Reflections, Case Context)…"
            aria-label="New section title"
          />
          <Button type="submit" size="sm">Create &amp; open</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowAddSec(false)}>
            Cancel
          </Button>
        </form>
      )}

      {/* Sections Outline List (kept cleanly separate from Research Tools) */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
          <div className="flex flex-col gap-0.5">
            <CardTitle>{isProposal ? 'Proposal outline' : 'Manuscript outline'}</CardTitle>
            <CardDescription className="tabular-nums">
              {startedSections} of {sections.length} sections started · {totalWords.toLocaleString()} total words
            </CardDescription>
          </div>
          <div className="w-full sm:w-44">
            <Progress
              value={sections.length > 0 ? (startedSections / sections.length) * 100 : 0}
              label="Manuscript outline completion"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="divide-y divide-border">
            {sections.map((s, idx) => {
              const wc = wordsFor(s);
              const hasProposalBrief = s.key === 'intro' && Boolean(detail.section_states['intro']?.brief_text);
              const isNext = nextSection?.key === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onNavigate('write', s.key)}
                  className="group flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-secondary/55 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                >
                  <span
                    className={`d ${wc > 0 ? 'f' : isNext ? 'cur' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14.5px] font-semibold text-foreground group-hover:text-primary">
                        {s.title}
                      </span>
                      {hasProposalBrief && <Badge variant="ok">Proposal linked</Badge>}
                    </div>
                    <div className="truncate text-[12.5px] text-muted-foreground">
                      {s.hint}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <Badge variant={wc > 0 ? 'ok' : 'default'} className="tabular-nums">
                      {wc > 0 ? `${wc.toLocaleString()} words` : 'Empty'}
                    </Badge>
                    <ChevronRight
                      className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Separate Research Tools Section */}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="m-0">Research tools</h2>
          <span className="subtle">Supporting rooms outside your manuscript sections</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={tool.onClick}
                className="card group flex items-center gap-3.5 text-left transition-colors hover:border-primary/60 hover:bg-secondary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[14px] font-semibold text-foreground group-hover:text-primary">
                      {tool.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums">
                      {tool.meta}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{tool.desc}</div>
                </div>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </section>

      {isProposal && (
        <div className="okbox flex flex-wrap items-center justify-between gap-3.5">
          <div className="min-w-0 flex-1">
            <strong>Finished your Proposal?</strong> Unlock the full study workspace while keeping this exact project and carrying your brief into Introduction.
          </div>
          <div className="row shrink-0">
            <select
              value={promoteTarget}
              onChange={(e) => setPromoteTarget(e.target.value as typeof promoteTarget)}
              aria-label="Choose full study type"
              style={{ width: 175, minHeight: 36 }}
            >
              <option value="thesis">Thesis / Dissertation</option>
              <option value="research_paper">Research paper</option>
              <option value="manuscript">Journal manuscript</option>
            </select>
            <Button variant="outline" size="sm" onClick={promote} disabled={promoting}>
              {promoting ? 'Unlocking…' : 'Unlock full study →'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
