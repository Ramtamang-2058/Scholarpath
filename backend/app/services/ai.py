import json
import re
import urllib.parse
import urllib.request

from app.core.config import settings

STOPWORDS = {
    "about", "after", "among", "and", "are", "because", "been", "being", "between",
    "could", "during", "each", "from", "have", "having", "into", "more", "most",
    "other", "over", "research", "study", "that", "their", "them", "then", "there",
    "these", "they", "this", "those", "through", "under", "using", "were", "what",
    "when", "where", "which", "while", "with", "would", "your",
}

DISCUSS_PROMPTS = {
    "intro": [
        "What gap or real-world problem motivates this study?",
        "What is your primary research question or hypothesis, and why does it matter now?",
        "What boundaries or scope should the reader know upfront?",
    ],
    "lit": [
        "Which key papers anchor this theme, and what do they find?",
        "Where do those studies agree or contradict one another?",
        "What limitation or gap in these papers justifies your own study?",
    ],
    "framework": [
        "Which theoretical lens or conceptual model guides your analysis?",
        "How do its core constructs map onto your research questions?",
    ],
    "methods": [
        "What research design or approach did you use, and why does it fit your question?",
        "How were participants, samples, or data sources selected (and how many)?",
        "How were data collected, processed/coded, and ethically approved?",
    ],
    "findings": [
        "What are the primary empirical patterns, themes, or test results?",
        "Which tables, figures, or participant quotes carry the strongest evidence?",
        "Were there unexpected results or negative cases?",
    ],
    "discussion": [
        "How do your main findings answer the research question(s)?",
        "Where do your results confirm, extend, or challenge the literature reviewed earlier?",
        "What are the key limitations and implications for practice or policy?",
    ],
    "conclusion": [
        "What is the single most important takeaway for the reader?",
        "What concrete recommendations or future research directions follow from your findings?",
    ],
    "abstract": [
        "In one sentence each: what is the aim, method, main finding, and core contribution?",
    ],
    "declarations": [
        "What funding, ethics approval reference, competing interests, and data availability statements apply?",
    ],
    "cover_letter": [
        "Why does this manuscript fit this specific journal's scope and readership?",
        "What makes the contribution novel and timely?",
    ],
}

ASK_GLOSSARY = {
    "purposive": "Purposive sampling selects participants or cases deliberately because they hold rich information relevant to your research question, rather than using random selection.",
    "phenomen": "Phenomenology investigates how participants make sense of lived experiences in their own words, focusing on shared meaning rather than statistical generalization.",
    "triangulat": "Triangulation cross-checks findings using multiple data sources, methods, or researchers to strengthen credibility and reduce single-source bias.",
    "saturation": "Thematic saturation occurs when additional interviews or observations stop yielding substantially new codes or insights.",
    "likert": "A Likert scale measures attitudes or agreement along ordered categories (e.g., 1 = strongly disagree to 5 = strongly agree).",
    "p-value": "A p-value indicates the probability of observing a test statistic at least as extreme as yours under the null hypothesis; report it alongside effect size and confidence intervals.",
    "effect size": "Effect size quantifies the magnitude of a relationship or difference (e.g., Cohen's d, R², odds ratio), independent of sample size.",
    "ethics": "Document the institutional review board / ethics committee name, approval reference number, informed consent/assent procedure, and anonymization steps.",
    "reflexiv": "Reflexivity means stating your own position, assumptions, and relationship to the field so readers can assess potential interpretive bias.",
    "abstract": "Write the Abstract last so its numbers and conclusions match the manuscript, even though it appears first in export.",
}


def _tokens(text: str) -> list[str]:
    words = re.findall(r"[a-zA-Z]{3,}", (text or "").lower())
    return [w for w in words if w not in STOPWORDS]


def _discuss_key(section_key: str) -> str:
    if section_key.startswith("lit"):
        return "lit"
    if section_key in DISCUSS_PROMPTS:
        return section_key
    if section_key in {"results"}:
        return "findings"
    if section_key in {"methodology"}:
        return "methods"
    return "intro"


