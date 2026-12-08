import type { Figure, Reference, TemplateConfig, ThemeDef } from './types';

export type SectionDef = {
  key: string;
  title: string;
  hint: string;
  keepOut?: string;
  themes?: ThemeDef[];
};

export const FONT_STACKS: Record<string, string> = {
  Newsreader: '"Newsreader", Georgia, serif',
  Georgia: 'Georgia, serif',
  'Times New Roman': '"Times New Roman", Times, serif',
  'Instrument Sans': '"Instrument Sans", system-ui, sans-serif',
};

export const MARGIN_MIN = 0.25;
export const MARGIN_MAX = 3.0;

export function clampMargin(raw: unknown, fallback = 1.25): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback)
      ? Math.round(Math.min(MARGIN_MAX, Math.max(MARGIN_MIN, fallback)) * 100) / 100
      : 1.25;
  if (raw === null || raw === undefined || typeof raw === 'boolean') {
    return safeFallback;
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return safeFallback;
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) {
    return safeFallback;
  }
  const clamped = Math.min(MARGIN_MAX, Math.max(MARGIN_MIN, num));
  return Math.round(clamped * 100) / 100;
}

export function formatMargin(val: number): string {
  const clamped = clampMargin(val, 1.25);
  return String(Number(clamped.toFixed(2)));
}

export function resolveMargins(tpl?: Partial<TemplateConfig>): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const base = clampMargin(tpl?.margin, 1.25);
  return {
    top: clampMargin(tpl?.margin_top, base),
    bottom: clampMargin(tpl?.margin_bottom, base),
    left: clampMargin(tpl?.margin_left, base),
    right: clampMargin(tpl?.margin_right, base),
  };
}

export const MARGIN_PRESETS: Array<{ label: string; value: string; inches: number }> = [
  { label: 'Narrow', value: '0.5', inches: 0.5 },
  { label: 'Standard', value: '1', inches: 1 },
  { label: 'Normal', value: '1.25', inches: 1.25 },
  { label: 'Wide', value: '1.5', inches: 1.5 },
];

export const TEMPLATE_PRESETS: Record<string, Partial<TemplateConfig>> = {
  'Thesis standard': {
    font: 'Times New Roman',
    size: 12,
    lh: '1.5',
    margin: '1.25',
    margin_top: '1.25',
    margin_bottom: '1.25',
    margin_left: '1.25',
    margin_right: '1.25',
  },
  'Journal article': {
    font: 'Newsreader',
    size: 11,
    lh: '1.15',
    margin: '1',
    margin_top: '1',
    margin_bottom: '1',
    margin_left: '1',
    margin_right: '1',
  },
  Report: {
    font: 'Instrument Sans',
    size: 11,
    lh: '1.5',
    margin: '1',
    margin_top: '1',
    margin_bottom: '1',
    margin_left: '1',
    margin_right: '1',
  },
};

