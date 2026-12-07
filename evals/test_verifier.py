#!/usr/bin/env python3
"""Unit tests for the verifier agent (no API key needed, fake LLM)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "apps" / "backend"))
from app.verifier import verify_answer, regenerate_answer, _parse_verdict


class Doc:
    def __init__(self, text):
        self.page_content = text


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


DOCS = [Doc("A G1 licence holder must have a blood alcohol level below 0.05 when driving with an accompanying driver.")]
Q = "What BAC must a G1 driver have with an accompanying driver?"

# 1. Supported answer passes
llm = FakeLLM(['{"supported": true, "unsupported_claims": []}'])
v = verify_answer(llm, Q, "Below 0.05.", DOCS)
assert v == {"supported": True, "unsupported_claims": [], "checked": True}, v
assert "blood alcohol" in llm.prompts[0]

# 2. Unsupported answer is flagged with claims (the real BAC hallucination case)
llm = FakeLLM(['{"supported": false, "unsupported_claims": ["G1 drivers must have zero blood alcohol"]}'])
v = verify_answer(llm, Q, "Your BAC must be zero.", DOCS)
assert v["supported"] is False and "zero blood alcohol" in v["unsupported_claims"][0], v

# 3. Code fences and stray text are tolerated
assert _parse_verdict('```json\n{"supported": true, "unsupported_claims": []}\n```')["supported"] is True
assert _parse_verdict('Here is my verdict: {"supported": false, "unsupported_claims": ["x"]}')["supported"] is False

# 4. Garbage output fails open
llm = FakeLLM(["I think the answer looks fine to me."])
v = verify_answer(llm, Q, "Below 0.05.", DOCS)
assert v["supported"] is None and v["checked"] is False, v

# 5. LLM exception fails open
class BoomLLM:
    def invoke(self, prompt):
        raise RuntimeError("api down")
v = verify_answer(BoomLLM(), Q, "Below 0.05.", DOCS)
assert v["supported"] is None and v["checked"] is False, v

# 6. No docs or empty answer: not checked
assert verify_answer(FakeLLM([]), Q, "x", [])["checked"] is False
assert verify_answer(FakeLLM([]), Q, "", DOCS)["checked"] is False

# 7. Regeneration names the claims and uses the passages
llm = FakeLLM(["Corrected: below 0.05."])
out = regenerate_answer(llm, Q, DOCS, ["G1 drivers must have zero blood alcohol"])
assert out == "Corrected: below 0.05."
assert "zero blood alcohol" in llm.prompts[0] and "ONLY facts" in llm.prompts[0]

# 8. Regeneration in French adds the language instruction
llm = FakeLLM(["Corrigé."])
regenerate_answer(llm, Q, DOCS, ["claim"], language="fr")
assert "in French" in llm.prompts[0]

# 9. Regeneration failure returns None (caller ships original)
assert regenerate_answer(BoomLLM(), Q, DOCS, ["claim"]) is None
assert regenerate_answer(FakeLLM(["x"]), Q, DOCS, []) is None

# 10. Verify prompt carries the person/class matching rule (v1.3: the
# verifier itself passed a rule transferred to the wrong person)
llm = FakeLLM(['{"supported": true, "unsupported_claims": []}'])
verify_answer(llm, Q, "Below 0.05.", DOCS)
assert "different person or licence class" in llm.prompts[0]

print("verifier tests: 10/10 passed")
