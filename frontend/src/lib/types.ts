export type User = {
  id: number;
  email: string;
  name: string;
  plan: string;
};

export type ThemeDef = {
  key: string;
  title: string;
};

export type PlanStep = {
  step: number;
  title: string;
  ai_role: string;
  status: 'pending' | 'done';
};

export type TemplateConfig = {
  name: string;
  font: string;
  size: number;
  lh: string;
  margin: string;
  margin_top?: string;
  margin_bottom?: string;
  margin_left?: string;
  margin_right?: string;
  ps: string;
  num: 'doc' | 'chap';
  tb: 'academic' | 'grid' | 'minimal';
  pgf: 'roman' | 'arabic';
  pgp: 'bc' | 'br' | 'tr';
  cite: 'ay' | 'num';
  title: string;
  sub: string;
  author: string;
  version: string;
  institution?: string;
  department?: string;
  degree?: string;
  supervisor?: string;
  custom_template_name?: string;
};

export type ConceptNode = {
  id: string;
  label: string;
  role: 'question' | 'concept' | 'evidence' | 'method' | 'gap';
  summary: string;
  file_id?: number | null;
  filename?: string | null;
  line?: number | null;
  x: number;
  y: number;
};

export type ConceptEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
  polarity?: 'yes' | 'no' | 'neutral';
};

export type ConceptMapData = {
  nodes: ConceptNode[];
  edges: ConceptEdge[];
  note?: string;
};

export type HumanizeSuggestion = {
  original: string;
  replacement: string;
  reason: string;
  kind: 'voice' | 'rhythm' | 'clarity' | 'grounding';
};

export type HumanizeResponse = {
  score: number;
  word_count: number;
  sentence_count: number;
  avg_sentence_words: number;
  cadence_note: string;
  suggestions: HumanizeSuggestion[];
  polished_preview: string;
};

export type Project = {
  id: number;
  title: string;
  topic: string;
  doc_type: 'proposal' | 'thesis' | 'research_paper' | 'manuscript';
  method: 'qualitative' | 'quantitative' | 'mixed';
  stage: 'proposal' | 'concept' | 'drafting' | 'final';
  template_json: TemplateConfig;
  plan_json: PlanStep[];
  themes_json: ThemeDef[];
  custom_sections_json?: ThemeDef[];
  concept_map_json: ConceptMapData;
  playground_text: string;
  created_at: string;
  updated_at: string;
};

export type Section = {
  key: string;
  title: string;
  content_json: Record<string, unknown>;
  text_plain: string;
  word_count: number;
  updated_at?: string;
};

export type DiscussMessage = {
  role: 'ai' | 'user';
  text: string;
};

export type SectionState = {
  discuss_json: DiscussMessage[];
  brief_text: string;
  brief_finalized: boolean;
  done_points_json: Record<string, boolean>;
};

export type Version = {
  id: number;
  label: string;
  auto: boolean;
  snapshot_json: { sections?: Record<string, string> | Array<{ key: string; text_plain: string }> };
  created_at: string;
};

export type FileAnalysis = {
  stance?: string;
  stance_reason?: string;
  key_points?: Array<{ line: number; text: string }>;
  agree?: 'agree' | 'disagree' | null;
  notes?: string;
};

export type SourceFile = {
  id: number;
  filename: string;
  mime: string;
  section_hint: string;
  status: 'active' | 'trash';
  line_count: number;
  analysis: FileAnalysis;
  created_at?: string;
};

export type FigureData = {
  cols?: string[];
  rows?: string[][];
  note?: string;
  image_filename?: string;
  image_mime?: string;
  image_updated_at?: number;
  clear_image?: boolean;
};

export type Figure = {
  id: number;
  ref_key: string;
  kind: 'figure' | 'table' | 'equation';
  section_key: string;
  caption: string;
  data_json: FigureData;
  order: number;
  has_image?: boolean;
  image_url?: string | null;
};

export type Reference = {
  id: number;
  cite_key: string;
  authors: string;
  year: string;
  title: string;
  venue: string;
  doi_url: string;
};

export type ScreeningItem = {
  id: number;
  title: string;
  verdict: 'yes' | 'maybe' | 'no';
  reason: string;
  decision: 'pending' | 'keep' | 'skip';
};

export type ProjectDetail = {
  project: Project;
  sections: Section[];
  section_states: Record<string, SectionState>;
  versions: Version[];
  files: SourceFile[];
  figures: Figure[];
  references: Reference[];
  screening_items: ScreeningItem[];
};

