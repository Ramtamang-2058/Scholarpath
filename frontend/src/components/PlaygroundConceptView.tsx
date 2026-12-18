import { useRef, useState } from 'react';
import { api } from '../api/client';
import type { SectionDef } from '../lib/docEngine';
import type { ConceptEdge, ConceptMapData, ConceptNode, HumanizeResponse, KnowledgeGraphAnalysis, ProjectDetail } from '../lib/types';
import KnowledgeSunburst from './KnowledgeSunburst';
import ObsidianGraphCanvas from './ObsidianGraphCanvas';

export type PlaygroundTab = 'map' | 'scratchpad';

const ROLE_LABELS: Record<ConceptNode['role'], string> = {
  question: 'Question',
  concept: 'Concept',
  evidence: 'Evidence',
  method: 'Method',
  gap: 'Gap',
};

export default function PlaygroundConceptView({
  detail,
  sections,
  tab,
  setTab,
  onReload,
  onOpenLine,
  onCopyToSection,
  toast,
}: {
  detail: ProjectDetail;
  sections: SectionDef[];
  tab: PlaygroundTab;
  setTab: (t: PlaygroundTab) => void;
  onReload: () => Promise<void>;
  onOpenLine: (fileId: number, line: number | null, pointText: string) => void;
  onCopyToSection: (secKey: string, title: string, textToAppend: string) => Promise<void> | void;
  toast: (msg: string) => void;
}) {
  const { project } = detail;
  const [mapData, setMapData] = useState<ConceptMapData>(() => project.concept_map_json || { nodes: [], edges: [] });
  const [prevMapJson, setPrevMapJson] = useState(project.concept_map_json);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    project.concept_map_json?.nodes?.[0]?.id ?? null,
  );
  const [mapBusy, setMapBusy] = useState(false);

  if (project.concept_map_json !== prevMapJson) {
    setPrevMapJson(project.concept_map_json);
    setMapData(project.concept_map_json || { nodes: [], edges: [] });
  }

  // Add node & edge controls
  const [newLabel, setNewLabel] = useState('');
  const [newRole, setNewRole] = useState<ConceptNode['role']>('concept');
  const [connectTarget, setConnectTarget] = useState('');
  const [connectLabel, setConnectLabel] = useState('Yes · supports');
  const [connectPolarity, setConnectPolarity] = useState<'yes' | 'no' | 'neutral'>('yes');
  const [edgeFilter, setEdgeFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [briefTargetSec, setBriefTargetSec] = useState(sections[0]?.key || 'intro');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [mapMode, setMapMode] = useState<'board' | 'graph' | 'sunburst'>('graph');
  const [graphAnalysis, setGraphAnalysis] = useState<KnowledgeGraphAnalysis | null>(null);

  // Scratchpad & Humanizer state
  const [scratch, setScratch] = useState(project.playground_text || '');
  const [prevPropScratch, setPrevPropScratch] = useState(project.playground_text || '');
  const [scratchSaved, setScratchSaved] = useState('Saved');
  const [voiceResult, setVoiceResult] = useState<HumanizeResponse | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [copyTargetSec, setCopyTargetSec] = useState(sections[0]?.key || 'intro');

  if ((project.playground_text || '') !== prevPropScratch) {
    setPrevPropScratch(project.playground_text || '');
    setScratch(project.playground_text || '');
  }

  const scratchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  const selectedNode = mapData.nodes.find((n) => n.id === selectedNodeId) || mapData.nodes[0] || null;

  async function saveMap(next: ConceptMapData) {
    setMapData(next);
    await api.updateProject(project.id, { concept_map_json: next });
  }

  async function syncSourcesAndThemesIntoGraph() {
    const existingLabels = new Set(mapData.nodes.map((n) => n.label.toLowerCase()));
    const nextNodes = [...mapData.nodes];
    const nextEdges = [...mapData.edges];
    const anchorId =
      nextNodes.find((n) => n.role === 'question')?.id || nextNodes[0]?.id || 'n_root';

    if (nextNodes.length === 0) {
      nextNodes.push({
        id: 'n_root',
        label: project.title.slice(0, 48) || 'Research Focus',
        role: 'question',
        summary: project.topic || '',
        x: 350,
        y: 220,
      });
    }

    let added = 0;
    for (const th of project.themes_json || []) {
      if (existingLabels.has(th.title.toLowerCase())) continue;
      const nid = `n_th_${th.key}`;
      nextNodes.push({
        id: nid,
        label: th.title,
        role: 'concept',
        summary: `Qualitative theme from study plan`,
        x: 110 + (nextNodes.length % 4) * 190,
        y: 80 + Math.floor(nextNodes.length / 4) * 140,
      });
      nextEdges.push({
        id: `e_th_${th.key}`,
        source: nid,
        target: anchorId,
        label: 'theme',
        polarity: 'yes',
      });
      existingLabels.add(th.title.toLowerCase());
      added++;
    }

    for (const f of detail.files.filter((x) => x.status === 'active').slice(0, 8)) {
      const shortName = f.filename.slice(0, 28);
      if (existingLabels.has(shortName.toLowerCase())) continue;
      const nid = `n_src_${f.id}`;
      nextNodes.push({
        id: nid,
        label: shortName,
        role: 'evidence',
        summary: f.analysis?.stance_reason || `${f.line_count} indexed lines`,
        file_id: f.id,
        filename: f.filename,
        line: 1,
        x: 90 + (nextNodes.length % 4) * 190,
        y: 90 + Math.floor(nextNodes.length / 4) * 140,
      });
      nextEdges.push({
        id: `e_src_${f.id}`,
        source: nid,
        target: anchorId,
        label: f.analysis?.agree === 'disagree' ? 'No · tension' : 'Yes · evidence',
        polarity: f.analysis?.agree === 'disagree' ? 'no' : 'yes',
      });
      existingLabels.add(shortName.toLowerCase());
      added++;
    }

    await saveMap({ nodes: nextNodes, edges: nextEdges });
    toast(added > 0 ? `Synced ${added} theme/source nodes into Knowledge Graph` : 'All active themes and sources are already in the graph');
  }

  async function runGraphAnalysis() {
    setMapBusy(true);
    try {
      const res = await api.analyzeKnowledgeGraph(project.id);
      setGraphAnalysis(res);
      toast('Athena analyzed Knowledge Graph');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Graph analysis failed');
    } finally {
      setMapBusy(false);
    }
  }

  async function sendAnalysisToDiscussion(briefText: string) {
    const targetSec = sections.find((s) => s.key === 'discussion') ? 'discussion' : sections[0]?.key || 'intro';
    await api.updateSectionState(project.id, targetSec, {
      brief_text: briefText,
      brief_finalized: true,
    });
    await onReload();
    toast(`Knowledge Graph synthesis sent to ${targetSec} brief`);
  }

  async function generateMap() {
    setMapBusy(true);
    try {
      const res = await api.generateConceptMap(project.id);
      setMapData(res);
      setSelectedNodeId(res.nodes[0]?.id ?? null);
      await onReload();
      toast(res.note || 'Concept map generated');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Could not generate concept map');
    } finally {
      setMapBusy(false);
    }
  }

  async function addNode(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const idx = mapData.nodes.length;
    const node: ConceptNode = {
      id: `n_${Date.now().toString(36)}`,
      label: newLabel.trim(),
      role: newRole,
      summary: '',
      x: 80 + (idx % 3) * 250,
      y: 60 + Math.floor(idx / 3) * 145,
    };
    const next: ConceptMapData = {
      nodes: [...mapData.nodes, node],
      edges: mapData.edges,
    };
    setNewLabel('');
    setSelectedNodeId(node.id);
    await saveMap(next);
    toast('Concept node added');
  }

  async function updateSelectedNode(patch: Partial<ConceptNode>) {
    if (!selectedNode) return;
    const next: ConceptMapData = {
      ...mapData,
      nodes: mapData.nodes.map((n) => (n.id === selectedNode.id ? { ...n, ...patch } : n)),
    };
    await saveMap(next);
  }

  async function deleteSelectedNode() {
    if (!selectedNode) return;
    const next: ConceptMapData = {
      nodes: mapData.nodes.filter((n) => n.id !== selectedNode.id),
      edges: mapData.edges.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id),
    };
    setSelectedNodeId(next.nodes[0]?.id ?? null);
    await saveMap(next);
    toast('Node removed');
  }

  async function addConnection() {
    if (!selectedNode || !connectTarget || connectTarget === selectedNode.id) return;
    const edge: ConceptEdge = {
      id: `e_${Date.now().toString(36)}`,
      source: selectedNode.id,
      target: connectTarget,
      label: connectLabel.trim() || 'relates to',
      polarity: connectPolarity,
    };
    await saveMap({ ...mapData, edges: [...mapData.edges, edge] });
    setConnectTarget('');
    toast('Connection added');
  }

  async function deleteEdge(edgeId: string) {
    await saveMap({ ...mapData, edges: mapData.edges.filter((e) => e.id !== edgeId) });
  }

  async function sendMapToSectionBrief() {
    if (mapData.nodes.length === 0) {
      toast('Generate or add concept nodes first');
      return;
    }
    const targetSec = sections.find((s) => s.key === briefTargetSec);
    const resolvedKey = targetSec?.themes?.[0] ? `${targetSec.key}.${targetSec.themes[0].key}` : briefTargetSec;
    const lines = mapData.nodes.map((n) => {
      const src = n.filename && n.line ? ` [${n.filename} · L${n.line}]` : '';
      return `• (${ROLE_LABELS[n.role]}) ${n.label}${n.summary ? ` — ${n.summary}` : ''}${src}`;
    });
    const rels = mapData.edges.map((e) => {
      const s = mapData.nodes.find((n) => n.id === e.source)?.label || e.source;
      const t = mapData.nodes.find((n) => n.id === e.target)?.label || e.target;
      return `• Link: ${s} → ${e.label} → ${t}`;
    });
    const briefText = [...lines, ...rels].join('\n');
    await api.updateSectionState(project.id, resolvedKey, {
      brief_text: briefText,
      brief_finalized: true,
    });
    await onReload();
    toast(`Concept outline sent to ${targetSec?.title || resolvedKey} brief`);
  }

  function handleScratchChange(next: string) {
    setScratch(next);
    setScratchSaved('Editing…');
    if (scratchTimerRef.current) clearTimeout(scratchTimerRef.current);
    scratchTimerRef.current = setTimeout(async () => {
      setScratchSaved('Saving…');
      try {
        await api.updateProject(project.id, { playground_text: next });
        setScratchSaved('Saved');
      } catch {
        setScratchSaved('Save failed');
      }
    }, 600);
  }

  async function runHumanize() {
    if (!scratch.trim()) {
      toast('Write or paste rough text in the scratchpad first');
      return;
    }
    setVoiceBusy(true);
    try {
      setVoiceResult(await api.humanizeDraft(project.id, { text: scratch, section_key: 'playground' }));
    } finally {
      setVoiceBusy(false);
    }
  }

  function applySuggestion(original: string, replacement: string) {
    if (!scratch.includes(original)) return;
    const next = scratch.replace(original, replacement);
    handleScratchChange(next);
    toast('Applied natural-voice edit');
  }

  async function sendScratchToSection() {
    if (!scratch.trim()) return;
    const sec = sections.find((s) => s.key === copyTargetSec);
    const resolvedKey = sec?.themes?.[0] ? `${sec.key}.${sec.themes[0].key}` : copyTargetSec;
    const resolvedTitle = sec?.themes?.[0]?.title || sec?.title || resolvedKey;
    await onCopyToSection(resolvedKey, resolvedTitle, scratch);
  }

  return (
    <div>
      <div className="top">
        <div>
          <h1>Knowledge Graph &amp; Mindmap</h1>
          <p className="hint" style={{ marginBottom: 0 }}>
            Explore an Obsidian-style graph, domain sunburst, Yes/No evidence links, or scratchpad ideas before drafting.
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="Playground modes">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'map'}
            className={`seg-btn${tab === 'map' ? ' on' : ''}`}
            onClick={() => setTab('map')}
          >
            Concept Map ({mapData.nodes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'scratchpad'}
            className={`seg-btn${tab === 'scratchpad' ? ' on' : ''}`}
            onClick={() => setTab('scratchpad')}
          >
            Idea Scratchpad &amp; Voice
          </button>
        </div>
      </div>

      {tab === 'map' ? (
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <div className="seg" role="tablist" aria-label="Concept map view style">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapMode === 'graph'}
                    className={`seg-btn${mapMode === 'graph' ? ' on' : ''}`}
                    onClick={() => setMapMode('graph')}
                  >
                    Obsidian Graph
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapMode === 'sunburst'}
                    className={`seg-btn${mapMode === 'sunburst' ? ' on' : ''}`}
                    onClick={() => setMapMode('sunburst')}
                  >
                    Domain Sunburst
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapMode === 'board'}
                    className={`seg-btn${mapMode === 'board' ? ' on' : ''}`}
                    onClick={() => setMapMode('board')}
                  >
                    Card Board
                  </button>
                </div>
                <button type="button" className="b sm" onClick={generateMap} disabled={mapBusy}>
                  {mapBusy ? 'Mapping concepts…' : 'Generate from topic & sources'}
                </button>
                <form className="row" onSubmit={addNode}>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Add custom concept…"
                    aria-label="New concept label"
                    style={{ width: 200, minHeight: 36 }}
                  />
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as ConceptNode['role'])}
                    aria-label="Concept role"
                    style={{ width: 120, minHeight: 36 }}
                  >
                    <option value="concept">Concept</option>
                    <option value="question">Question</option>
                    <option value="evidence">Evidence</option>
                    <option value="method">Method</option>
                    <option value="gap">Gap</option>
                  </select>
                  <button type="submit" className="g sm">+ Add node</button>
                </form>
              </div>
              <div className="row">
                {mapMode === 'board' && (
                  <div className="seg" role="tablist" aria-label="Filter mindmap connections">
                    <button type="button" className={`seg-btn${edgeFilter === 'all' ? ' on' : ''}`} onClick={() => setEdgeFilter('all')}>
                      All links
                    </button>
                    <button type="button" className={`seg-btn${edgeFilter === 'yes' ? ' on' : ''}`} onClick={() => setEdgeFilter('yes')}>
                      Yes (Supports)
                    </button>
                    <button type="button" className={`seg-btn${edgeFilter === 'no' ? ' on' : ''}`} onClick={() => setEdgeFilter('no')}>
                      No (Gaps / Barriers)
                    </button>
                  </div>
                )}
                <select
                  value={briefTargetSec}
                  onChange={(e) => setBriefTargetSec(e.target.value)}
                  aria-label="Target section for concept brief"
                  style={{ width: 170, minHeight: 36 }}
                >
                  {sections.map((s) => (
                    <option key={s.key} value={s.key}>{s.title}</option>
                  ))}
                </select>
                <button type="button" className="g sm" onClick={sendMapToSectionBrief}>
                  Send to brief
                </button>
                <button
                  type="button"
                  className={inspectorOpen ? 'b sm' : 'g sm'}
                  onClick={() => setInspectorOpen((v) => !v)}
                >
                  {inspectorOpen ? 'Hide inspector' : selectedNode ? `Inspect: ${selectedNode.label}` : 'Inspector'}
                </button>
              </div>
            </div>
          </div>

          {mapMode === 'sunburst' ? (
            <KnowledgeSunburst
              title={project.title}
              mapData={mapData}
              files={detail.files}
              themes={project.themes_json || []}
              onSelectNode={(id) => {
                setSelectedNodeId(id);
                setInspectorOpen(true);
              }}
              onOpenLine={onOpenLine}
            />
          ) : mapMode === 'graph' ? (
            <div className={`cmap-layout${inspectorOpen ? '' : ' solo'}`}>
              <ObsidianGraphCanvas
                mapData={mapData}
                selectedNodeId={selectedNode?.id ?? null}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onMoveNode={(id, x, y) => {
                  const next = {
                    ...mapData,
                    nodes: mapData.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
                  };
                  void saveMap(next);
                }}
                onAutoLayout={(nodes) => void saveMap({ ...mapData, nodes })}
                onSyncSourcesAndThemes={() => void syncSourcesAndThemesIntoGraph()}
                onAnalyzeGraph={() => void runGraphAnalysis()}
                onSendBriefToDiscussion={(txt) => void sendAnalysisToDiscussion(txt)}
                analysis={graphAnalysis}
                busy={mapBusy}
              />
              {inspectorOpen && (
                <aside className="card">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <h2 style={{ marginBottom: 0 }}>Node inspector</h2>
                    <button type="button" className="g sm" onClick={() => setInspectorOpen(false)} aria-label="Close inspector">
                      ×
                    </button>
                  </div>
                  {!selectedNode ? (
                    <p className="tag">Select a node in the graph to edit, link, or inspect its source line.</p>
                  ) : (
                    <div>
                      <div className="field">
                        <label htmlFor="cn-g-label">Concept label</label>
                        <input
                          id="cn-g-label"
                          type="text"
                          value={selectedNode.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMapData((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label: val } : n)),
                            }));
                          }}
                          onBlur={() => void saveMap(mapData)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="cn-g-sum">Notes</label>
                        <textarea
                          id="cn-g-sum"
                          className="plain"
                          value={selectedNode.summary}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMapData((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, summary: val } : n)),
                            }));
                          }}
                          onBlur={() => void saveMap(mapData)}
                        />
                      </div>
                      <div className="card-subtle" style={{ marginBottom: 12 }}>
                        <div className="subtle" style={{ fontWeight: 600, marginBottom: 6 }}>Connect node</div>
                        <div className="row" style={{ marginBottom: 6 }}>
                          <select
                            value={connectPolarity}
                            onChange={(e) => {
                              const p = e.target.value as 'yes' | 'no' | 'neutral';
                              setConnectPolarity(p);
                              setConnectLabel(p === 'yes' ? 'Yes · supports' : p === 'no' ? 'No · contradicts' : 'relates to');
                            }}
                            aria-label="Connection type"
                            style={{ minHeight: 36 }}
                          >
                            <option value="yes">Yes · supports</option>
                            <option value="no">No · contradicts</option>
                            <option value="neutral">Relates</option>
                          </select>
                          <select
                            value={connectTarget}
                            onChange={(e) => setConnectTarget(e.target.value)}
                            aria-label="Target node"
                            style={{ minHeight: 36 }}
                          >
                            <option value="">Choose target…</option>
                            {mapData.nodes
                              .filter((n) => n.id !== selectedNode.id)
                              .map((n) => (
                                <option key={n.id} value={n.id}>{n.label}</option>
                              ))}
                          </select>
                        </div>
                        <button type="button" className="g sm" onClick={addConnection}>Connect</button>
                      </div>
                      {selectedNode.file_id && selectedNode.line && (
                        <button
                          type="button"
                          className="src"
                          style={{ marginLeft: 0, marginBottom: 10 }}
                          onClick={() => onOpenLine(selectedNode.file_id!, selectedNode.line!, selectedNode.summary || selectedNode.label)}
                        >
                          Inspect source: {selectedNode.filename} · L{selectedNode.line}
                        </button>
                      )}
                      <div>
                        <button type="button" className="g sm danger" onClick={deleteSelectedNode}>
                          Delete node
                        </button>
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>
          ) : (
          <div className={`cmap-layout${inspectorOpen ? '' : ' solo'}`}>
            <div
              className="cmap-canvas"
              onMouseMove={(e) => {
                if (!dragRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = Math.max(12, Math.min(rect.width - 210, e.clientX - rect.left - dragRef.current.offsetX));
                const ny = Math.max(12, Math.min(rect.height - 96, e.clientY - rect.top - dragRef.current.offsetY));
                setMapData((prev) => ({
                  ...prev,
                  nodes: prev.nodes.map((n) => (n.id === dragRef.current?.id ? { ...n, x: Math.round(nx), y: Math.round(ny) } : n)),
                }));
              }}
              onMouseUp={() => {
                if (dragRef.current) {
                  dragRef.current = null;
                  void saveMap(mapData);
                }
              }}
              onMouseLeave={() => {
                if (dragRef.current) {
                  dragRef.current = null;
                  void saveMap(mapData);
                }
              }}
            >
              {mapData.nodes.length === 0 ? (
                <div className="cmap-empty">
                  <p className="tag" style={{ margin: '0 0 10px' }}>
                    No concepts mapped yet. Click <strong>Generate concept map from topic &amp; sources</strong> above or add your own nodes.
                  </p>
                </div>
              ) : (
                <>
                  <svg className="cmap-svg" aria-hidden="true">
                    <defs>
                      <marker id="pw-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                        <path d="M0,1 L7,4 L0,7 Z" fill="var(--mute)" />
                      </marker>
                      <marker id="pw-arrow-yes" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                        <path d="M0,1 L7,4 L0,7 Z" fill="var(--ok)" />
                      </marker>
                      <marker id="pw-arrow-no" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                        <path d="M0,1 L7,4 L0,7 Z" fill="var(--warn)" />
                      </marker>
                    </defs>
                    {mapData.edges
                      .filter((edge) => edgeFilter === 'all' || (edge.polarity || 'neutral') === edgeFilter)
                      .map((edge) => {
                      const src = mapData.nodes.find((n) => n.id === edge.source);
                      const dst = mapData.nodes.find((n) => n.id === edge.target);
                      if (!src || !dst) return null;
                      const x1 = src.x + 95;
                      const y1 = src.y + 42;
                      const x2 = dst.x + 95;
                      const y2 = dst.y + 42;
                      const mx = (x1 + x2) / 2;
                      const my = (y1 + y2) / 2;
                      const pol = edge.polarity || 'neutral';
                      const stroke = pol === 'yes' ? 'var(--ok)' : pol === 'no' ? 'var(--warn)' : 'var(--line)';
                      const marker = pol === 'yes' ? 'url(#pw-arrow-yes)' : pol === 'no' ? 'url(#pw-arrow-no)' : 'url(#pw-arrow)';
                      return (
                        <g key={edge.id}>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={stroke}
                            strokeWidth="2"
                            strokeDasharray={pol === 'no' ? '5 4' : undefined}
                            markerEnd={marker}
                          />
                          <text x={mx} y={my - 5} textAnchor="middle" fill={pol === 'neutral' ? 'var(--mute)' : stroke} fontSize="11" fontWeight="600">
                            {edge.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  {mapData.nodes.map((node) => {
                    const isSel = selectedNode?.id === node.id;
                    return (
                      <div
                        key={node.id}
                        role="button"
                        tabIndex={0}
                        className={`cmap-node role-${node.role}${isSel ? ' on' : ''}`}
                        style={{ left: node.x, top: node.y }}
                        onClick={() => setSelectedNodeId(node.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setSelectedNodeId(node.id);
                        }}
                        onMouseDown={(e) => {
                          setSelectedNodeId(node.id);
                          dragRef.current = {
                            id: node.id,
                            offsetX: e.nativeEvent.offsetX,
                            offsetY: e.nativeEvent.offsetY,
                          };
                        }}
                      >
                        <div className="cmap-role">{ROLE_LABELS[node.role]}</div>
                        <div className="cmap-title">{node.label}</div>
                        {node.filename && node.line && (
                          <div className="subtle" style={{ marginTop: 4 }}>
                            {node.filename} · L{node.line}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {inspectorOpen && (
              <aside className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <h2 style={{ marginBottom: 0 }}>Node inspector</h2>
                  <button type="button" className="g sm" onClick={() => setInspectorOpen(false)} aria-label="Close inspector">
                    ×
                  </button>
                </div>
                {!selectedNode ? (
                <p className="tag">Select a concept node to edit, connect, or inspect its source line.</p>
              ) : (
                <div>
                  <div className="field">
                    <label htmlFor="cn-label">Concept label</label>
                    <input
                      id="cn-label"
                      type="text"
                      value={selectedNode.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMapData((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label: val } : n)),
                        }));
                      }}
                      onBlur={() => void saveMap(mapData)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cn-role">Role</label>
                    <select
                      id="cn-role"
                      value={selectedNode.role}
                      onChange={(e) => void updateSelectedNode({ role: e.target.value as ConceptNode['role'] })}
                    >
                      <option value="question">Question / Aim</option>
                      <option value="concept">Concept / Construct</option>
                      <option value="evidence">Evidence / Paper</option>
                      <option value="method">Method</option>
                      <option value="gap">Research Gap</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="cn-sum">Author synthesis note</label>
                    <textarea
                      id="cn-sum"
                      className="plain"
                      value={selectedNode.summary}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMapData((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, summary: val } : n)),
                        }));
                      }}
                      onBlur={() => void saveMap(mapData)}
                    />
                  </div>

                  {selectedNode.file_id && selectedNode.line && (
                    <div style={{ marginBottom: 12 }}>
                      <button
                        type="button"
                        className="src"
                        style={{ marginLeft: 0 }}
                        onClick={() => onOpenLine(selectedNode.file_id!, selectedNode.line!, selectedNode.summary || selectedNode.label)}
                      >
                        Inspect source: {selectedNode.filename} · line {selectedNode.line}
                      </button>
                    </div>
                  )}

                  <div className="card-subtle" style={{ marginBottom: 12 }}>
                    <div className="subtle" style={{ fontWeight: 600, marginBottom: 6 }}>Connect to another node</div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <select
                        value={connectPolarity}
                        onChange={(e) => {
                          const p = e.target.value as 'yes' | 'no' | 'neutral';
                          setConnectPolarity(p);
                          setConnectLabel(p === 'yes' ? 'Yes · supports' : p === 'no' ? 'No · contradicts' : 'relates to');
                        }}
                        aria-label="Connection type"
                        style={{ minHeight: 36 }}
                      >
                        <option value="yes">Yes · supports</option>
                        <option value="no">No · gap / contradicts</option>
                        <option value="neutral">Neutral link</option>
                      </select>
                      <input
                        type="text"
                        value={connectLabel}
                        onChange={(e) => setConnectLabel(e.target.value)}
                        placeholder="Relation label"
                        style={{ minHeight: 36 }}
                      />
                    </div>
                    <div className="row">
                      <select
                        value={connectTarget}
                        onChange={(e) => setConnectTarget(e.target.value)}
                        style={{ minHeight: 36 }}
                      >
                        <option value="">Choose target…</option>
                        {mapData.nodes
                          .filter((n) => n.id !== selectedNode.id)
                          .map((n) => (
                            <option key={n.id} value={n.id}>{n.label}</option>
                          ))}
                      </select>
                      <button type="button" className="g sm" onClick={addConnection}>Connect</button>
                    </div>
                  </div>

                  {mapData.edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id).length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <div className="subtle" style={{ fontWeight: 600, marginBottom: 4 }}>Links</div>
                      {mapData.edges
                        .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
                        .map((e) => {
                          const s = mapData.nodes.find((n) => n.id === e.source)?.label || e.source;
                          const t = mapData.nodes.find((n) => n.id === e.target)?.label || e.target;
                          return (
                            <div key={e.id} className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                              <span className="subtle">{s} → <em>{e.label}</em> → {t}</span>
                              <button type="button" className="g sm" onClick={() => deleteEdge(e.id)}>×</button>
                            </div>
                          );
                        })}
                    </div>
                  )}

                  <button type="button" className="g sm danger" onClick={deleteSelectedNode}>
                    Delete node
                  </button>
                </div>
              )}
              </aside>
            )}
          </div>
          )}
        </div>
      ) : (
        <div className="split">
          <aside className="ai">
            <h2 style={{ fontSize: 18, marginBottom: 6 }}>Athena Language Polish</h2>
            <p className="tag" style={{ marginBottom: 12 }}>
              Checks cadence variety, filler phrases, passive bloat, and claim grounding so your draft reads clearly in academic voice.
            </p>
            <button type="button" className="b sm" onClick={runHumanize} disabled={voiceBusy} style={{ width: '100%' }}>
              {voiceBusy ? 'Checking clarity…' : 'Polish & check clarity'}
            </button>

            {voiceResult && (
              <div style={{ marginTop: 14 }}>
                <div className={voiceResult.score >= 82 ? 'okbox' : 'warnbox'} style={{ marginBottom: 12 }}>
                  <strong>Clarity &amp; cadence score: {voiceResult.score}/100</strong>
                  <div className="tag" style={{ marginTop: 4 }}>{voiceResult.cadence_note}</div>
                </div>

                {voiceResult.suggestions.length === 0 ? (
                  <div className="tag">Clean rhythm and natural academic phrasing.</div>
                ) : (
                  <div>
                    {voiceResult.suggestions.map((sug, i) => (
                      <div key={i} className="pt">
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <span className="badge">{sug.kind}</span>
                          {scratch.includes(sug.original) && (
                            <button
                              type="button"
                              className="g sm"
                              onClick={() => applySuggestion(sug.original, sug.replacement)}
                            >
                              Apply
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: 13 }}>
                          <del>{sug.original}</del> → <ins>{sug.replacement}</ins>
                        </div>
                        <div className="subtle" style={{ marginTop: 4 }}>{sug.reason}</div>
                      </div>
                    ))}
                    {voiceResult.polished_preview && voiceResult.polished_preview !== scratch && (
                      <button
                        type="button"
                        className="b sm"
                        style={{ marginTop: 10, width: '100%' }}
                        onClick={() => {
                          handleScratchChange(voiceResult.polished_preview);
                          toast('Applied all voice cleanups');
                        }}
                      >
                        Apply all phrase cleanups
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>

          <div>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontWeight: 600 }}>Freeform idea scratchpad</span>
              <span className="subtle">{scratchSaved}</span>
            </div>
            <textarea
              className="editor"
              value={scratch}
              onChange={(e) => handleScratchChange(e.target.value)}
              placeholder="Draft rough ideas, test thesis statements, or paste notes to check flow and humanize phrasing before moving them into a formal section…"
            />
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <span className="subtle">Saved automatically to your workspace playground.</span>
              <div className="row">
                <select
                  value={copyTargetSec}
                  onChange={(e) => setCopyTargetSec(e.target.value)}
                  aria-label="Target section to append scratchpad"
                  style={{ width: 190, minHeight: 36 }}
                >
                  {sections.map((s) => (
                    <option key={s.key} value={s.key}>{s.title}</option>
                  ))}
                </select>
                <button type="button" className="g sm" onClick={sendScratchToSection}>
                  Append to section
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
