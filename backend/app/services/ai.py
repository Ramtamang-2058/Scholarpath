import json
import re
import urllib.parse
import urllib.request

from app.core.config import settings

STOPWORDS = {
    "about", "across", "after", "among", "and", "are", "because", "been", "being",
    "between", "both", "but", "can", "could", "did", "does", "doing", "done",
    "during", "each", "examine", "examining", "experienced", "experiences", "explore",
    "exploring", "for", "from", "had", "has", "have", "having", "how", "into",
    "investigate", "investigating", "its", "may", "might", "more", "most", "nor",
    "not", "onto", "other", "our", "over", "paper", "research", "role", "should",
    "study", "studies", "than", "that", "the", "their", "them", "then", "there",
    "these", "they", "this", "those", "through", "toward", "towards", "under",
    "understand", "understanding", "upon", "use", "used", "using", "was", "were",
    "what", "when", "where", "which", "while", "who", "whom", "whose", "why",
    "will", "with", "within", "without", "would", "yet", "your",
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
    "title_rationale": [
        "What is the core topic, why is it urgent now, and who benefits from this study?",
        "What background context frames your proposal?",
    ],
    "problem_statement": [
        "What specific knowledge or practice gap exists, and what evidence proves it is unresolved?",
        "What happens if this problem remains unaddressed?",
    ],
    "objectives": [
        "What are your main research objective and 2–4 specific objectives or hypotheses?",
        "How does each objective align with your methodology?",
    ],
    "timeline": [
        "What are the concrete research phases, ethical milestones, and resource requirements?",
        "How will risks or delays be mitigated?",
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
    if doc_type == "proposal":
        return [
            {"step": 1, "title": "Frame title, background & rationale", "ai_role": "Sharpens your proposal topic into a clear scholarly rationale.", "status": "done" if topic.strip() else "pending"},
            {"step": 2, "title": "Map concepts & research gap", "ai_role": "Builds a visual concept map connecting theory, evidence, and your gap.", "status": "pending"},
            {"step": 3, "title": "State problem & research objectives", "ai_role": f"Aligns {method} questions/hypotheses with measurable aims.", "status": "pending"},
            {"step": 4, "title": "Upload & screen preliminary literature", "ai_role": f"Parses foundational papers into citeable lines ({file_count} uploaded).", "status": "done" if file_count > 0 else "pending"},
            {"step": 5, "title": "Draft preliminary literature synthesis", "ai_role": "Maps themes and disagreements across prior studies.", "status": "pending"},
            {"step": 6, "title": "Specify proposed methodology & ethics", "ai_role": "Checks sampling, instruments/coding, and IRB/ethics protocol.", "status": "pending"},
            {"step": 7, "title": "Plan timeline, resources & deliverables", "ai_role": "Structures realistic milestones, tables, and budget/resource needs.", "status": "pending"},
            {"step": 8, "title": "Refine author voice & humanize prose", "ai_role": "Flags stiff phrasing, passive bloat, and ungrounded claims.", "status": "pending"},
            {"step": 9, "title": "Apply college / university template", "ai_role": "Extracts margins, fonts, and spacing from your institution template.", "status": "pending"},
            {"step": 10, "title": "Audit proposal & promote to full study", "ai_role": "Exports proposal DOCX/MD and promotes seamlessly to thesis/paper.", "status": "pending"},
        ]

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
    seen: list[str] = []
    for tok in _tokens(raw):
        if tok not in seen:
            seen.append(tok)
    primary = seen[:3] or ["phenomenon", "outcome"]
    secondary = seen[3:6] or [method or "empirical", "context"]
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


def _extract_concept_phrases(text: str, limit: int = 4) -> list[str]:
    """Extract clean, human-readable 1-2 word concept phrases without stopwords."""
    raw_clauses = re.split(r"[,.;:!?]+|\b(?:and|or|during|under|while|with|through|between|among|in)\b", (text or ""), flags=re.IGNORECASE)
    phrases: list[str] = []
    seen_tokens: set[str] = set()

    for clause in raw_clauses:
        words = [w for w in re.findall(r"[A-Za-z][A-Za-z'-]{2,}", clause) if w.lower() not in STOPWORDS]
        if not words:
            continue
        # Prefer 2-word noun phrases when available, skipping already-captured terms
        if len(words) >= 2:
            pair = words[:2]
            low_pair = {w.lower() for w in pair}
            if not low_pair.issubset(seen_tokens):
                seen_tokens.update(low_pair)
                phrases.append(" ".join(w.capitalize() for w in pair))
        elif words[0].lower() not in seen_tokens:
            seen_tokens.add(words[0].lower())
            phrases.append(words[0].capitalize())
        if len(phrases) >= limit:
            break

    return phrases


def generate_concept_map(
    title: str,
    topic: str,
    method: str,
    files: list[dict],
) -> dict:
    """Generate a source-grounded visual concept map for the author."""
    if settings.openai_api_key:
        try:
            indexed = _rank_lines_for_query(files, f"{title} {topic}", limit=10)
            valid_refs = {(x["file_id"], x["line"]): x for x in indexed}
            prompt = {
                "title": title,
                "topic": topic,
                "method": method,
                "source_lines": indexed,
                "instruction": (
                    "Return JSON with keys: nodes (list of {id, label, role, summary, file_id, line}), "
                    "edges (list of {id, source, target, label, polarity}). "
                    "Roles must be one of: question, concept, evidence, method, gap. "
                    "Polarity must be one of: yes, no, neutral. "
                    "Only cite file_id and line that appear in source_lines; otherwise null."
                ),
            }
            body = json.dumps({
                "model": settings.ai_model,
                "messages": [
                    {"role": "system", "content": "You are Paperwise, building an author-owned concept map."},
                    {"role": "user", "content": json.dumps(prompt)},
                ],
                "temperature": 0.25,
            }).encode()
            req = urllib.request.Request(
                settings.openai_base_url.rstrip("/") + "/chat/completions",
                data=body,
                headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode())
            parsed = json.loads(data["choices"][0]["message"]["content"])
            raw_nodes = parsed.get("nodes", [])[:10]
            raw_edges = parsed.get("edges", [])[:14]
            if raw_nodes:
                nodes = []
                for idx, n in enumerate(raw_nodes):
                    ref = valid_refs.get((n.get("file_id"), n.get("line")))
                    col = idx % 3
                    row = idx // 3
                    nodes.append({
                        "id": str(n.get("id") or f"n{idx + 1}"),
                        "label": str(n.get("label") or "Concept")[:80],
                        "role": n.get("role") if n.get("role") in {"question", "concept", "evidence", "method", "gap"} else "concept",
                        "summary": str(n.get("summary") or "")[:240],
                        "file_id": ref["file_id"] if ref else None,
                        "filename": ref["filename"] if ref else None,
                        "line": ref["line"] if ref else None,
                        "x": 90 + col * 260,
                        "y": 60 + row * 150,
                    })
                valid_ids = {n["id"] for n in nodes}
                edges = [
                    {
                        "id": str(e.get("id") or f"e{ei + 1}"),
                        "source": str(e.get("source")),
                        "target": str(e.get("target")),
                        "label": str(e.get("label") or "relates to")[:40],
                        "polarity": e.get("polarity") if e.get("polarity") in {"yes", "no", "neutral"} else "neutral",
                    }
                    for ei, e in enumerate(raw_edges)
                    if str(e.get("source")) in valid_ids and str(e.get("target")) in valid_ids
                ]
                return {"nodes": nodes, "edges": edges, "note": f"Model-mapped ({settings.ai_model}) with source verification."}
        except Exception:
            pass

    # Grounded deterministic concept map builder
    focus = (topic or title or "Core research focus").strip()
    phrases = _extract_concept_phrases(focus, limit=4)
    if len(phrases) < 2 and title:
        for extra in _extract_concept_phrases(title, limit=3):
            if extra not in phrases:
                phrases.append(extra)
    c1 = phrases[0] if len(phrases) > 0 else "Core Phenomenon"
    c2 = phrases[1] if len(phrases) > 1 else "Contextual Factors"
    c3 = phrases[2] if len(phrases) > 2 else "Observed Outcomes"

    evidence_lines = _rank_lines_for_query(files, focus, limit=6)

    nodes = [
        {
            "id": "n_q",
            "label": (title or "Research Question")[:60],
            "role": "question",
            "summary": focus[:220],
            "file_id": None,
            "filename": None,
            "line": None,
            "x": 340,
            "y": 40,
        },
        {
            "id": "n_c1",
            "label": c1[:48],
            "role": "concept",
            "summary": f"Primary focus around {c1.lower()} in this study.",
            "file_id": None,
            "filename": None,
            "line": None,
            "x": 80,
            "y": 190,
        },
        {
            "id": "n_c2",
            "label": f"{c2} & {c3}"[:48] if len(phrases) >= 3 else c2[:48],
            "role": "concept",
            "summary": f"How {c2.lower()} relates to {c3.lower()} across your evidence.",
            "file_id": None,
            "filename": None,
            "line": None,
            "x": 340,
            "y": 190,
        },
        {
            "id": "n_gap",
            "label": "Unresolved Literature Gap",
            "role": "gap",
            "summary": "What existing studies leave unmeasured or under-explained.",
            "file_id": None,
            "filename": None,
            "line": None,
            "x": 600,
            "y": 190,
        },
        {
            "id": "n_m",
            "label": f"{method.capitalize()} Inquiry",
            "role": "method",
            "summary": f"Empirical {method} design, sampling, and ethics protocol addressing the gap.",
            "file_id": None,
            "filename": None,
            "line": None,
            "x": 340,
            "y": 350,
        },
    ]

    edges = [
        {"id": "e1", "source": "n_c1", "target": "n_q", "label": "Yes · frames", "polarity": "yes"},
        {"id": "e2", "source": "n_c2", "target": "n_q", "label": "Yes · explains", "polarity": "yes"},
        {"id": "e3", "source": "n_gap", "target": "n_q", "label": "No · unresolved gap", "polarity": "no"},
        {"id": "e4", "source": "n_m", "target": "n_gap", "label": "investigates", "polarity": "neutral"},
        {"id": "e5", "source": "n_c1", "target": "n_c2", "label": "influences", "polarity": "yes"},
    ]

    c1_tokens = set(_tokens(c1))
    c2_tokens = set(_tokens(f"{c2} {c3}"))

    for idx, ev in enumerate(evidence_lines):
        nid = f"n_ev{idx + 1}"
        ex_low = ev["excerpt"].lower()
        is_neg = any(w in ex_low for w in ("not studied", "rarely", "fell", "lack", "barrier", "however", "unreliable", "no significant", "gap", "limit"))
        polarity = "no" if is_neg else "yes"
        col = idx % 3
        row = idx // 3
        nodes.append({
            "id": nid,
            "label": f"{ev['filename'][:22]} (L{ev['line']})",
            "role": "evidence",
            "summary": ev["excerpt"][:200],
            "file_id": ev["file_id"],
            "filename": ev["filename"],
            "line": ev["line"],
            "x": 80 + col * 260,
            "y": 490 + row * 135,
        })
        ev_tokens = set(_tokens(ex_low))
        s1 = len(ev_tokens & c1_tokens)
        s2 = len(ev_tokens & c2_tokens)
        target = "n_gap" if is_neg else ("n_c2" if s2 > s1 else "n_c1")
        edges.append({
            "id": f"eev{idx + 1}",
            "source": nid,
            "target": target,
            "label": "No · barrier / gap" if is_neg else "Yes · supports",
            "polarity": polarity,
        })

    return {
        "nodes": nodes,
        "edges": edges,
        "note": (
            f"Mindmap built from {len(evidence_lines)} scanned document line(s) with Yes/No connections."
            if evidence_lines
            else "Mindmap built from your topic. Upload papers in Literature Review to attach Yes/No evidence links."
        ),
    }


HUMANIZER_PHRASES: list[tuple[str, str, str]] = [
    ("delve into", "examine / analyze", "Overused generic phrasing; name the specific analytical action."),
    ("it is worth noting that", "notably / directly state the point", "Throat-clearing opener slows down scholarly prose."),
    ("in today's rapidly evolving", "in recent", "Journalistic cliché; anchor in a specific timeframe or context."),
    ("plays a crucial role", "shapes / drives / strongly influences", "Vague filler; specify how or how much it matters."),
    ("a myriad of", "several / diverse / many", "Inflated diction; prefer concrete count or scope."),
    ("serves as a testament to", "demonstrates / shows", "Dramatic phrasing out of place in empirical writing."),
    ("underscores the importance of", "highlights why ... matters", "Stiff nominal phrasing; state the direct implication."),
    ("in order to", "to", "Wordy connector; tighten for cleaner rhythm."),
    ("due to the fact that", "because", "Wordy clause; direct causal phrasing reads more naturally."),
    ("a significant number of", "many / N participants", "Prefer exact count or concise quantifier."),
    ("utilize", "use", "Unnecessary Latinate inflation; plain verbs read more human."),
    ("commence", "begin / start", "Overly formal verb when plain English is clearer."),
    ("as a result of", "because of / from", "Trim prepositional stacking."),
]


def humanize_draft(
    text: str,
    section_key: str = "",
    tone: str = "academic_natural",
    method: str = "qualitative",
) -> dict:
    """Analyze prose rhythm, stiffness, passive bloat, and propose author-voice humanizer edits."""
    raw = (text or "").strip()
    if not raw:
        return {
            "score": 0,
            "word_count": 0,
            "sentence_count": 0,
            "avg_sentence_words": 0,
            "cadence_note": "Write or paste a paragraph first to inspect voice and rhythm.",
            "suggestions": [],
            "polished_preview": "",
        }

    if settings.openai_api_key:
        try:
            prompt = {
                "text": raw[:4000],
                "section_key": section_key,
                "method": method,
                "tone": tone,
                "instruction": (
                    "Act as an academic editor helping an author sound natural, clear, and authentically human "
                    "(never fabricating citations or altering factual meaning). "
                    "Return JSON with keys: score (0-100), cadence_note (string), "
                    "suggestions (list of {original, replacement, reason, kind}), polished_preview (string)."
                ),
            }
            body = json.dumps({
                "model": settings.ai_model,
                "messages": [
                    {"role": "system", "content": "You are Paperwise's Author Voice & Humanizer Coach."},
                    {"role": "user", "content": json.dumps(prompt)},
                ],
                "temperature": 0.3,
            }).encode()
            req = urllib.request.Request(
                settings.openai_base_url.rstrip("/") + "/chat/completions",
                data=body,
                headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode())
            parsed = json.loads(data["choices"][0]["message"]["content"])
            sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", raw) if s.strip()]
            words = raw.split()
            return {
                "score": int(parsed.get("score", 80)),
                "word_count": len(words),
                "sentence_count": len(sentences),
                "avg_sentence_words": round(len(words) / max(1, len(sentences)), 1),
                "cadence_note": str(parsed.get("cadence_note", "")),
                "suggestions": parsed.get("suggestions", [])[:8],
                "polished_preview": str(parsed.get("polished_preview", raw)),
            }
        except Exception:
            pass

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", raw) if s.strip()]
    lengths = [len(s.split()) for s in sentences] or [len(raw.split())]
    total_words = sum(lengths)
    avg_len = round(total_words / len(lengths), 1)
    spread = (max(lengths) - min(lengths)) if len(lengths) > 1 else 0

    suggestions: list[dict] = []
    polished = raw

    # 1. Detect stiff / robotic phrases & wordy nominalizations
    for phrase, repl, reason in HUMANIZER_PHRASES:
        pattern = re.compile(re.escape(phrase), re.IGNORECASE)
        m = pattern.search(polished)
        if m:
            matched_text = m.group(0)
            simple_repl = repl.split("/")[0].strip()
            if matched_text[0].isupper():
                simple_repl = simple_repl[0].upper() + simple_repl[1:]
            suggestions.append({
                "original": matched_text,
                "replacement": simple_repl,
                "reason": reason,
                "kind": "voice",
            })
            polished = pattern.sub(simple_repl, polished)

    # 2. Flag overly long sentences (>34 words)
    for s in sentences:
        wc_s = len(s.split())
        if wc_s > 34 and len(suggestions) < 8:
            suggestions.append({
                "original": s[:140] + ("…" if len(s) > 140 else ""),
                "replacement": "Split into two shorter sentences: state the finding first, then the mechanism.",
                "reason": f"Long sentence ({wc_s} words) tires readers; varying short and medium sentences sounds more natural.",
                "kind": "rhythm",
            })

    # 3. Flag passive voice clusters
    passive_hits = re.findall(r"\b(?:was|were|is|are|been)\s+\w+ed\b", raw, re.IGNORECASE)
    if len(passive_hits) >= 3 and len(suggestions) < 8:
        suggestions.append({
            "original": ", ".join(passive_hits[:3]),
            "replacement": "Use active subjects where appropriate (e.g., 'Participants reported…' or 'We interviewed…').",
            "reason": f"Detected {len(passive_hits)} passive constructions; active verbs clarify who acted.",
            "kind": "clarity",
        })

    # 4. Flag repetitive sentence openers
    openers = [s.split()[0].lower().strip(",.") for s in sentences if s.split()]
    for op in set(openers):
        if openers.count(op) >= 3 and len(suggestions) < 8:
            suggestions.append({
                "original": f"Repeated opener '{op.capitalize()}' ({openers.count(op)}x)",
                "replacement": "Vary your paragraph openings with transitions tied to evidence or contrast.",
                "reason": "Repetitive sentence starts flatten your natural author rhythm.",
                "kind": "rhythm",
            })

    # 5. Check citation grounding if paragraph has >= 45 words and no ((cite)) or {{fig}}
    if total_words >= 45 and "((" not in raw and "{{" not in raw and section_key not in {"abstract", "acknowledgments"}:
        suggestions.append({
            "original": "Paragraph has no citation or figure marker",
            "replacement": "Anchor key claims with ((cite_key)) or {{figure_key}}.",
            "reason": "Grounded author prose ties empirical claims to specific sources or tables.",
            "kind": "grounding",
        })

    if len(sentences) >= 3 and spread <= 3:
        cadence_note = f"Sentence lengths are very uniform ({min(lengths)}–{max(lengths)} words). Mix in a crisp 8–12 word sentence for natural human cadence."
    elif avg_len > 26:
        cadence_note = f"Average sentence length is {avg_len} words. Trimming filler phrases will sharpen your author voice."
    else:
        cadence_note = f"Healthy sentence rhythm ({len(sentences)} sentences, avg {avg_len} words, range {min(lengths)}–{max(lengths)})."

    penalty = len([s for s in suggestions if s["kind"] in {"voice", "clarity"}]) * 8 + (6 if len(sentences) >= 3 and spread <= 3 else 0)
    score = max(48, min(98, 96 - penalty))

    return {
        "score": score,
        "word_count": total_words,
        "sentence_count": len(sentences),
        "avg_sentence_words": avg_len,
        "cadence_note": cadence_note,
        "suggestions": suggestions,
        "polished_preview": polished,
    }


def analyze_knowledge_graph(
    title: str,
    topic: str,
    method: str,
    cmap: dict,
    files: list[dict],
) -> dict:
    """Analyze an Obsidian-style qualitative/conceptual knowledge graph via Athena."""
    nodes = list((cmap or {}).get("nodes") or [])
    edges = list((cmap or {}).get("edges") or [])
    node_map = {n.get("id"): n for n in nodes if n.get("id")}

    deg: dict[str, int] = {nid: 0 for nid in node_map}
    yes_edges: list[dict] = []
    no_edges: list[dict] = []
    neutral_edges: list[dict] = []

    for e in edges:
        src = e.get("source")
        tgt = e.get("target")
        if src in deg:
            deg[src] += 1
        if tgt in deg:
            deg[tgt] += 1
        pol = e.get("polarity") or "neutral"
        if pol == "yes":
            yes_edges.append(e)
        elif pol == "no":
            no_edges.append(e)
        else:
            neutral_edges.append(e)

    hubs = sorted(
        [
            {
                "id": nid,
                "label": node_map[nid].get("label", nid),
                "role": node_map[nid].get("role", "concept"),
                "degree": d,
                "filename": node_map[nid].get("filename"),
                "line": node_map[nid].get("line"),
            }
            for nid, d in deg.items()
        ],
        key=lambda x: x["degree"],
        reverse=True,
    )

    orphans = [
        node_map[nid].get("label", nid)
        for nid, d in deg.items()
        if d == 0
    ]
    ungrounded_concepts = [
        node_map[nid].get("label", nid)
        for nid in node_map
        if node_map[nid].get("role") in {"concept", "gap"} and not any(
            (e.get("source") == nid and node_map.get(e.get("target"), {}).get("file_id"))
            or (e.get("target") == nid and node_map.get(e.get("source"), {}).get("file_id"))
            for e in edges
        )
    ]

    tensions = [
        f"{node_map[e['source']].get('label', e['source'])} ↛ {node_map[e['target']].get('label', e['target'])} ({e.get('label', 'contradicts')})"
        for e in no_edges
        if e.get("source") in node_map and e.get("target") in node_map
    ]

    clusters = [
        f"{node_map[e['source']].get('label', e['source'])} → {node_map[e['target']].get('label', e['target'])} ({e.get('label', 'supports')})"
        for e in yes_edges[:6]
        if e.get("source") in node_map and e.get("target") in node_map
    ]

    top_hubs_str = ", ".join(f"{h['label']} ({h['degree']} links)" for h in hubs[:3]) or "None yet"
    summary_lines = [
        f"Knowledge Graph Synthesis for \"{title}\" ({method}): {len(nodes)} nodes, {len(edges)} links ({len(yes_edges)} Yes, {len(no_edges)} No, {len(neutral_edges)} Relates) across {len(files)} active sources.",
        f"• Central Hub Concepts: {top_hubs_str}",
    ]
    if clusters:
        summary_lines.append("• Supporting Evidence Paths: " + "; ".join(clusters[:3]))
    if tensions:
        summary_lines.append("• Negative Cases / Tensions for Discussion: " + "; ".join(tensions[:3]))
    if orphans:
        summary_lines.append("• Isolated Nodes (connect or prune): " + ", ".join(orphans[:4]))
    elif ungrounded_concepts:
        summary_lines.append("• Concepts Needing Source Citations: " + ", ".join(ungrounded_concepts[:4]))

    return {
        "node_count": len(nodes),
        "edge_count": len(edges),
        "yes_count": len(yes_edges),
        "no_count": len(no_edges),
        "hubs": hubs[:5],
        "orphans": orphans,
        "ungrounded_concepts": ungrounded_concepts,
        "tensions": tensions,
        "supporting_paths": clusters,
        "discussion_brief": "\n".join(summary_lines),
        "note": f"Athena Graph Analyst evaluated {len(nodes)} nodes and {len(edges)} links ({topic[:60]}).",
    }
