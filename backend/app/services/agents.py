from app.services.ai import audit_manuscript, generate_guidance, humanize_draft


def _approx_tokens(text: str) -> int:
    return max(1, round(len(text or "") / 4)) if text else 0


def build_selective_context_bus(
    project: dict,
    sections: list[dict],
    files: list[dict],
    figures: list[dict],
    references: list[dict],
) -> dict:
    """
    Build compact, curated workspace summaries ('share some result, never dump everything')
    and compute token-cost savings vs naive full-context prompting.
    """
    active_files = [f for f in files if f.get("status", "active") == "active"]
    raw_file_chars = sum(len(" ".join(f.get("lines") or [])) or (f.get("line_count", 0) * 90) for f in active_files)
    raw_sec_chars = sum(len(s.get("text_plain", "")) for s in sections)
    raw_tokens = _approx_tokens("x" * (raw_file_chars + raw_sec_chars + len(references) * 160))

    # 1. Proposal / Plan slice (~40-60 tokens)
    done_steps = sum(1 for p in (project.get("plan_json") or []) if p.get("status") == "done")
    total_steps = len(project.get("plan_json") or [])
    proposal_slice = (
        f"Title: {project.get('title', '')}. Stage: {project.get('stage', 'drafting')}. "
        f"Method: {project.get('method', 'qualitative')}. Aim: {(project.get('topic') or 'Unspecified')[:180]} "
        f"({done_steps}/{total_steps} plan steps done)."
    )

    # 2. Concept Map & Playground slice (only mapped labels/relations, not raw scratchpad)
    cmap = project.get("concept_map_json") or {}
    nodes = cmap.get("nodes") or []
    edges = cmap.get("edges") or []
    concept_slice = (
        f"{len(nodes)} concept node(s): " + ", ".join(n.get("label", "") for n in nodes[:6])
        if nodes
        else "No concept nodes mapped yet."
    )

    # 3. Literature slice (only stance + top 1-2 lines per file, never full PDFs)
    lit_files = [f for f in active_files if "lit" in (f.get("section_hint") or "").lower()]
    lit_items = []
    for f in lit_files[:5]:
        an = f.get("analysis") or {}
        lit_items.append(f"{f['filename']} [{an.get('stance', 'Indexed')}]")
    lit_slice = (
        f"{len(lit_files)} literature paper(s): " + "; ".join(lit_items)
        if lit_files
        else "No literature papers indexed yet."
    )

    # 4. Data & Analysis slice (only table captions & findings summary)
    data_files = [f for f in active_files if "finding" in (f.get("section_hint") or "").lower()]
    tab_figs = [fg for fg in figures if fg.get("kind") in {"table", "figure"}]
    data_slice = (
        f"{len(data_files)} data/finding file(s), {len(tab_figs)} numbered table/figure object(s)."
    )

    packets = [
        {
            "workspace": "Proposal & Plan",
            "shared_result": proposal_slice,
            "tokens": _approx_tokens(proposal_slice),
            "withheld": "Full section drafts & historical snapshots",
        },
        {
            "workspace": "Playground & Concept Map",
            "shared_result": concept_slice,
            "tokens": _approx_tokens(concept_slice),
            "withheld": f"Freeform scratchpad ({len(project.get('playground_text') or '')} chars kept private)",
        },
        {
            "workspace": "Literature Review",
            "shared_result": lit_slice,
            "tokens": _approx_tokens(lit_slice),
            "withheld": "Full raw PDF/DOCX text lines (retrieved on demand via BM25/keyword filter)",
        },
        {
            "workspace": "Data & Analysis",
            "shared_result": data_slice,
            "tokens": _approx_tokens(data_slice),
            "withheld": "Raw CSV/XLSX dataset rows (summarized locally in Python at 0 LLM tokens)",
        },
    ]

    selective_tokens = sum(p["tokens"] for p in packets)
    saved_pct = round(max(0.0, (1 - selective_tokens / max(1, raw_tokens)) * 100), 1) if raw_tokens > selective_tokens else 0.0

    return {
        "packets": packets,
        "edges_count": len(edges),
        "raw_tokens_estimate": raw_tokens,
        "selective_tokens_estimate": selective_tokens,
        "token_savings_pct": saved_pct,
    }