def get_discuss_questions(section_key: str, method: str) -> list[str]:
    base = list(DISCUSS_PROMPTS.get(_discuss_key(section_key), DISCUSS_PROMPTS["intro"]))
    if section_key == "methods" and method == "quantitative":
        return [
            "What study design (e.g., cross-sectional, RCT, quasi-experimental) and sampling strategy did you use?",
            "What are your key variables, instruments, and reliability/validity metrics?",
            "Which statistical tests, assumptions, and ethics approvals apply?",
        ]
    if section_key in {"findings", "results"} and method == "quantitative":
        return [
            "What do the descriptive statistics show before inferential testing?",
            "For each hypothesis, what are the test statistic, p-value, effect size, and confidence interval?",
            "Which figures or tables summarize these results best?",
        ]
    if section_key == "methods" and method == "mixed":
        return [
            "Which mixed-methods design (convergent, explanatory sequential, exploratory) are you using?",
            "How are the quantitative and qualitative strands sampled and integrated?",
            "What ethics approval and data-protection steps cover both strands?",
        ]
    return base


def discuss_reply(section_key: str, method: str, messages: list[dict], topic: str = "") -> str:
    questions = get_discuss_questions(section_key, method)
    user_turns = sum(1 for m in messages if m.get("role") == "user")
    if user_turns < len(questions):
        return questions[user_turns]
    return (
        "Thank you — your core points are clear. Add any nuance or evidence you still want captured, "
        "or click Finalize brief to generate source-grounded points."
    )


def build_research_plan(title: str, topic: str, doc_type: str, method: str, file_count: int = 0) -> list[dict]:
    doc_label = {
        "thesis": "thesis",
        "research_paper": "research paper",
        "manuscript": "journal manuscript",
    }.get(doc_type, "manuscript")
    results_name = "Findings" if method == "qualitative" else "Results"
    steps = [
        {"step": 1, "title": "Define scope & research question", "ai_role": f"Clarifies {method} research questions/hypotheses for your {doc_label}.", "status": "done" if topic.strip() else "pending"},
        {"step": 2, "title": "Build keyword search strategy", "ai_role": "Generates Core, Wider Context, and Methods boolean query sets.", "status": "pending"},
        {"step": 3, "title": "Screen titles & abstracts", "ai_role": "Labels candidate titles Yes / Maybe / No with reasons; you decide Keep or Skip.", "status": "pending"},
        {"step": 4, "title": "Upload & index primary sources", "ai_role": f"Parses PDF/DOCX files into citeable lines ({file_count} uploaded so far).", "status": "done" if file_count > 0 else "pending"},
        {"step": 5, "title": "Synthesize literature by theme", "ai_role": "Maps per-paper stance and consensus across themes without inventing claims.", "status": "pending"},
        {"step": 6, "title": "Draft Methods & ethics protocol", "ai_role": "Guides sampling, instruments/coding, and ethics approval verification.", "status": "pending"},
        {"step": 7, "title": f"Organize {results_name}, tables & figures", "ai_role": "Keeps charts/tables in Findings/Results and auto-numbers cross-references.", "status": "pending"},
        {"step": 8, "title": "Discuss findings against literature", "ai_role": "Links empirical patterns back to reviewed papers and limitations.", "status": "pending"},
        {"step": 9, "title": "Finalize Abstract, Conclusion & Citations", "ai_role": "Verifies every in-text citation matches the reference list and template.", "status": "pending"},
        {"step": 10, "title": "Run manuscript audit & export", "ai_role": "Flags missing ethics refs, uncited sources, or broken tags before DOCX/MD export.", "status": "pending"},
    ]
    return steps