export function getSectionsForProject(
  docType: string,
  method: string,
  themes: ThemeDef[],
  customSections: ThemeDef[] = [],
): SectionDef[] {
  const resultsTitle = method === 'qualitative' ? 'Findings' : 'Results';
  const resultsHint =
    method === 'qualitative'
      ? 'Organise by theme, short participant quotes, codes not names, charts and tables.'
      : method === 'quantitative'
      ? 'Descriptives first, test statistic, p value, effect size, confidence interval, tables and figures.'
      : 'Report quantitative and qualitative strands, joint displays, and where they converge or differ.';

  const methodsHint =
    method === 'quantitative'
      ? 'Design, population and sampling, variables, instruments, statistical tests, ethics.'
      : method === 'mixed'
      ? 'Mixed-methods design, both strands, integration strategy, and ethics.'
      : 'Qualitative approach, participant selection, data collection, coding, trustworthiness, ethics.';

  const introHint =
    method === 'quantitative'
      ? 'Background, research gap, and explicit hypotheses.'
      : method === 'mixed'
      ? 'Background, problem statement, research questions and hypotheses.'
      : 'Background, the problem, and your qualitative research questions.';

  const activeThemes = themes.length
    ? themes
    : [
        { key: 'a', title: 'Devices and access' },
        { key: 'r', title: 'Daily routine' },
        { key: 's', title: 'Family and teacher support' },
      ];

  const appendCustom = (base: SectionDef[]): SectionDef[] => {
    if (!customSections || customSections.length === 0) return base;
    const extra: SectionDef[] = customSections.map((cs) => ({
      key: cs.key,
      title: cs.title,
      hint: 'Custom researcher section.',
    }));
    return [...base, ...extra];
  };

  if (docType === 'proposal') {
    return appendCustom([
      { key: 'title_rationale', title: 'Title & background', hint: 'Context, significance, and why this study matters right now.' },
      { key: 'problem_statement', title: 'Problem statement & gap', hint: 'Specific unresolved gap supported by evidence.' },
      { key: 'objectives', title: 'Research questions & objectives', hint: 'Primary aim, specific objectives, or testable hypotheses.' },
      { key: 'lit', title: 'Preliminary literature review', hint: 'Key papers, debates, and themes framing your proposal.', themes: activeThemes },
      { key: 'methods', title: 'Proposed methodology & ethics', hint: methodsHint },
      { key: 'timeline', title: 'Work plan & resources', hint: 'Phased schedule, data tools, and ethical/budget readiness.' },
    ]);
  }

  if (docType === 'research_paper') {
    return appendCustom([
      { key: 'abstract', title: 'Abstract', hint: 'Write near the end (appears first on export).' },
      { key: 'intro', title: 'Introduction', hint: introHint },
      { key: 'lit', title: 'Literature review', hint: 'Papers, quotes and themes. Charts and tables belong in Findings/Results.', themes: activeThemes },
      { key: 'methods', title: 'Methods', hint: methodsHint },
      { key: 'findings', title: resultsTitle, hint: resultsHint },
      { key: 'discussion', title: 'Discussion', hint: 'Interpret findings against reviewed papers, limitations, and implications.' },
      { key: 'conclusion', title: 'Conclusion', hint: 'What the reader should take away.' },
    ]);
  }

  if (docType === 'manuscript') {
    return appendCustom([
      { key: 'abstract', title: 'Abstract', hint: 'Structured or unstructured journal abstract (appears first on export).' },
      { key: 'intro', title: 'Introduction', hint: introHint },
      { key: 'methods', title: 'Methods', hint: methodsHint },
      { key: 'findings', title: resultsTitle, hint: resultsHint },
      { key: 'discussion', title: 'Discussion', hint: 'Interpret findings against reviewed papers, limitations, and implications.' },
      { key: 'conclusion', title: 'Conclusion', hint: 'Core contribution and practical takeaway.' },
      { key: 'declarations', title: 'Declarations', hint: 'Funding, ethics approval, competing interests, and data availability.' },
      { key: 'cover_letter', title: 'Cover letter', hint: 'Why this manuscript fits the journal scope and readership.' },
    ]);
  }

  // thesis
  return appendCustom([
    { key: 'abstract', title: 'Abstract', hint: 'Write last; exported in the front matter.' },
    { key: 'acknowledgments', title: 'Acknowledgments', hint: 'Thank supervisors, participants, and funding bodies.' },
    { key: 'intro', title: 'Introduction', hint: introHint },
    { key: 'lit', title: 'Literature review', hint: 'Papers, quotes and themes. Charts and tables go in Findings/Results.', themes: activeThemes },
    { key: 'framework', title: 'Theoretical framework', hint: 'Core theory, constructs, and analytical lens.' },
    { key: 'methods', title: 'Methodology', hint: methodsHint },
    { key: 'findings', title: resultsTitle, hint: resultsHint },
    { key: 'discussion', title: 'Discussion', hint: 'Your themes or results linked back to literature and theory.' },
    { key: 'conclusion', title: 'Conclusion and recommendations', hint: 'Final synthesis, practical recommendations, and future work.' },
    { key: 'appendices', title: 'Appendices', hint: 'Interview guides, instruments, or supplementary tables.' },
  ]);
}

export function applyThemeMode(themeMode: string) {
  const root = document.documentElement;
  if (themeMode === 'auto') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', themeMode);
  }
}

