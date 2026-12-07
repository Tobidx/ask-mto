#!/usr/bin/env python3
"""Ask MTO RAGAS evaluation (v2).

Scores the live /ask API with RAGAS metrics against hand-written
handbook ground truths for the same 24 questions as run_evals.py:

  - faithfulness: do the answer's claims come from the retrieved passages?
  - answer_relevancy: does the answer address the question?
  - context_precision: are the retrieved passages ranked usefully?
  - context_recall: do the passages cover the ground-truth facts?

The judge model and embeddings use OPENAI_API_KEY from the environment.
Run with the eval venv:  evals/.venv-ragas/bin/python evals/run_ragas.py

Writes evals/ragas_results.json and prints the metric summary.
"""

import json
import os
import sys
import time
from pathlib import Path

import requests

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else \
    "https://mindful-spontaneity-production-f5117311.up.railway.app"
HERE = Path(__file__).parent

# Hand-written reference answers from the Official Driver's Handbook,
# one per eval question (same order as questions.json).
GROUND_TRUTHS = {
    "How old do I need to be to get a G1 licence in Ontario?":
        "You must be at least 16 years old to get a G1 licence in Ontario.",
    "What tests do I need to pass to get my G1 licence?":
        "You must pass a vision test and a knowledge test on the rules of the road and traffic signs.",
    "Who must be in the car with me when I drive with a G1 licence?":
        "A fully licensed accompanying driver with at least four years of driving experience must sit in the front passenger seat.",
    "Can I drive at night with a G1 licence?":
        "No. A G1 driver must not drive between midnight and 5 a.m.",
    "How much alcohol can a G1 driver have in their system?":
        "Zero. A G1 driver's blood alcohol level must be zero.",
    "Which highways can a G1 driver not drive on?":
        "G1 drivers must not drive on 400-series highways or other high-speed expressways with speed limits over 80 km/h, including the Queen Elizabeth Way, the Don Valley Parkway and the Gardiner Expressway.",
    "How long do I have to wait at G1 before I can take the G2 road test?":
        "12 months at Level One, reduced to 8 months if you successfully complete an approved beginner driver education course.",
    "What licence class do I need to drive a car, van or small truck?":
        "A Class G licence is needed to drive a car, van or small truck.",
    "What licence class do I need for a motorcycle?":
        "A Class M licence is needed to ride a motorcycle.",
    "I just moved to Ontario. How long can I drive on my licence from another province?":
        "You may drive on your out-of-province licence for 60 days after moving to Ontario.",
    "What should I bring to my G1 knowledge test?":
        "Bring acceptable identification proving your legal name, date of birth and signature, the applicable licence fees, and glasses or contact lenses if you need them for the vision test.",
    "What is the speed limit in a city or town when it is not posted?":
        "50 km/h where no speed limit is posted in a city, town or other built-up area.",
    "How much space should I leave between my car and a cyclist when passing?":
        "Leave at least one metre of space between your vehicle and the cyclist when passing, where practical.",
    "What does a flashing red traffic light mean?":
        "Treat it like a stop sign: come to a complete stop and proceed only when the way is clear and it is safe.",
    "What must I do when a school bus has its red lights flashing?":
        "Stop for a stopped school bus with its red lights flashing (at least 20 metres away when approaching from behind) and stay stopped until the lights stop flashing.",
    "How long is the graduated licensing system supposed to take from G1 to full G?":
        "A minimum of 20 months (12 months at Level One, or 8 with an approved course, plus 12 months at Level Two), and the whole process must be completed within five years.",
    "Can a G2 driver have alcohol in their system?":
        "No. A G2 driver's blood alcohol level must be zero; the same zero rule applies to all drivers aged 21 and under.",
    "What is the accompanying driver's blood alcohol limit when sitting with a G1 driver?":
        "The accompanying driver's blood alcohol level must be less than .05 per cent.",
    "Do I need insurance to drive in Ontario?":
        "Yes. It is illegal to drive a vehicle in Ontario without insurance; every vehicle on the road must be insured.",
    "What should I do if I am feeling too tired to drive?":
        "Do not keep driving. Pull over somewhere safe, stop and rest or take a nap until you are alert enough to drive safely.",
    "What does a diamond-shaped sign mean?":
        "A diamond-shaped sign is a warning sign that alerts drivers to a hazard or a change in road conditions ahead.",
    "When do I need to renew my driver's licence?":
        "A driver's licence is valid for five years and must be renewed by its expiry date, which falls on your birthday.",
    "What happens if I fail the G1 knowledge test?":
        "You may rewrite the knowledge test again until you pass; a fee is charged for each attempt.",
    "How do I book a road test in Ontario?":
        "Book a road test appointment with DriveTest: online at drivetest.ca, by phone, or in person at a DriveTest Centre.",
}


def collect():
    """Ask every eval question of the live API; keep answers + contexts."""
    questions = json.loads((HERE / "questions.json").read_text())
    samples = []
    for i, item in enumerate(questions, 1):
        q = item["question"]
        for attempt in range(2):
            try:
                resp = requests.post(
                    f"{BASE_URL}/ask",
                    json={"question": q, "include_contexts": True},
                    timeout=120)
                resp.raise_for_status()
                data = resp.json()
                if not data.get("contexts"):
                    raise RuntimeError("API returned no contexts; "
                                       "include_contexts unsupported?")
                break
            except Exception as e:
                if attempt == 1:
                    raise
                print(f"  retry {q[:40]}... after {e}")
                time.sleep(2)
        samples.append({
            "question": q,
            "answer": data.get("answer", ""),
            "contexts": data.get("contexts", []),
            "ground_truth": GROUND_TRUTHS[q],
        })
        print(f"[{i:2d}/{len(questions)}] collected: {q[:60]}")
    return samples


