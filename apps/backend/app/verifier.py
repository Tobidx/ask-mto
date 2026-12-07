"""Verifier agent for Ask MTO.

After the RAG pipeline drafts an answer, a verifier pass checks every
factual claim in the draft against the retrieved handbook passages.
If a claim is not supported by the passages, the caller regenerates the
answer once with the unsupported claims named, then verifies again.

Design rules:
- Fail open: if the verifier itself errors or returns unparseable
  output, the verdict is {"supported": None, "checked": False} and the
  original answer ships unchanged. Verification must never break /ask.
- The verifier judges claims, not wording or language. Answers may be
  in French while the passages are in English.
- One regeneration maximum. No loops.
"""

import json
import re

VERIFY_PROMPT = """You are a strict fact-checker for an Ontario driver's handbook assistant.

QUESTION:
{question}

HANDBOOK PASSAGES (the only allowed source of facts):
{context}

DRAFT ANSWER TO CHECK:
{answer}

Check every factual claim in the draft answer against the handbook passages.
A claim is unsupported if the passages do not state it or it contradicts them.
The passages state different rules for different people and licence classes (for example, a learner driver and their accompanying driver have different blood alcohol rules). A claim is unsupported if it applies a rule to a different person or licence class than the passages state it for, even when the rule itself appears in the passages for someone else.
General advice, structure and wording are not factual claims.
The answer may be written in French; judge the claims, not the language.

Return ONLY a JSON object, no other text:
{{"supported": true, "unsupported_claims": []}}
or
{{"supported": false, "unsupported_claims": ["<each unsupported claim, quoted or paraphrased briefly>"]}}"""

REGENERATE_PROMPT = """You are writing a corrected answer for an Ontario driver's handbook assistant.

QUESTION:
{question}
{history_block}
HANDBOOK PASSAGES (the only allowed source of facts):
{context}

A previous draft of this answer contained claims the handbook passages do not support:
{claims}

Write a corrected answer that uses ONLY facts stated in the passages.
Leave out anything the passages do not cover instead of guessing.
The passages may state different rules for different people or licence classes (for example, a learner driver and their accompanying driver). Match every rule to the exact person and class the question asks about; never transfer a rule from one person or class to another.
Keep the same structure as a normal answer (Direct answer / Key rules / Steps / Watch out, as relevant) and stay under 250 words.{language_instruction}"""


def _passages(docs, limit=12):
    return "\n\n".join(d.page_content for d in docs[:limit])


def _parse_verdict(raw):
    """Parse the verifier's JSON, tolerating code fences and stray text."""
    if not raw:
        return None
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.MULTILINE).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        return None
    try:
        data = json.loads(text[start:end + 1])
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict) or "supported" not in data:
        return None
    claims = data.get("unsupported_claims") or []
    if not isinstance(claims, list):
        claims = [str(claims)]
    return {"supported": bool(data["supported"]),
            "unsupported_claims": [str(c) for c in claims],
            "checked": True}


def verify_answer(llm, question, answer, docs):
    """Check an answer against retrieved passages.

    Returns {"supported": bool, "unsupported_claims": [...], "checked": True}
    or, if the verifier could not run, {"supported": None, "checked": False}.
    """
    if not answer or not docs:
        return {"supported": None, "unsupported_claims": [], "checked": False}
    prompt = VERIFY_PROMPT.format(
        question=question, context=_passages(docs), answer=answer)
    try:
        raw = llm.invoke(prompt)
        content = getattr(raw, "content", raw)
        verdict = _parse_verdict(str(content))
    except Exception as e:
        print(f"Verifier error, failing open: {e}")
        return {"supported": None, "unsupported_claims": [], "checked": False}
    if verdict is None:
        print("Verifier returned unparseable output, failing open")
        return {"supported": None, "unsupported_claims": [], "checked": False}
    return verdict


def regenerate_answer(llm, question, docs, unsupported_claims,
                      history_text="", language="en"):
    """Rewrite the answer once, with the unsupported claims removed.

    Returns the corrected answer text, or None if regeneration failed
    (the caller then ships the original answer).
    """
    if not docs or not unsupported_claims:
        return None
    claims = "\n".join(f"- {c}" for c in unsupported_claims)
    history_block = f"\nCONVERSATION SO FAR:\n{history_text}\n" if history_text else ""
    language_instruction = (
        "\nWrite the corrected answer in French." if language == "fr" else "")
    prompt = REGENERATE_PROMPT.format(
        question=question, history_block=history_block,
        context=_passages(docs), claims=claims,
        language_instruction=language_instruction)
    try:
        raw = llm.invoke(prompt)
        content = getattr(raw, "content", raw)
        text = str(content).strip()
        return text or None
    except Exception as e:
        print(f"Regeneration failed, shipping original answer: {e}")
        return None