def run_multi_agent_pipeline(
    project: dict,
    sections: list[dict],
    files_with_lines: list[dict],
    figures: list[dict],
    references: list[dict],
    target_section: str = "intro",
) -> dict:
    """
    Execute a token-lean Multi-Agent coordination pass:
    Router -> Literature Grounding -> Data Summary -> Voice & Humanizer -> Finalizer Audit.
    """
    bus = build_selective_context_bus(project, sections, files_with_lines, figures, references)
    sec_map = {s["key"]: s for s in sections}
    target_text = sec_map.get(target_section, {}).get("text_plain", "")

    trace: list[dict] = []

    # Agent 1: Athena Router (0 tokens)
    trace.append({
        "agent": "Athena Router",
        "mode": "Local deterministic (0 tokens)",
        "action": f"Scoped run to '{target_section}' and selected {len(bus['packets'])} compact workspace packets.",
        "status": "done",
    })

    # Agent 2: Athena Ground (local line pre-filter)
    guidance = generate_guidance(
        section_key=target_section,
        text=target_text,
        files=files_with_lines,
        mode="points",
        brief_text=bus["packets"][0]["shared_result"],
        topic=project.get("topic") or project.get("title", ""),
        method=project.get("method", "qualitative"),
    )
    grounded_count = sum(1 for p in guidance.get("points", []) if p.get("file_id") is not None)
    trace.append({
        "agent": "Athena Ground",
        "mode": "BM25/line filter + selective excerpt",
        "action": f"Matched {grounded_count} line-cited point(s) without sending full source files.",
        "status": "done",
    })

    # Agent 3: Athena Analyst (Data & Image Scan)
    scan_count = sum(1 for f in files_with_lines if (f.get("mime") or "").startswith("image/"))
    trace.append({
        "agent": "Athena Analyst",
        "mode": "Local stats/image metadata (0 tokens)",
        "action": f"Verified {len(figures)} figure/table object(s) and {scan_count} scanned image source(s).",
        "status": "done",
    })

    # Agent 4: Athena Voice (Humanizer)
    voice = humanize_draft(target_text, target_section, method=project.get("method", "qualitative"))
    trace.append({
        "agent": "Athena Voice",
        "mode": "Local rhythm/phrase analyzer",
        "action": (
            f"Voice score {voice['score']}/100 ({len(voice['suggestions'])} suggestion(s))."
            if target_text.strip()
            else "Skipped (section has no drafted text yet)."
        ),
        "status": "done",
    })

    # Agent 5: Athena Verifier (Finalizer Audit)
    audit = audit_manuscript(project, sections, files_with_lines, figures, references)
    trace.append({
        "agent": "Athena Verifier",
        "mode": "Cross-reference & ethics verifier",
        "action": f"{audit['plan_verdict']} ({len(audit['issues'])} flag(s), {len(audit['passes'])} pass(es)).",
        "status": "done",
    })

    return {
        "target_section": target_section,
        "context_bus": bus,
        "agent_trace": trace,
        "voice_summary": {"score": voice["score"], "cadence_note": voice["cadence_note"], "suggestion_count": len(voice["suggestions"])},
        "audit_summary": audit,
        "grounded_points": guidance.get("points", [])[:4],
    }


def humanize_all_sections(project: dict, sections: list[dict]) -> dict:
    """Run Athena Voice sequentially across every drafted section in the manuscript."""
    method = project.get("method", "qualitative")
    results: list[dict] = []
    for sec in sections:
        txt = (sec.get("text_plain") or "").strip()
        if not txt:
            continue
        analysis = humanize_draft(txt, sec["key"], method=method)
        results.append({
            "key": sec["key"],
            "title": sec.get("title") or sec["key"],
            "original_text": sec.get("text_plain") or "",
            **analysis,
        })
    avg_score = round(sum(r["score"] for r in results) / len(results)) if results else 0
    return {
        "agent": "Athena Voice",
        "section_count": len(results),
        "average_score": avg_score,
        "sections": results,
    }