def resolve_api_key():
    """Env var first; otherwise the stored custom.openai credential's
    surrogate (the real key is swapped in by the credential layer on
    requests to api.openai.com; the surrogate itself is never the key)."""
    key = os.getenv("OPENAI_API_KEY")
    if key:
        return key
    sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
    from dynamic_credentials import dynamic_credential_entry
    return dynamic_credential_entry("custom.openai", "access_token")["surrogate"]


class RequestsChatModel:
    """Minimal chat model over plain `requests`.

    The OpenAI SDK's httpx transport bypasses this machine's credential
    swap layer (requests pass through it), so judge calls go through
    requests directly. Wrapped below in a langchain BaseChatModel.
    """

    def __init__(self, api_key, model="gpt-4o-mini"):
        self.api_key = api_key
        self.model = model

    def complete(self, messages):
        import requests as rq
        payload = {"model": self.model, "temperature": 0,
                   "messages": [{"role": m[0], "content": m[1]}
                                for m in messages]}
        last = None
        for attempt in range(3):
            try:
                r = rq.post("https://api.openai.com/v1/chat/completions",
                            headers={"Authorization": f"Bearer {self.api_key}",
                                     "Content-Type": "application/json"},
                            json=payload, timeout=120)
                r.raise_for_status()
                return r.json()["choices"][0]["message"]["content"]
            except Exception as e:  # retry transient transport drops
                last = e
                time.sleep(2 * (attempt + 1))
        raise last


class RequestsEmbeddings:
    def __init__(self, api_key, model="text-embedding-3-small"):
        self.api_key = api_key
        self.model = model

    def _embed(self, texts):
        import requests as rq
        r = rq.post("https://api.openai.com/v1/embeddings",
                    headers={"Authorization": f"Bearer {self.api_key}",
                             "Content-Type": "application/json"},
                    json={"model": self.model, "input": texts}, timeout=120)
        r.raise_for_status()
        return [d["embedding"] for d in r.json()["data"]]

    def embed_documents(self, texts):
        return self._embed(list(texts))

    def embed_query(self, text):
        return self._embed([text])[0]


def build_langchain_wrappers(api_key):
    from langchain_core.embeddings import Embeddings
    from langchain_core.language_models.chat_models import BaseChatModel
    from langchain_core.messages import AIMessage, BaseMessage
    from langchain_core.outputs import ChatGeneration, ChatResult
    from ragas.embeddings import LangchainEmbeddingsWrapper
    from ragas.llms import LangchainLLMWrapper

    backend = RequestsChatModel(api_key)

    class _Chat(BaseChatModel):
        @property
        def _llm_type(self):
            return "requests-openai-chat"

        def _generate(self, messages, stop=None, run_manager=None, **kw):
            role = {"human": "user", "ai": "assistant", "system": "system"}
            conv = [(role.get(m.type, "user"), m.content) for m in messages]
            text = backend.complete(conv)
            return ChatResult(generations=[ChatGeneration(
                message=AIMessage(content=text))])

    class _Emb(Embeddings):
        _inner = RequestsEmbeddings(api_key)

        def embed_documents(self, texts):
            return self._inner.embed_documents(texts)

        def embed_query(self, text):
            return self._inner.embed_query(text)

    return LangchainLLMWrapper(_Chat()), LangchainEmbeddingsWrapper(_Emb())


def main():
    api_key = resolve_api_key()
    saved = HERE / "ragas_samples.json"
    if saved.exists():
        samples = json.loads(saved.read_text())
        print(f"Reusing {len(samples)} saved samples from {saved.name}")
    else:
        samples = collect()
        saved.write_text(json.dumps(samples, indent=1))

    from ragas import EvaluationDataset, SingleTurnSample, evaluate
    from ragas.metrics import (Faithfulness, LLMContextPrecisionWithReference,
                               LLMContextRecall, ResponseRelevancy)
    from ragas.run_config import RunConfig

    judge, embeds = build_langchain_wrappers(api_key)
    dataset = EvaluationDataset(samples=[
        SingleTurnSample(user_input=s["question"], response=s["answer"],
                         retrieved_contexts=s["contexts"],
                         reference=s["ground_truth"])
        for s in samples
    ])
    result = evaluate(
        dataset=dataset,
        metrics=[Faithfulness(), ResponseRelevancy(),
                 LLMContextPrecisionWithReference(), LLMContextRecall()],
        llm=judge, embeddings=embeds,
        run_config=RunConfig(max_workers=4, max_retries=3),
    )
    df = result.to_pandas()
    metric_cols = [c for c in df.columns
                   if c not in ("user_input", "response",
                                "retrieved_contexts", "reference")]
    scores, scored = {}, {}
    for col in metric_cols:
        series = df[col].dropna()
        scored[col] = int(series.count())
        scores[col] = round(float(series.mean()), 4) if len(series) else None
    summary = {"base_url": BASE_URL, "judge_model": "gpt-4o-mini",
               "n_questions": len(samples), "scores": scores,
               "scored_per_metric": scored}
    (HERE / "ragas_results.json").write_text(json.dumps(summary, indent=1))
    print("\n=== RAGAS SUMMARY ===")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