def build_keyword_sets(title: str, topic: str, method: str) -> dict:
    raw = f"{title} {topic}".strip()
    terms = _tokens(raw)
    primary = terms[:3] or ["student", "learning", "motivation"]
    secondary = terms[3:6] or ["home", "rural", "access"]
    method_terms = {
        "qualitative": '("qualitative" OR "phenomenology" OR "interview" OR "thematic analysis")',
        "quantitative": '("quantitative" OR "survey" OR "regression" OR "quasi-experimental")',
        "mixed": '("mixed methods" OR "convergent" OR "triangulation")',
    }.get(method, '("qualitative" OR "empirical")')

    core_q = " AND ".join(f'"{t}"' for t in primary)
    wider_q = f'({" OR ".join(primary)}) AND ({" OR ".join(secondary)})'
    methods_q = f'({core_q}) AND {method_terms}'
    return {
        "sets": [
            {
                "name": "Core concept query",
                "purpose": "High precision search targeting your primary topic terms.",
                "query": core_q,
            },
            {
                "name": "Wider context query",
                "purpose": "Broadens recall with contextual synonyms and related settings.",
                "query": wider_q,
            },
            {
                "name": "Methodology-focused query",
                "purpose": f"Finds comparable {method} designs and instruments.",
                "query": methods_q,
            },
        ],
        "databases": [
            {"name": "Google Scholar", "url": f"https://scholar.google.com/scholar?q={urllib.parse.quote_plus(core_q)}"},
            {"name": "OpenAlex", "url": f"https://openalex.org/works?search={urllib.parse.quote_plus(' '.join(primary))}"},
            {"name": "ERIC", "url": f"https://eric.ed.gov/?q={urllib.parse.quote_plus(' '.join(primary))}"},
            {"name": "Scopus", "url": "https://www.scopus.com/search/form.uri"},
        ],
        "recommended_filters": {
            "years": "Last 5–10 years (plus seminal foundational works)",
            "peer_reviewed": "Peer-reviewed journal articles & conference proceedings",
            "language": "English (plus local-language primary sources if applicable)",
            "exclusions": "Opinion pieces, non-empirical editorials, duplicate preprints",
        },
    }


def screen_titles(topic: str, title_list: list[str]) -> list[dict]:
    topic_terms = set(_tokens(topic))
    results = []
    for raw in title_list:
        t = raw.strip()
        if not t:
            continue
        t_terms = set(_tokens(t))
        overlap = sorted(topic_terms & t_terms)
        if len(overlap) >= 2:
            verdict = "yes"
            reason = f"Strong overlap with topic terms ({', '.join(overlap[:4])})."
        elif len(overlap) == 1:
            verdict = "maybe"
            reason = f"Partial match on '{overlap[0]}'; inspect abstract for population/method fit."
        elif any(w in t.lower() for w in ("review", "meta-analysis", "framework", "policy", "learning", "students")):
            verdict = "maybe"
            reason = "Potentially relevant contextual or methodological background; verify scope."
        else:
            verdict = "no"
            reason = "Low keyword overlap with your stated research topic."
        results.append({"title": t, "verdict": verdict, "reason": reason, "decision": "pending"})
    return results


def analyze_paper(topic: str, filename: str, lines: list[str]) -> dict:
    if not lines:
        return {
            "stance": "Not readable",
            "stance_reason": "No extractable text lines found (binary image, spreadsheet, or scanned PDF).",
            "key_points": [],
            "agree": None,
            "notes": "",
        }
    topic_terms = set(_tokens(topic))
    scored: list[tuple[int, int, str]] = []
    for idx, line in enumerate(lines, start=1):
        lt = set(_tokens(line))
        score = len(topic_terms & lt) * 3
        if len(line) > 35:
            score += 1
        if any(k in line.lower() for k in ("found", "show", "result", "motiv", "support", "limitation", "consent", "method", "interview", "survey", "significant")):
            score += 2
        scored.append((score, idx, line))
    scored.sort(key=lambda x: (-x[0], x[1]))
    top = scored[:5]
    joined = " ".join(x[2].lower() for x in top)
    neg_hits = sum(1 for w in ("however", "rarely", "not studied", "fell", "lack", "barrier", "disagree", "no significant") if w in joined)
    pos_hits = sum(1 for w in ("support", "help", "improved", "positive", "mattered", "effective", "increase") if w in joined)
    if pos_hits > neg_hits:
        stance = "Mostly yes"
        reason = "Extracted lines emphasize supporting mechanisms or positive empirical evidence aligned with your question."
    elif neg_hits > 0 and pos_hits > 0:
        stance = "Mixed"
        reason = "Paper reports both enabling factors and notable barriers or limitations."
    else:
        stance = "Contextual"
        reason = "Provides methodological or contextual evidence rather than a direct directional claim."
    return {
        "stance": stance,
        "stance_reason": reason,
        "key_points": [{"line": idx, "text": txt} for _, idx, txt in sorted(top, key=lambda x: x[1])],
        "agree": None,
        "notes": "",
    }


