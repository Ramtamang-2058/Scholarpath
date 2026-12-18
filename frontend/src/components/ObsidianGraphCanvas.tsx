import { Eye, EyeOff, Moon, Network, RefreshCw, Search, Sparkles, Sun, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ConceptEdge, ConceptMapData, ConceptNode, KnowledgeGraphAnalysis } from '../lib/types';
import { Alert } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

function computeForceLayout(nodes: ConceptNode[], edges: ConceptEdge[], width = 920, height = 600): ConceptNode[] {
  if (nodes.length === 0) return [];
  const cx = width / 2;
  const cy = height / 2;

  // Deterministic seed positions around center so repeated runs feel stable
  const pos = nodes.map((n, i) => {
    const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2;
    const radius = 80 + (i % 4) * 45;
    return {
      id: n.id,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
  });
  const indexById = new Map(pos.map((p, idx) => [p.id, idx]));

  const validEdges = edges
    .map((e) => ({ s: indexById.get(e.source), t: indexById.get(e.target) }))
    .filter((e): e is { s: number; t: number } => e.s !== undefined && e.t !== undefined && e.s !== e.t);

  const repulsion = Math.max(1800, Math.min(4800, 32000 / Math.max(4, nodes.length)));
  const springLen = nodes.length > 25 ? 78 : 115;

  for (let iter = 0; iter < 150; iter++) {
    // 1. Repulsion between all pairs
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        let dx = pos[j].x - pos[i].x;
        let dy = pos[j].y - pos[i].y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 4) {
          dx = 1.5;
          dy = 1.5;
          distSq = 4.5;
        }
        const dist = Math.sqrt(distSq);
        const force = repulsion / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        pos[i].vx -= fx;
        pos[i].vy -= fy;
        pos[j].vx += fx;
        pos[j].vy += fy;
      }
    }

    // 2. Spring attraction along edges
    for (const e of validEdges) {
      const a = pos[e.s];
      const b = pos[e.t];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = (dist - springLen) * 0.045;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    // 3. Gentle center gravity + damping
    for (const p of pos) {
      p.vx += (cx - p.x) * 0.012;
      p.vy += (cy - p.y) * 0.012;
      p.vx *= 0.82;
      p.vy *= 0.82;
      p.x = Math.max(48, Math.min(width - 48, p.x + p.vx));
      p.y = Math.max(44, Math.min(height - 44, p.y + p.vy));
    }
  }

  return nodes.map((n, idx) => ({
    ...n,
    x: Math.round(pos[idx].x - 70),
    y: Math.round(pos[idx].y - 20),
  }));
}

