#!/usr/bin/env python3
"""Unit tests for the router agent (no API key needed, fake LLM)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "apps" / "backend"))
from app.router import route_message, _parse_route

TOPICS = ["Licence eligibility", "G1 restrictions", "Sharing the road",
          "Alcohol, drugs and penalties"]


class FakeResp:
    def __init__(self, content):
        self.content = content


class FakeLLM:
    def __init__(self, replies):
        self.replies = list(replies)
        self.prompts = []

    def invoke(self, prompt):
        self.prompts.append(prompt)
        return FakeResp(self.replies.pop(0))


class BoomLLM:
    def invoke(self, prompt):
        raise RuntimeError("api down")


# 1. Quiz intent is routed to the quiz tool
llm = FakeLLM(['{"tool": "quiz", "count": null, "topic": null}'])
r = route_message(llm, "Give me a practice quiz", topics=TOPICS)
assert r["tool"] == "quiz" and r["checked"] is True, r

# 2. Readiness intent is routed to the readiness tool
llm = FakeLLM(['{"tool": "readiness", "count": null, "topic": null}'])
r = route_message(llm, "Am I ready to book my G1 test?", topics=TOPICS)
assert r["tool"] == "readiness", r

# 3. Factual question routes to answer
llm = FakeLLM(['{"tool": "answer", "count": null, "topic": null}'])
r = route_message(llm, "How old do I need to be for a G1?", topics=TOPICS)
assert r["tool"] == "answer" and r["checked"] is True, r

# 4. Code fences around the JSON are tolerated
llm = FakeLLM(['```json\n{"tool": "quiz", "count": 5, "topic": null}\n```'])
r = route_message(llm, "quiz me", topics=TOPICS)
assert r["tool"] == "quiz" and r["count"] == 5, r

# 5. Garbage output fails open to answer
llm = FakeLLM(["I think this is a quiz request"])
r = route_message(llm, "quiz me", topics=TOPICS)
assert r["tool"] == "answer" and r["checked"] is False, r

# 6. Classifier exception fails open to answer
r = route_message(BoomLLM(), "quiz me", topics=TOPICS)
assert r["tool"] == "answer" and r["checked"] is False, r

# 7. Unknown tool name fails open to answer
llm = FakeLLM(['{"tool": "teleport", "count": null, "topic": null}'])
r = route_message(llm, "beam me up", topics=TOPICS)
assert r["tool"] == "answer" and r["checked"] is False, r

# 8. A photo routes to the sign tool without any LLM call
llm = FakeLLM([])
r = route_message(llm, "what is this?", has_image=True, topics=TOPICS)
assert r["tool"] == "sign" and r["checked"] is True and llm.prompts == [], r

# 9. Count from the classifier is clamped to 1..30
llm = FakeLLM(['{"tool": "quiz", "count": 99, "topic": null}'])
r = route_message(llm, "huge quiz", topics=TOPICS)
assert r["count"] == 30, r

# 10. Count falls back to the message text when the classifier omits it
llm = FakeLLM(['{"tool": "quiz", "count": null, "topic": null}'])
r = route_message(llm, "Give me 12 questions", topics=TOPICS)
assert r["count"] == 12, r

# 11. Topic named in the message is matched against the known topics
llm = FakeLLM(['{"tool": "quiz", "count": null, "topic": null}'])
r = route_message(llm, "Quiz me on sharing the road", topics=TOPICS)
assert r["topic"] == "Sharing the road", r

# 12. A hallucinated topic name is dropped back to the text match
llm = FakeLLM(['{"tool": "quiz", "count": null, "topic": "Astrology"}'])
r = route_message(llm, "Quiz me on G1 restrictions", topics=TOPICS)
assert r["topic"] == "G1 restrictions", r

# 13. Empty message fails open to answer without an LLM call
llm = FakeLLM([])
r = route_message(llm, "   ", topics=TOPICS)
assert r["tool"] == "answer" and r["checked"] is False and llm.prompts == [], r

# 14. _parse_route rejects non-dict and missing-tool payloads
assert _parse_route('{"count": 3}') is None
assert _parse_route('[1,2]') is None
assert _parse_route('') is None

# 15. Study plan requests route to the plan tool with the days slot
llm = FakeLLM(['{"tool": "plan", "count": null, "topic": null, "days": 10}'])
r = route_message(llm, "Make me a study plan for the next 10 days", topics=TOPICS)
assert r["tool"] == "plan" and r["days"] == 10, r

# 16. Plan days fall back to the message text, including word numbers
llm = FakeLLM(['{"tool": "plan", "count": null, "topic": null, "days": null}'])
r = route_message(llm, "I want a two week study plan", topics=TOPICS)
assert r["tool"] == "plan" and r["days"] == 14, r

# 17. Plan days clamp to 30 and default to None when unstated
llm = FakeLLM(['{"tool": "plan", "count": null, "topic": null, "days": 90}'])
r = route_message(llm, "Study plan please", topics=TOPICS)
assert r["days"] == 30, r
llm = FakeLLM(['{"tool": "plan", "count": null, "topic": null, "days": null}'])
r = route_message(llm, "Study plan please", topics=TOPICS)
assert r["days"] is None, r

print("router tests: 17/17 passed")