def _rank_lines_for_query(
    files: list[dict],
    query_text: str,
    preferred_section: str = "",
    limit: int = 5,
) -> list[dict]:
    q_terms = set(_tokens(query_text))
    candidates: list[tuple[int, dict]] = []
    for f in files:
        if f.get("status", "active") != "active":
            continue
        lines = f.get("lines") or []
        if not lines and f.get("excerpt"):
            lines = [ln.strip() for ln in f["excerpt"].splitlines() if ln.strip()]
        sec_bonus = 2 if preferred_section and preferred_section.lower() in (f.get("section_hint") or "").lower() else 0
        for idx, line in enumerate(lines, start=1):
            if len(line.strip()) < 15:
                continue
            l_terms = set(_tokens(line))
            overlap = len(q_terms & l_terms)
            score = overlap * 4 + sec_bonus
            if score > 0 or (sec_bonus > 0 and idx <= 6):
                candidates.append((score, {
                    "file_id": f["id"],
                    "filename": f["filename"],
                    "line": idx,
                    "excerpt": line,
                }))
    candidates.sort(key=lambda x: (-x[0], x[1]["file_id"], x[1]["line"]))
    seen_lines: set[tuple[int, int]] = set()
    out = []
    for _, item in candidates:
        key = (item["file_id"], item["line"])
        if key in seen_lines:
            continue
        seen_lines.add(key)
        out.append(item)
        if len(out) >= limit:
            break
    return out


def generate_guidance(
    section_key: str,
    text: str,
    files: list[dict],
    mode: str,
    brief_text: str = "",
    topic: str = "",
    method: str = "qualitative",
    question: str = "",
) -> dict:
    if mode == "ask":
        return _answer_question(question, files)

    if settings.openai_api_key:
        try:
            return _provider_guidance(section_key, text, files, mode, brief_text, topic, method)
        except Exception:
            pass
    return _fallback_guidance(section_key, text, files, mode, brief_text, topic, method)


def _answer_question(question: str, files: list[dict]) -> dict:
    q = (question or "").strip().lower()
    if not q:
        return {"answer": "Type a question about methodology, terminology, or your uploaded sources.", "source": None}
    for key, explanation in ASK_GLOSSARY.items():
        if key in q:
            return {"answer": explanation, "source": None}
    matches = _rank_lines_for_query(files, q, limit=2)
    if matches:
        top = matches[0]
        return {
            "answer": f"From {top['filename']} (line {top['line']}): \"{top['excerpt']}\"",
            "source": top,
        }
    return {
        "answer": "Not found in your uploaded sources. Try asking about sampling, phenomenology, triangulation, effect size, ethics, or upload a relevant paper first.",
        "source": None,
    }


