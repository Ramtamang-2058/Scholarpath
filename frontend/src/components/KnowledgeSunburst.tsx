import { Moon, Sun } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ConceptMapData, ConceptNode, SourceFile } from '../lib/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

type SunburstLeaf = {
  id: string;
  label: string;
  weight: number;
  summary?: string;
  fileId?: number | null;
  line?: number | null;
};

type SunburstGroup = {
  id: string;
  label: string;
  children: SunburstLeaf[];
  shadeIndex: number;
};

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function describeArcWedge(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number,
): string {
  const span = Math.min(endAngle - startAngle, Math.PI * 1.9999);
  const end = startAngle + span;
  const largeArc = span > Math.PI ? 1 : 0;

  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, end);
  const p3 = polarToCartesian(cx, cy, rInner, end);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

const DARK_SHADES = ['#5e4d8b', '#7c6ab3', '#6b5a9e', '#8c79c9', '#564780', '#9683d6'];
const LIGHT_SHADES = ['#263B7A', '#3A539B', '#4E6AB8', '#335D6E', '#246A4D', '#5B626E'];

export default function KnowledgeSunburst({
  title,
  mapData,
  files,
  themes,
  onSelectNode,
  onOpenLine,
}: {
  title: string;
  mapData: ConceptMapData;
  files: SourceFile[];
  themes: Array<{ key: string; title: string }>;
  onSelectNode?: (nodeId: string) => void;
  onOpenLine?: (fileId: number, line: number | null, pointText: string) => void;
}) {
  const [darkCanvas, setDarkCanvas] = useState(true);
  const [hovered, setHovered] = useState<{ label: string; count: number; sub: string } | null>(null);

  const groups = useMemo<SunburstGroup[]>(() => {
    const nodes = mapData.nodes || [];
    const edges = mapData.edges || [];
    const deg: Record<string, number> = {};
    for (const n of nodes) deg[n.id] = 1;
    for (const e of edges) {
      deg[e.source] = (deg[e.source] || 1) + 1;
      deg[e.target] = (deg[e.target] || 1) + 1;
    }

    const byRole: Record<ConceptNode['role'], { label: string; items: SunburstLeaf[] }> = {
      concept: { label: 'Core Concepts', items: [] },
      evidence: { label: 'Source Evidence', items: [] },
      question: { label: 'Research Focus', items: [] },
      method: { label: 'Methodology', items: [] },
      gap: { label: 'Gaps & Barriers', items: [] },
    };

    for (const n of nodes) {
      byRole[n.role]?.items.push({
        id: n.id,
        label: n.label,
        weight: Math.max(1, deg[n.id] || 1),
        summary: n.summary,
        fileId: n.file_id,
        line: n.line,
      });
    }

    // Include qualitative themes if not already present as concept nodes
    const existingLabels = new Set(nodes.map((n) => n.label.toLowerCase()));
    for (const th of themes) {
      if (!existingLabels.has(th.title.toLowerCase())) {
        byRole.concept.items.push({
          id: `th_${th.key}`,
          label: th.title,
          weight: 2,
          summary: 'Qualitative study theme',
        });
      }
    }

    // Include active source files not yet linked in graph
    for (const f of files.filter((x) => x.status === 'active').slice(0, 12)) {
      if (!existingLabels.has(f.filename.toLowerCase()) && !nodes.some((n) => n.file_id === f.id)) {
        byRole.evidence.items.push({
          id: `file_${f.id}`,
          label: f.filename.slice(0, 26),
          weight: Math.max(1, Math.min(4, Math.ceil((f.line_count || 10) / 80))),
          summary: f.analysis?.stance_reason || `${f.line_count} indexed lines`,
          fileId: f.id,
          line: 1,
        });
      }
    }

    return Object.entries(byRole)
      .filter(([, g]) => g.items.length > 0)
      .map(([role, g], idx) => ({
        id: role,
        label: g.label,
        children: g.items,
        shadeIndex: idx,
      }));
  }, [files, mapData.edges, mapData.nodes, themes]);

  const totalLeaves = groups.reduce((acc, g) => acc + g.children.length, 0);
  const totalWeight = groups.reduce(
    (acc, g) => acc + g.children.reduce((s, c) => s + c.weight, 0),
    0,
  );

  const cx = 290;
  const cy = 290;
  const r0 = 84;
  const r1 = 172;
  const r2 = 264;

  const palette = darkCanvas ? DARK_SHADES : LIGHT_SHADES;
  const bg = darkCanvas ? '#16171b' : 'var(--surface)';
  const strokeColor = darkCanvas ? '#16171b' : 'var(--surface)';
  const ringBorder = darkCanvas ? '#2b2d35' : 'var(--line)';
  const centerTitleColor = darkCanvas ? '#a78bfa' : 'var(--acc)';
  const centerTextColor = darkCanvas ? '#f3f4f6' : 'var(--ink)';
  const centerMuteColor = darkCanvas ? '#9ca3af' : 'var(--mute)';

  const wedges = useMemo(() => {
    if (totalWeight <= 0) return [];
    const items: Array<{
      id: string;
      path: string;
      fill: string;
      label: string;
      sub: string;
      count: number;
      midAngle: number;
      radiusMid: number;
      layer: 1 | 2;
      leaf?: SunburstLeaf;
    }> = [];

    let curAngle = -Math.PI / 2;
    for (const grp of groups) {
      const grpWeight = grp.children.reduce((s, c) => s + c.weight, 0);
      const grpSpan = (grpWeight / totalWeight) * Math.PI * 2;
      const baseColor = palette[grp.shadeIndex % palette.length];

      items.push({
        id: `grp_${grp.id}`,
        path: describeArcWedge(cx, cy, r0, r1, curAngle, curAngle + grpSpan),
        fill: baseColor,
        label: grp.label,
        sub: `${grp.children.length} sub-items`,
        count: grp.children.length,
        midAngle: curAngle + grpSpan / 2,
        radiusMid: (r0 + r1) / 2,
        layer: 1,
      });

      let leafAngle = curAngle;
      grp.children.forEach((leaf, li) => {
        const leafSpan = (leaf.weight / totalWeight) * Math.PI * 2;
        const leafColor = palette[(grp.shadeIndex + (li % 2 === 0 ? 1 : 2)) % palette.length];
        items.push({
          id: leaf.id,
          path: describeArcWedge(cx, cy, r1, r2, leafAngle, leafAngle + leafSpan),
          fill: leafColor,
          label: leaf.label,
          sub: leaf.summary || grp.label,
          count: leaf.weight,
          midAngle: leafAngle + leafSpan / 2,
          radiusMid: (r1 + r2) / 2,
          layer: 2,
          leaf,
        });
        leafAngle += leafSpan;
      });

      curAngle += grpSpan;
    }
    return items;
  }, [groups, palette, totalWeight]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="soft" className="tabular-nums">
            {groups.length} domains · {totalLeaves} sub-items
          </Badge>
          <span className="subtle">Hover any ring slice to inspect · click evidence to read source lines</span>
        </div>
        <Button variant="outline" size="sm" onClick={() => setDarkCanvas((v) => !v)}>
          {darkCanvas ? <Sun className="size-3.5" aria-hidden="true" /> : <Moon className="size-3.5" aria-hidden="true" />}
          {darkCanvas ? 'Light canvas' : 'Dark sunburst'}
        </Button>
      </div>

      <div
        className="flex flex-col items-center justify-center rounded-[10px] p-4"
        style={{ backgroundColor: bg, border: `1px solid ${ringBorder}` }}
      >
        {wedges.length === 0 ? (
          <div className="py-20 text-center text-sm" style={{ color: centerMuteColor }}>
            Add concept nodes, themes, or source files to generate the 2-layer Knowledge Sunburst.
          </div>
        ) : (
          <svg
            viewBox="0 0 580 580"
            className="w-full max-w-[540px] select-none"
            role="img"
            aria-label="2-layer hierarchical knowledge domain sunburst"
          >
            {wedges.map((w) => {
              const isHov = hovered?.label === w.label;
              const lp = polarToCartesian(cx, cy, w.radiusMid, w.midAngle);
              const spanEnough = w.layer === 1 ? w.count >= 1 : w.count / Math.max(1, totalWeight) > 0.035;
              const deg = (w.midAngle * 180) / Math.PI;
              const rot = deg > 90 && deg < 270 ? deg + 180 : deg;

              return (
                <g
                  key={w.id}
                  className={w.leaf ? 'cursor-pointer' : 'cursor-default'}
                  onMouseEnter={() => setHovered({ label: w.label, count: w.count, sub: w.sub })}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (w.leaf?.fileId && onOpenLine) {
                      onOpenLine(w.leaf.fileId, w.leaf.line || 1, w.leaf.summary || w.leaf.label);
                    } else if (w.leaf && onSelectNode) {
                      onSelectNode(w.leaf.id);
                    }
                  }}
                >
                  <path
                    d={w.path}
                    fill={w.fill}
                    stroke={strokeColor}
                    strokeWidth={1.6}
                    opacity={hovered && !isHov ? 0.72 : 0.96}
                  />
                  {spanEnough && (
                    <text
                      x={lp.x}
                      y={lp.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${rot.toFixed(1)} ${lp.x.toFixed(1)} ${lp.y.toFixed(1)})`}
                      fontSize={w.layer === 1 ? '10' : '9'}
                      fontWeight={w.layer === 1 ? '600' : '500'}
                      fill="#ffffff"
                      pointerEvents="none"
                    >
                      {w.label.length > 16 ? `${w.label.slice(0, 15)}…` : w.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Center Hub */}
            <circle cx={cx} cy={cy} r={r0 - 4} fill={bg} stroke={ringBorder} strokeWidth={1.5} />
            <text
              x={cx}
              y={cy - 22}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill={centerTitleColor}
            >
              {hovered ? (hovered.label.length > 20 ? `${hovered.label.slice(0, 19)}…` : hovered.label) : 'Knowledge Domains'}
            </text>
            <text
              x={cx}
              y={cy + 8}
              textAnchor="middle"
              fontSize="28"
              fontWeight="700"
              fill={centerTextColor}
            >
              {hovered ? hovered.count : totalLeaves}
            </text>
            <text x={cx} y={cy + 27} textAnchor="middle" fontSize="10.5" fill={centerMuteColor}>
              {hovered ? (hovered.sub.length > 24 ? `${hovered.sub.slice(0, 23)}…` : hovered.sub) : `${groups.length} domains · 2 layers`}
            </text>
            <text x={cx} y={cy + 42} textAnchor="middle" fontSize="9.5" fill={centerMuteColor}>
              {title.length > 22 ? `${title.slice(0, 21)}…` : title}
            </text>
          </svg>
        )}
      </div>
    </div>
  );
}
