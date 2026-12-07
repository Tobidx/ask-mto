"""Router agent for Ask MTO.

One entry point classifies what the user is asking for and dispatches
to the right tool: the RAG answer pipeline, the practice-quiz
generator, a test-readiness mock test, or the road-sign vision flow.

Design rules:
- Fail open to "answer": if the classifier errors or returns
  unparseable output, the message is treated as a factual question and
  the normal /ask pipeline handles it. Routing must never break chat.
- An attached photo routes to the sign tool deterministically; no LLM
  call is spent deciding what a photo is for.
- The classifier only chooses the tool and extracts simple slots
  (question count, topic). It never answers the question itself.
"""

import json
import re

ROUTE_PROMPT = """You route messages for an Ontario driver's handbook assistant.

USER MESSAGE:
{message}

Choose exactly one tool:
- "answer": a factual question about licensing, rules of the road, signs, tests or driving in Ontario, or anything else that is not clearly one of the tools below.
- "quiz": the user wants practice questions, a quiz, a practice test or a drill, without asking for a readiness judgement.
- "readiness": the user asks whether they are ready for their test, whether they should book it, or wants a full mock test that judges readiness.
- "plan": the user wants a study plan, a study schedule, or a day-by-day plan to prepare for their test over several days.

Also extract slots:
- "count": if the user states how many questions they want, that number, otherwise null.
- "days": for the plan tool, if the user states over how many days they want to study, that number, otherwise null.
- "topic": if the user names one of these topics, copy its name exactly, otherwise null: {topics}

Return ONLY a JSON object, no other text:
{{"tool": "answer", "count": null, "topic": null, "days": null}}"""

TOOLS = {"answer", "quiz", "readiness", "plan"}


def _parse_route(raw):
    """Parse the classifier's JSON, tolerating code fences and stray text."""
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
    if not isinstance(data, dict) or data.get("tool") not in TOOLS:
        return None
    count = data.get("count")
    if not isinstance(count, int) or isinstance(count, bool):
        count = None
    days = data.get("days")
    if not isinstance(days, int) or isinstance(days, bool):
        days = None
    topic = data.get("topic")
    if not isinstance(topic, str) or not topic.strip():
        topic = None
    return {"tool": data["tool"], "count": count, "topic": topic,
            "days": days}


def _count_from_text(message):
    """Fallback slot extraction: 'give me 10 questions' -> 10."""
    m = re.search(r"\b(\d{1,2})\s*(?:questions?|qs)\b", message.lower())
    if m:
        return int(m.group(1))
    return None


def _days_from_text(message):
    """Fallback slot extraction: 'a 10 day study plan' -> 10."""
    low = message.lower()
    m = re.search(r"\b(\d{1,2})\s*(days?|weeks?)\b", low)
    if m:
        n = int(m.group(1))
        return n * 7 if m.group(2).startswith("week") else n
    m = re.search(r"\b(one|two|three|four)\s+weeks?\b", low)
    if m:
        words = {"one": 1, "two": 2, "three": 3, "four": 4}
        return words[m.group(1)] * 7
    if "week" in low:
        return 7
    return None


def _topic_from_text(message, topics):
    """Fallback slot extraction: match a known topic name in the text."""
    low = message.lower()
    for name in topics or []:
        words = [w for w in re.split(r"[^a-z]+", name.lower()) if len(w) > 3]
        if words and all(w in low for w in words):
            return name
    return None


def route_message(llm, message, has_image=False, topics=None):
    """Classify a user message and choose a tool.

    Returns {"tool": ..., "count": int|None, "topic": str|None,
             "checked": bool}. "checked" is False when the classifier
    could not run and the answer tool was chosen as the fallback.
    """
    if has_image:
        return {"tool": "sign", "count": None, "topic": None, "days": None,
                "checked": True}
    fallback = {"tool": "answer", "count": None, "topic": None,
                "days": None, "checked": False}
    if not message or not message.strip():
        return fallback
    prompt = ROUTE_PROMPT.format(
        message=message, topics=", ".join(topics or []))
    try:
        raw = llm.invoke(prompt)
        content = getattr(raw, "content", raw)
        route = _parse_route(str(content))
    except Exception as e:
        print(f"Router error, falling back to answer: {e}")
        return fallback
    if route is None:
        print("Router returned unparseable output, falling back to answer")
        return fallback
    if route["count"] is None:
        route["count"] = _count_from_text(message)
    if route["count"] is not None:
        route["count"] = max(1, min(30, route["count"]))
    if route.get("days") is None:
        route["days"] = _days_from_text(message)
    if route.get("days") is not None:
        route["days"] = max(1, min(30, route["days"]))
    if route["topic"] is None:
        route["topic"] = _topic_from_text(message, topics)
    elif topics and route["topic"] not in topics:
        route["topic"] = _topic_from_text(message, topics)
    route["checked"] = True
    return route
