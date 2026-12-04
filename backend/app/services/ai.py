import json
import urllib.request

from app.core.config import settings


def generate_guidance(section_key: str, text: str, sources: list[dict], mode: str) -> dict:
    if settings.openai_api_key:
        try:
            return _provider_guidance(section_key, text, sources, mode)
        except Exception:
            pass
    return _fallback_guidance(section_key, text, sources, mode)


def _fallback_guidance(section_key: str, text: str, sources: list[dict], mode: str) -> dict:
    wc = len(text.split()) if text.strip() else 0
    src = sources[0]["filename"] if sources else "your uploaded sources"
    points = [
        f"State the main claim for {section_key.replace('.', ' / ')} in one clear sentence.",
        f"Add evidence or reasoning and connect it to {src}.",
        "Explain why this point matters to your research question.",
    ]
    if wc < 40:
        points.insert(0, "Start with a short context sentence so the reader knows what this section covers.")
    draft = (
        f"This section addresses {section_key.replace('.', ' / ')}. "
        f"Based on {src}, the key point is [state your point]. "
        "This matters because [explain relevance to your research question]."
    )
    return {
        "mode": mode,
        "points": points,
        "draft_reference": draft,
        "grounded": bool(sources),
        "sources": [{"filename": s.get("filename"), "id": s.get("id")} for s in sources[:3]],
        "note": "Fallback guidance (set OPENAI_API_KEY for model-generated guidance).",
    }


def _provider_guidance(section_key: str, text: str, sources: list[dict], mode: str) -> dict:
    prompt = {
        "section": section_key,
        "mode": mode,
        "text": text[:4000],
        "sources": sources[:5],
        "instruction": "Return JSON with keys points(array of short strings), draft_reference(string), grounded(boolean). Do not claim facts not in sources.",
    }
    body = json.dumps({
        "model": settings.ai_model,
        "messages": [
            {"role": "system", "content": "You are an academic writing assistant. Be concise and source-grounded."},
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
    content = data["choices"][0]["message"]["content"]
    try:
        parsed = json.loads(content)
    except Exception:
        parsed = {"points": [content[:300]], "draft_reference": content[:800], "grounded": bool(sources)}
    parsed.setdefault("points", [])
    parsed.setdefault("draft_reference", "")
    parsed.setdefault("grounded", bool(sources))
    parsed["mode"] = mode
    parsed["sources"] = [{"filename": s.get("filename"), "id": s.get("id")} for s in sources[:3]]
    return parsed