def _fallback_guidance(
    section_key: str,
    text: str,
    files: list[dict],
    mode: str,
    brief_text: str,
    topic: str,
    method: str,
) -> dict:
    query = f"{section_key.replace('.', ' ')} {brief_text} {topic} {text[:300]}"
    pref = "Methods" if "method" in section_key else ("Findings" if section_key in {"findings", "results"} else "Literature review")
    matched = _rank_lines_for_query(files, query, preferred_section=pref, limit=5)

    points: list[dict] = []
    if brief_text.strip():
        brief_lines = [ln.lstrip("• ").strip() for ln in brief_text.splitlines() if ln.strip()]
        for i, bl in enumerate(brief_lines[:2]):
            src = matched[i] if i < len(matched) else None
            points.append({
                "id": f"b{i}",
                "text": f"Develop your brief point in full academic prose: \"{bl}\"",
                "file_id": src["file_id"] if src else None,
                "filename": src["filename"] if src else None,
                "line": src["line"] if src else None,
                "excerpt": src["excerpt"] if src else None,
            })

    for i, src in enumerate(matched):
        if len(points) >= 5:
            break
        if any(p.get("file_id") == src["file_id"] and p.get("line") == src["line"] for p in points):
            continue
        points.append({
            "id": f"s{i}",
            "text": f"Address and cite evidence from {src['filename']}: {src['excerpt']}",
            "file_id": src["file_id"],
            "filename": src["filename"],
            "line": src["line"],
            "excerpt": src["excerpt"],
        })

    if not points:
        fallback_prompts = get_discuss_questions(section_key, method)
        for i, q in enumerate(fallback_prompts):
            points.append({
                "id": f"g{i}",
                "text": q,
                "file_id": None,
                "filename": None,
                "line": None,
                "excerpt": None,
            })

    draft_sentences: list[dict] = []
    if brief_text.strip():
        first_brief = brief_text.splitlines()[0].lstrip("• ").strip()
        draft_sentences.append({
            "text": f"In this section, the study addresses {first_brief.rstrip('.')}.",
            "file_id": None,
            "filename": None,
            "line": None,
        })
    for src in matched[:4]:
        draft_sentences.append({
            "text": src["excerpt"],
            "file_id": src["file_id"],
            "filename": src["filename"],
            "line": src["line"],
        })
    if not draft_sentences:
        draft_sentences.append({
            "text": f"This {section_key.replace('.', ' / ')} section establishes the core {method} argument and links directly to your research question.",
            "file_id": None,
            "filename": None,
            "line": None,
        })

    return {
        "mode": mode,
        "points": points,
        "draft_sentences": draft_sentences,
        "draft_reference": " ".join(s["text"] for s in draft_sentences),
        "grounded": any(p.get("file_id") is not None for p in points),
        "note": "Grounded against your uploaded files." if matched else "No matching lines in uploaded files yet — upload sources or complete Discuss.",
    }


def _provider_guidance(
    section_key: str,
    text: str,
    files: list[dict],
    mode: str,
    brief_text: str,
    topic: str,
    method: str,
) -> dict:
    indexed = _rank_lines_for_query(files, f"{section_key} {brief_text} {topic}", limit=12)
    valid_refs = {(x["file_id"], x["line"]): x for x in indexed}
    prompt = {
        "section": section_key,
        "method": method,
        "topic": topic,
        "brief": brief_text[:1200],
        "current_draft": text[:2500],
        "source_lines": indexed,
        "instruction": (
            "Return JSON with keys: points (list of {text, file_id, line}), "
            "draft_sentences (list of {text, file_id, line}). "
            "Only cite file_id and line that appear verbatim in source_lines; otherwise set file_id and line to null."
        ),
    }
    body = json.dumps({
        "model": settings.ai_model,
        "messages": [
            {"role": "system", "content": "You are Paperwise, an academic writing guide. Never fabricate citations."},
            {"role": "user", "content": json.dumps(prompt)},
        ],
        "temperature": 0.2,
    }).encode()
    req = urllib.request.Request(
        settings.openai_base_url.rstrip("/") + "/chat/completions",
        data=body,
        headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode())
    content = data["choices"][0]["message"]["content"]
    parsed = json.loads(content)

    points = []
    for i, p in enumerate(parsed.get("points", [])):
        fid = p.get("file_id")
        ln = p.get("line")
        ref = valid_refs.get((fid, ln))
        points.append({
            "id": f"ai{i}",
            "text": p.get("text", ""),
            "file_id": ref["file_id"] if ref else None,
            "filename": ref["filename"] if ref else None,
            "line": ref["line"] if ref else None,
            "excerpt": ref["excerpt"] if ref else None,
        })

    draft_sentences = []
    for s in parsed.get("draft_sentences", []):
        fid = s.get("file_id")
        ln = s.get("line")
        ref = valid_refs.get((fid, ln))
        draft_sentences.append({
            "text": s.get("text", ""),
            "file_id": ref["file_id"] if ref else None,
            "filename": ref["filename"] if ref else None,
            "line": ref["line"] if ref else None,
        })

    return {
        "mode": mode,
        "points": points,
        "draft_sentences": draft_sentences,
        "draft_reference": " ".join(s["text"] for s in draft_sentences),
        "grounded": any(p.get("file_id") is not None for p in points),
        "note": f"Model-guided ({settings.ai_model}) with strict line verification.",
    }