export default function ObsidianGraphCanvas({
  mapData,
  selectedNodeId,
  onSelectNode,
  onMoveNode,
  onAutoLayout,
  onSyncSourcesAndThemes,
  onAnalyzeGraph,
  onSendBriefToDiscussion,
  analysis,
  busy,
}: {
  mapData: ConceptMapData;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  onMoveNode: (id: string, x: number, y: number) => void;
  onAutoLayout: (nodes: ConceptNode[]) => void;
  onSyncSourcesAndThemes: () => void;
  onAnalyzeGraph: () => void;
  onSendBriefToDiscussion: (briefText: string) => void;
  analysis: KnowledgeGraphAnalysis | null;
  busy: boolean;
}) {
  const [search, setSearch] = useState('');
  const [edgeFilter, setEdgeFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [obsidianDark, setObsidianDark] = useState(true);
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const visibleEdges = useMemo(() => {
    return mapData.edges.filter((e) => edgeFilter === 'all' || e.polarity === edgeFilter);
  }, [edgeFilter, mapData.edges]);

  const degreeMap = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of mapData.nodes) counts[n.id] = 0;
    for (const e of visibleEdges) {
      counts[e.source] = (counts[e.source] || 0) + 1;
      counts[e.target] = (counts[e.target] || 0) + 1;
    }
    return counts;
  }, [mapData.nodes, visibleEdges]);

  const focusId = hoveredId || selectedNodeId;
  const neighborIds = useMemo(() => {
    if (!focusId) return new Set<string>();
    const set = new Set<string>([focusId]);
    for (const e of visibleEdges) {
      if (e.source === focusId) set.add(e.target);
      if (e.target === focusId) set.add(e.source);
    }
    return set;
  }, [focusId, visibleEdges]);

  const query = search.trim().toLowerCase();

  function nodeColor(role: ConceptNode['role'], deg: number) {
    if (obsidianDark) {
      if (role === 'evidence' || role === 'question') return '#34d399'; // Obsidian emerald hub
      if (role === 'gap') return '#f59e0b';
      if (deg >= 2 || role === 'concept') return '#d1d5db'; // Bright concept silver
      return '#64748b'; // Muted peripheral leaf
    }
    if (role === 'evidence') return 'var(--ok)';
    if (role === 'question') return 'var(--acc)';
    if (role === 'gap') return 'var(--warn)';
    if (role === 'concept') return 'var(--ink)';
    return 'var(--mute)';
  }

  const canvasBg = obsidianDark ? '#1a1c20' : 'var(--surface)';
  const canvasBorder = obsidianDark ? '#2c3038' : 'var(--line)';
  const baseEdgeColor = obsidianDark ? '#3e434d' : 'var(--line)';
  const labelColor = obsidianDark ? '#e5e7eb' : 'var(--ink)';
  const muteLabelColor = obsidianDark ? '#9ca3af' : 'var(--mute)';

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Spotlight graph node…"
              aria-label="Spotlight graph node"
              className="w-48 pl-8"
              style={{ minHeight: 34 }}
            />
          </div>
          <div className="seg" role="tablist" aria-label="Graph edge polarity filter">
            {(['all', 'yes', 'no'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={edgeFilter === f}
                className={`seg-btn${edgeFilter === f ? ' on' : ''}`}
                onClick={() => setEdgeFilter(f)}
              >
                {f === 'all' ? 'All links' : f === 'yes' ? 'Yes' : 'No'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setObsidianDark((v) => !v)}
            title="Toggle Obsidian dark canvas"
          >
            {obsidianDark ? <Sun className="size-3.5" aria-hidden="true" /> : <Moon className="size-3.5" aria-hidden="true" />}
            {obsidianDark ? 'Light canvas' : 'Obsidian dark'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAllLabels((v) => !v)}
            title="Toggle all node labels"
          >
            {showAllLabels ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
            {showAllLabels ? 'Focus labels' : 'All labels'}
          </Button>
          <Button variant="outline" size="icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}>
            <ZoomOut className="size-3.5" aria-hidden="true" />
          </Button>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="outline" size="icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}>
            <ZoomIn className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onAutoLayout(computeForceLayout(mapData.nodes, visibleEdges))}
            disabled={mapData.nodes.length === 0}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Physics layout
          </Button>
          <Button variant="outline" size="sm" onClick={onSyncSourcesAndThemes} disabled={busy}>
            <Network className="size-3.5" aria-hidden="true" />
            Sync study graph
          </Button>
          <Button size="sm" onClick={onAnalyzeGraph} disabled={busy || mapData.nodes.length === 0}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            {busy ? 'Analyzing…' : 'Athena Graph Analysis'}
          </Button>
        </div>
      </div>

      {/* Obsidian-style Force Constellation SVG */}
      <div
        className="relative h-[540px] w-full overflow-auto rounded-[10px]"
        style={{
          backgroundColor: canvasBg,
          border: `1px solid ${canvasBorder}`,
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = (e.clientX - d.startX) / zoom;
          const dy = (e.clientY - d.startY) / zoom;
          onMoveNode(d.id, Math.max(24, Math.round(d.origX + dx)), Math.max(24, Math.round(d.origY + dy)));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
      >
        {mapData.nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm" style={{ color: muteLabelColor }}>
            Click <strong className="mx-1">Sync study graph</strong> or <strong className="mx-1">Generate from topic &amp; sources</strong> to build your Obsidian-style constellation.
          </div>
        ) : (
          <svg
            width={Math.round(920 * zoom)}
            height={Math.round(600 * zoom)}
            viewBox="0 0 920 600"
            className="block select-none"
            role="img"
            aria-label="Obsidian-style qualitative knowledge graph"
          >
            {/* Hairline Edges */}
            {visibleEdges.map((edge) => {
              const src = mapData.nodes.find((n) => n.id === edge.source);
              const tgt = mapData.nodes.find((n) => n.id === edge.target);
              if (!src || !tgt) return null;
              const x1 = (src.x || 120) + 70;
              const y1 = (src.y || 120) + 20;
              const x2 = (tgt.x || 260) + 70;
              const y2 = (tgt.y || 180) + 20;
              const isFocusEdge = !focusId || edge.source === focusId || edge.target === focusId;
              const stroke =
                focusId && isFocusEdge
                  ? edge.polarity === 'yes'
                    ? '#34d399'
                    : edge.polarity === 'no'
                      ? '#f59e0b'
                      : '#93a8f4'
                  : edge.polarity === 'no'
                    ? '#b45309'
                    : baseEdgeColor;

              return (
                <g key={edge.id} opacity={focusId ? (isFocusEdge ? 0.92 : 0.14) : 0.72}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={focusId && isFocusEdge ? 1.8 : 1}
                    strokeDasharray={edge.polarity === 'no' ? '4 4' : undefined}
                  />
                  {focusId && isFocusEdge && (
                    <text
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 4}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill={muteLabelColor}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Constellation Nodes */}
            {mapData.nodes.map((node) => {
              const cx = (node.x || 120) + 70;
              const cy = (node.y || 120) + 20;
              const deg = degreeMap[node.id] || 0;
              const r = Math.min(15, 4.5 + deg * 1.6);
              const isSelected = node.id === selectedNodeId;
              const isHovered = node.id === hoveredId;
              const matchesSearch =
                !query ||
                node.label.toLowerCase().includes(query) ||
                (node.summary || '').toLowerCase().includes(query);
              const inNeighbor = !focusId || neighborIds.has(node.id);
              const opacity = matchesSearch && inNeighbor ? 1 : 0.18;
              const showLabel =
                showAllLabels ||
                isSelected ||
                isHovered ||
                Boolean(query && matchesSearch) ||
                (focusId ? neighborIds.has(node.id) : deg >= 2 || mapData.nodes.length <= 16);

              return (
                <g
                  key={node.id}
                  transform={`translate(${cx}, ${cy})`}
                  opacity={opacity}
                  className="cursor-grab"
                  onPointerEnter={() => setHoveredId(node.id)}
                  onPointerLeave={() => setHoveredId(null)}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectNode(node.id);
                    dragRef.current = {
                      id: node.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: node.x || 120,
                      origY: node.y || 120,
                    };
                  }}
                >
                  {(isSelected || isHovered) && (
                    <circle r={r + 4.5} fill="none" stroke="#34d399" strokeWidth={1.6} opacity={0.8} />
                  )}
                  <circle r={r} fill={nodeColor(node.role, deg)} />
                  {showLabel && (
                    <text
                      y={r + 13}
                      textAnchor="middle"
                      fontSize={isSelected || isHovered ? '11.5' : '10.5'}
                      fontWeight={isSelected || isHovered ? '600' : '400'}
                      fill={isSelected || isHovered ? labelColor : muteLabelColor}
                    >
                      {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Athena Knowledge Graph Analysis Synthesis */}
      {analysis && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <CardTitle className="font-sans text-base font-semibold">Athena Knowledge Graph Synthesis</CardTitle>
              <CardDescription className="tabular-nums">
                {analysis.node_count} nodes · {analysis.edge_count} links ({analysis.yes_count} Yes · {analysis.no_count} No)
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onSendBriefToDiscussion(analysis.discussion_brief)}
            >
              Send synthesis to Discussion brief
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 pt-4">
            <Alert variant="info" className="whitespace-pre-wrap">
              {analysis.discussion_brief}
            </Alert>
            <div className="flex flex-wrap gap-1.5">
              {analysis.hubs.map((h) => (
                <Badge key={h.id} variant="soft" className="tabular-nums">
                  {h.label} · {h.degree} links
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