export function applyTemplateStyles(tpl: TemplateConfig) {
  const root = document.documentElement;
  root.style.setProperty('--wf', FONT_STACKS[tpl.font] || FONT_STACKS.Newsreader);
  root.style.setProperty('--wsz', `${(tpl.size || 12) * 1.5}px`);
  root.style.setProperty('--wlh', String(parseFloat(tpl.lh || '1.5')));
  root.style.setProperty('--wps', `${parseFloat(tpl.ps || '6') * 1.5}px`);

  const { top, bottom, left, right } = resolveMargins(tpl);
  root.style.setProperty('--wmt', `${Math.round(top * 40)}px`);
  root.style.setProperty('--wmb', `${Math.round(bottom * 40)}px`);
  root.style.setProperty('--wml', `${Math.round(left * 40)}px`);
  root.style.setProperty('--wmr', `${Math.round(right * 40)}px`);

  let styleEl = document.getElementById('pw-print-page') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'pw-print-page';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { margin: ${top}in ${right}in ${bottom}in ${left}in; } }`;
}

export function applyThemeAndTemplate(themeMode: string, tpl: TemplateConfig) {
  applyThemeMode(themeMode);
  applyTemplateStyles(tpl);
}

export function escHtml(s: string): string {
  return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));
}

export function renderMathML(src: string, block = false): string {
  let i = 0;
  const n = src.length;
  const G: Record<string, string> = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ',
    lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω',
    Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω',
  };
  const OP: Record<string, string> = {
    times: '×', cdot: '·', leq: '≤', geq: '≥', neq: '≠', approx: '≈', pm: '±',
    infty: '∞', partial: '∂', sum: '∑', int: '∫', prod: '∏', to: '→', rightarrow: '→',
  };
  const FN = new Set(['ln', 'log', 'sin', 'cos', 'tan', 'exp', 'min', 'max']);

  function ws() {
    while (src.charAt(i) === ' ') i++;
  }
  function seq(stop: string | null): string {
    let o = '';
    while (i < n && src.charAt(i) !== stop) {
      const a = atom();
      if (a) o += a;
    }
    return `<mrow>${o}</mrow>`;
  }
  function one(): string {
    ws();
    if (src.charAt(i) === '{') {
      i++;
      const r = seq('}');
      i++;
      return r;
    }
    return base() || '<mrow></mrow>';
  }
  function base(): string {
    const c = src.charAt(i);
    if (c === ' ') { i++; return ''; }
    if (c === '{') { i++; const r = seq('}'); i++; return r; }
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(src.slice(i));
      if (!m) { i++; return '<mo>\\</mo>'; }
      i += m[0].length;
      const k = m[1];
      if (k === 'frac') { const a = one(); const b = one(); return `<mfrac>${a}${b}</mfrac>`; }
      if (k === 'sqrt') return `<msqrt>${one()}</msqrt>`;
      if (G[k]) return `<mi>${G[k]}</mi>`;
      if (OP[k]) return `<mo${k === 'sum' || k === 'int' || k === 'prod' ? ' largeop="true"' : ''}>${OP[k]}</mo>`;
      if (FN.has(k)) return `<mi mathvariant="normal">${k}</mi>`;
      return `<mi>${escHtml(k)}</mi>`;
    }
    const m2 = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i));
    if (m2) { i += m2[0].length; return `<mn>${m2[0]}</mn>`; }
    if (/[A-Za-z]/.test(c)) { i++; return `<mi>${c}</mi>`; }
    i++;
    return `<mo>${c === '-' ? '−' : escHtml(c)}</mo>`;
  }
  function atom(): string {
    const b = base();
    if (!b) return '';
    let sb: string | null = null;
    let sp: string | null = null;
    for (;;) {
      ws();
      const c = src.charAt(i);
      if (c === '_' && sb === null) { i++; sb = one(); }
      else if (c === '^' && sp === null) { i++; sp = one(); }
      else break;
    }
    if (sb !== null && sp !== null) return `<msubsup>${b}${sb}${sp}</msubsup>`;
    if (sb !== null) return `<msub>${b}${sb}</msub>`;
    if (sp !== null) return `<msup>${b}${sp}</msup>`;
    return b;
  }
  return `<math${block ? ' display="block"' : ''}>${seq(null)}</math>`;
}

export function wordCount(s: string): number {
  const t = (s || '').trim();
  return t ? t.split(/\s+/).length : 0;
}

export function computeFigureNumbers(
  sections: SectionDef[],
  figures: Figure[],
  numMode: 'doc' | 'chap',
): Record<string, string> {
  const counts: Record<string, number> = { figure: 0, table: 0, equation: 0 };
  const map: Record<string, string> = {};
  const byChap = numMode === 'chap';
  const sorted = [...figures].sort((a, b) => (a.order - b.order) || (a.id - b.id));
  const assigned = new Set<number>();

  sections.forEach((sec, si) => {
    if (byChap) {
      counts.figure = 0;
      counts.table = 0;
      counts.equation = 0;
    }
    sorted
      .filter((f) => f.section_key === sec.key || f.section_key.startsWith(`${sec.key}.`))
      .forEach((f) => {
        assigned.add(f.id);
        counts[f.kind] = (counts[f.kind] || 0) + 1;
        const prefix = f.kind.charAt(0).toUpperCase() + f.kind.slice(1);
        const key = f.ref_key || `o${f.id}`;
        map[key] = `${prefix} ${byChap ? `${si + 1}.` : ''}${counts[f.kind]}`;
      });
  });

  const orphaned = sorted.filter((f) => !assigned.has(f.id));
  if (orphaned.length > 0) {
    if (byChap) {
      counts.figure = 0;
      counts.table = 0;
      counts.equation = 0;
    }
    orphaned.forEach((f) => {
      counts[f.kind] = (counts[f.kind] || 0) + 1;
      const prefix = f.kind.charAt(0).toUpperCase() + f.kind.slice(1);
      const key = f.ref_key || `o${f.id}`;
      map[key] = `${prefix} ${byChap ? `${sections.length + 1}.` : ''}${counts[f.kind]}`;
    });
  }

  return map;
}

export type OutlineEntry = {
  level: number;
  num: string;
  title: string;
  secKey: string;
  subKey: string | null;
  page: number;
};

export function computeOutline(
  sections: SectionDef[],
  textMap: Record<string, string>,
  tpl: TemplateConfig,
): { entries: OutlineEntry[]; headingMap: Record<string, string>; sectionStartPages: Record<string, number> } {
  const entries: OutlineEntry[] = [];
  const headingMap: Record<string, string> = {};
  const sectionStartPages: Record<string, number> = {};
  const c = [0, 0, 0, 0, 0];
  let start = 1;
  const wpp = Math.max(120, Math.round(500 * (12 / (tpl.size || 12)) * (1.15 / parseFloat(tpl.lh || '1.5'))));

  sections.forEach((sec, si) => {
    let words = 0;
    c[1] = si + 1;
    c[2] = 0;
    c[3] = 0;
    c[4] = 0;
    sectionStartPages[sec.key] = start;
    entries.push({ level: 1, num: String(si + 1), title: sec.title, secKey: sec.key, subKey: null, page: start });

    const scanLines = (key: string, base: number, subKey: string | null) => {
      (textMap[key] || '').split('\n').forEach((ln, ix) => {
        const m = /^(#{1,2})\s+(.+)$/.exec(ln);
        if (m) {
          const L = Math.min(4, base + m[1].length - 1);
          c[L]++;
          for (let q = L + 1; q < 5; q++) c[q] = 0;
          const num = c.slice(1, L + 1).join('.');
          headingMap[`${key}:${ix}`] = num;
          entries.push({
            level: L,
            num,
            title: m[2],
            secKey: sec.key,
            subKey,
            page: start + Math.floor(words / wpp),
          });
        }
        words += wordCount(ln);
      });
    };

    if (sec.themes) {
      sec.themes.forEach((th) => {
        c[2]++;
        c[3] = 0;
        c[4] = 0;
        entries.push({
          level: 2,
          num: `${c[1]}.${c[2]}`,
          title: th.title,
          secKey: sec.key,
          subKey: th.key,
          page: start + Math.floor(words / wpp),
        });
        scanLines(`${sec.key}.${th.key}`, 3, th.key);
      });
    } else {
      scanLines(sec.key, 2, null);
    }
    start += Math.max(1, Math.ceil(words / wpp));
  });

  return { entries, headingMap, sectionStartPages };
}

export function computeCiteOrder(sections: SectionDef[], textMap: Record<string, string>): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  sections.forEach((sec) => {
    const keys = sec.themes ? sec.themes.map((t) => `${sec.key}.${t.key}`) : [sec.key];
    keys.forEach((k) => {
      const txt = textMap[k] || '';
      const re = /\(\(([\w,-]+)\)\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(txt)) !== null) {
        m[1].split(',').forEach((id) => {
          const clean = id.trim();
          if (clean && !seen.has(clean)) {
            seen.add(clean);
            order.push(clean);
          }
        });
      }
    });
  });
  return order;
}

export function formatCiteLabel(
  ids: string[],
  refs: Reference[],
  order: string[],
  style: 'ay' | 'num',
): string {
  const byKey = new Map(refs.map((r) => [r.cite_key, r]));
  if (style === 'num') {
    const nums = ids.map((id) => {
      if (!byKey.has(id)) return '?';
      const idx = order.indexOf(id);
      return idx >= 0 ? String(idx + 1) : '?';
    });
    return `[${nums.join(', ')}]`;
  }
  const parts = ids.map((id) => {
    const r = byKey.get(id);
    return r ? `${r.authors}, ${r.year}` : '?';
  });
  return `(${parts.join('; ')})`;
}

export type DiffPart = { kind: 'same' | 'add' | 'del'; text: string };

export function computeWordDiff(oldText: string, newText: string): DiffPart[] {
  const x = oldText.split(/(\s+)/).filter(Boolean);
  const y = newText.split(/(\s+)/).filter(Boolean);
  if (x.length > 700 || y.length > 700) {
    return [{ kind: 'same', text: newText }];
  }
  const n = x.length;
  const m = y.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const out: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: 'same', text: y[j] });
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) {
      out.push({ kind: 'del', text: x[i++] });
    } else {
      out.push({ kind: 'add', text: y[j++] });
    }
  }
  while (i < n) out.push({ kind: 'del', text: x[i++] });
  while (j < m) out.push({ kind: 'add', text: y[j++] });
  return out;
}