def audit_manuscript(
    project: dict,
    sections: list[dict],
    files: list[dict],
    figures: list[dict],
    references: list[dict],
) -> dict:
    """Inspect completeness, ethics, citations, cross-references, and section hygiene."""
    issues: list[dict] = []
    passes: list[str] = []

    sec_map = {s["key"]: s for s in sections}
    all_text = "\n".join(s.get("text_plain", "") for s in sections)
    total_words = sum(s.get("word_count", 0) for s in sections)

    # 1. Core sections check
    required = ["intro", "methods", "findings", "discussion", "conclusion"]
    missing = [k for k in required if not (sec_map.get(k, {}).get("text_plain") or "").strip()]
    if missing:
        issues.append({
            "severity": "warn",
            "area": "Completeness",
            "message": f"Empty core sections: {', '.join(missing)}.",
            "section": missing[0],
        })
    else:
        passes.append("All core manuscript sections contain drafted text.")

    # 2. Ethics reference in Methods
    methods_txt = (sec_map.get("methods", {}).get("text_plain") or "").lower()
    if methods_txt:
        if any(w in methods_txt for w in ("ethic", "consent", "assent", "irb", "approval", "anonym")):
            passes.append("Methods section includes ethics / participant protection details.")
        else:
            issues.append({
                "severity": "warn",
                "area": "Ethics",
                "message": "Methods text does not mention ethics approval, consent, or participant anonymization.",
                "section": "methods",
            })

    # 3. Citations check
    cited_keys: set[str] = set()
    for match in re.findall(r"\(\(([\w,\-]+)\)\)", all_text):
        for k in match.split(","):
            cited_keys.add(k.strip())
    ref_keys = {r["cite_key"] for r in references}

    uncited = [r for r in references if r["cite_key"] not in cited_keys]
    if uncited:
        issues.append({
            "severity": "warn",
            "area": "References",
            "message": f"{len(uncited)} reference(s) in your library are not cited yet ({', '.join(r['authors'] + ' ' + r['year'] for r in uncited[:3])}).",
            "section": "refs",
        })
    elif references:
        passes.append("Every reference in your bibliography is cited in the text.")

    unknown_cites = sorted(cited_keys - ref_keys)
    if unknown_cites:
        issues.append({
            "severity": "error",
            "area": "Citations",
            "message": f"Broken citation marker(s): {', '.join(unknown_cites)} — will render as [?].",
            "section": "refs",
        })

    # 4. Figure / Table / Equation cross-references & section hygiene
    fig_keys = {f.get("ref_key") or f"o{f['id']}" for f in figures}
    used_figs = set(re.findall(r"\{\{(\w+)\}\}|\[\[(\w+)\]\]", all_text))
    flat_used = {a or b for a, b in used_figs}
    broken_figs = sorted(flat_used - fig_keys)
    if broken_figs:
        issues.append({
            "severity": "error",
            "area": "Figures & tables",
            "message": f"Missing figure/table reference(s): {', '.join(broken_figs)}.",
            "section": "figures",
        })

    lit_figs = [f for f in figures if f.get("section_key", "").startswith("lit") and f.get("kind") != "equation"]
    if lit_figs:
        issues.append({
            "severity": "warn",
            "area": "Section hygiene",
            "message": f"{len(lit_figs)} figure/table item(s) sit in Literature review; move empirical charts/tables to Findings/Results.",
            "section": "figures",
        })
    elif figures:
        passes.append("All figures and tables follow section hygiene rules.")

    # 5. Active source files check
    active_files = [f for f in files if f.get("status", "active") == "active"]
    if not active_files:
        issues.append({
            "severity": "info",
            "area": "Sources",
            "message": "No active source files uploaded yet for line-level grounding.",
            "section": "files",
        })
    else:
        passes.append(f"{len(active_files)} active source file(s) available for line-level grounding.")

    plan_verdict = (
        "Your plan is sound. No structural changes suggested."
        if len([i for i in issues if i["severity"] in {"warn", "error"}]) <= 1
        else "A few structural or citation gaps need attention before final export."
    )

    return {
        "total_words": total_words,
        "plan_verdict": plan_verdict,
        "issues": issues,
        "passes": passes,
    }
