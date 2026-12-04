export type User = { id: number; email: string; name: string; plan: string };
export type Project = { id: number; title: string; doc_type: string; method: string; template_json: Record<string, unknown>; created_at: string; updated_at: string };
export type Section = { key: string; title: string; content_json: Record<string, unknown>; text_plain: string; word_count: number; updated_at?: string };
export type Version = { id: number; label: string; auto: boolean; snapshot_json: Record<string, unknown>; created_at: string };
export type SourceFile = { id: number; filename: string; mime: string; section_hint: string; created_at?: string };
export type Figure = { id: number; kind: 'figure' | 'table' | 'equation'; section_key: string; caption: string; data_json: Record<string, unknown>; order: number };
export type ProjectDetail = { project: Project; sections: Section[]; versions: Version[]; files: SourceFile[]; figures: Figure[] };