export type AIPoint = {
  id: string;
  text: string;
  file_id: number | null;
  filename: string | null;
  line: number | null;
  excerpt: string | null;
};

export type AIDraftSentence = {
  text: string;
  file_id: number | null;
  filename: string | null;
  line: number | null;
};

export type AIGuidanceResponse = {
  mode: string;
  points: AIPoint[];
  draft_sentences: AIDraftSentence[];
  draft_reference: string;
  grounded: boolean;
  note: string;
  answer?: string;
  source?: { file_id: number; filename: string; line: number; excerpt: string } | null;
};

export type AuditReport = {
  total_words: number;
  plan_verdict: string;
  issues: Array<{ severity: 'info' | 'warn' | 'error'; area: string; message: string; section: string }>;
  passes: string[];
};

export type DataColumnSummary = {
  name: string;
  type: 'numeric' | 'categorical' | 'checkboxes' | 'open_text';
  n: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  sd?: number;
  top_categories?: Array<{ value: string; count: number; pct?: number }>;
  distribution?: Array<{ label: string; count: number; pct: number }>;
};

export type DataGroupComparison = {
  group_col: string;
  value_col: string;
  groups: Array<{ group: string; n: number; mean: number; sd: number }>;
};

export type DataAnalysisResult = {
  kind: 'tabular' | 'qualitative' | 'image_scan';
  filename: string;
  row_count?: number;
  empty_rows_removed?: number;
  missing_cells?: number;
  meta_columns_skipped?: string[];
  line_count?: number;
  columns?: DataColumnSummary[];
  correlations?: Array<{ x: string; y: string; r: number; n: number }>;
  group_comparisons?: DataGroupComparison[];
  chart_candidates?: Array<{ title: string; labels: string[]; values: number[] }>;
  preview?: { cols: string[]; rows: string[][] };
  top_themes?: Array<{ term: string; count: number }>;
  knowledge_links?: Array<{ source: string; target: string; weight: number }>;
  illustrative_lines?: string[];
  summary_table: { cols: string[]; rows: string[][] };
  compact_summary: string;
  scan?: { format: string; width: number; height: number; vision_used: boolean; lines: string[] };
};

export type ContextBusPacket = {
  workspace: string;
  shared_result: string;
  tokens: number;
  withheld: string;
};

export type ContextBusResponse = {
  packets: ContextBusPacket[];
  edges_count: number;
  raw_tokens_estimate: number;
  selective_tokens_estimate: number;
  token_savings_pct: number;
};

export type AgentRunResponse = {
  target_section: string;
  context_bus: ContextBusResponse;
  agent_trace: Array<{ agent: string; mode: string; action: string; status: string }>;
  voice_summary: { score: number; cadence_note: string; suggestion_count: number };
  audit_summary: AuditReport;
  grounded_points: AIPoint[];
};

export type HumanizeAllSectionResult = HumanizeResponse & {
  key: string;
  title: string;
  original_text: string;
};

export type HumanizeAllResponse = {
  agent: string;
  section_count: number;
  average_score: number;
  sections: HumanizeAllSectionResult[];
};

export type KnowledgeGraphAnalysis = {
  node_count: number;
  edge_count: number;
  yes_count: number;
  no_count: number;
  hubs: Array<{ id: string; label: string; role: string; degree: number; filename?: string | null; line?: number | null }>;
  orphans: string[];
  ungrounded_concepts: string[];
  tensions: string[];
  supporting_paths: string[];
  discussion_brief: string;
  note: string;
};

export type SurveyQuestionType = 'short_text' | 'paragraph' | 'multiple_choice' | 'checkboxes' | 'likert_scale';

export type SurveyQuestion = {
  id: string;
  type: SurveyQuestionType;
  title: string;
  description: string;
  required: boolean;
  options: string[];
  scale_min: number;
  scale_max: number;
  scale_low_label: string;
  scale_high_label: string;
};

export type SurveyResponseItem = {
  id: number;
  respondent_label: string;
  answers: Record<string, string | number | string[]>;
  created_at: string;
};

export type Survey = {
  id: number;
  project_id: number;
  share_token: string;
  title: string;
  description: string;
  is_open: boolean;
  questions: SurveyQuestion[];
  response_count: number;
  responses: SurveyResponseItem[];
  created_at: string;
  updated_at: string;
};

export type PublicSurvey = {
  share_token: string;
  title: string;
  description: string;
  is_open: boolean;
  questions: SurveyQuestion[];
};
