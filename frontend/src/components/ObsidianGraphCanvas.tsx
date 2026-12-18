import { Network, RefreshCw, Search, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ConceptMapData, ConceptNode, KnowledgeGraphAnalysis } from '../lib/types';
import { Alert } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

const ROLE_COLOR: Record<ConceptNode['role'], string> = {
  question: 'var(--acc)',
  concept: 'var(--ink)',
  evidence: 'var(--ok)',
  method: 'var(--mute)',
  gap: 'var(--warn)',
};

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

  function runRadialForceLayout() {
    if (mapData.nodes.length === 0) return;
    const cx = 420;
    const cy = 280;
    const sorted = [...mapData.nodes].sort((a, b) => (degreeMap[b.id] || 0) - (degreeMap[a.id] || 0));
    const laidOut = sorted.map((n, idx) => {
      if (idx === 0) return { ...n, x: cx - 70, y: cy - 30 };
      const ring = idx <= 6 ? 1 : 2;
      const ringCount = ring === 1 ? Math.min(6, sorted.length - 1) : Math.max(1, sorted.length - 7);
      const posInRing = ring === 1 ? idx - 1 : idx - 7;
      const angle = (posInRing / ringCount) * Math.PI * 2 - Math.PI / 2;
      const radius = ring === 1 ? 185 : 310;
      return {
        ...n,
        x: Math.round(cx + Math.cos(angle) * radius - 70),
        y: Math.round(cy + Math.sin(angle) * radius - 20),
      };
    });
    onAutoLayout(laidOut);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
          <Button variant="outline" size="icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}>
            <ZoomOut className="size-3.5" aria-hidden="true" />
          </Button>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="outline" size="icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}>
            <ZoomIn className="size-3.5" aria-hidden="true" />
          </Button>
          <Button variant="outline" size="sm" onClick={runRadialForceLayout} disabled={mapData.nodes.length === 0}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Cluster layout
          </Button>
          <Button variant="outline" size="sm" onClick={onSyncSourcesAndThemes} disabled={busy}>
            <Network className="size-3.5" aria-hidden="true" />
            Sync sources &amp; themes
          </Button>
          <Button size="sm" onClick={onAnalyzeGraph} disabled={busy || mapData.nodes.length === 0}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            {busy ? 'Analyzing…' : 'Athena Graph Analysis'}
          </Button>
        </div>
      </div>

      {/* Obsidian-style interactive SVG Graph */}
      <div
        className="relative h-[540px] w-full overflow-auto rounded-[10px] border border-border bg-card"
        style={{
          backgroundImage: 'radial-gradient(var(--line) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = (e.clientX - d.startX) / zoom;
          const dy = (e.clientY - d.startY) / zoom;
          onMoveNode(d.id, Math.max(30, Math.round(d.origX + dx)), Math.max(30, Math.round(d.origY + dy)));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
      >
        {mapData.nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
            Generate a Mindmap or click <strong>Sync sources &amp; themes</strong> above to populate your Obsidian-style Knowledge Graph.
          </div>
        ) : (
          <svg
            width={Math.round(920 * zoom)}
            height={Math.round(640 * zoom)}
            viewBox="0 0 920 640"
            className="block select-none"
            role="img"
            aria-label="Obsidian-style qualitative knowledge graph"
          >
            {/* Edges */}
            {visibleEdges.map((edge) => {
              const src = mapData.nodes.find((n) => n.id === edge.source);
              const tgt = mapData.nodes.find((n) => n.id === edge.target);
              if (!src || !tgt) return null;
              const x1 = (src.x || 120) + 70;
              const y1 = (src.y || 120) + 20;
              const x2 = (tgt.x || 260) + 70;
              const y2 = (tgt.y || 180) + 20;
              const highlighted = !focusId || (edge.source === focusId || edge.target === focusId);
              const stroke =
                edge.polarity === 'yes'
                  ? 'var(--ok)'
                  : edge.polarity === 'no'
                    ? 'var(--danger)'
                    : 'var(--subtle)';

              return (
                <g key={edge.id} opacity={highlighted ? 0.9 : 0.16}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={highlighted && focusId ? 2.2 : 1.5}
                    strokeDasharray={edge.polarity === 'no' ? '5 4' : undefined}
                  />
                  {highlighted && (
                    <text
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 4}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--mute)"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {mapData.nodes.map((node) => {
              const cx = (node.x || 120) + 70;
              const cy = (node.y || 120) + 20;
              const deg = degreeMap[node.id] || 0;
              const r = Math.min(22, 9 + deg * 2.1);
              const isSelected = node.id === selectedNodeId;
              const matchesSearch = !query || node.label.toLowerCase().includes(query) || (node.summary || '').toLowerCase().includes(query);
              const inNeighbor = !focusId || neighborIds.has(node.id);
              const opacity = matchesSearch && inNeighbor ? 1 : 0.22;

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
                  {isSelected && (
                    <circle r={r + 5} fill="none" stroke="var(--acc)" strokeWidth={2} opacity={0.65} />
                  )}
                  <circle
                    r={r}
                    fill={ROLE_COLOR[node.role]}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                  <text
                    y={r + 14}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight={isSelected ? '600' : '500'}
                    fill="var(--ink)"
                  >
                    {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                  </text>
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
              <CardTitle className="text-base font-sans font-semibold">Athena Knowledge Graph Synthesis</CardTitle>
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
