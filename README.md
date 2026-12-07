# Ask MTO — Ontario Driver's Licensing Assistant

A production Retrieval-Augmented Generation (RAG) chatbot that answers questions about Ontario driver's licensing, grounded in the Official MTO Driver's Handbook, with a cited source excerpt on every answer.

**Live demo: [ask-mto.com](https://ask-mto.com)** · API docs: [/docs](https://mindful-spontaneity-production-f5117311.up.railway.app/docs)

![Python](https://img.shields.io/badge/python-3.11+-blue.svg)
![FastAPI](https://img.shields.io/badge/FastAPI-green.svg)
![Next.js](https://img.shields.io/badge/Next.js-14.2-black)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

## What it does

- Answers G1/G2 licensing questions in plain language: eligibility, restrictions, road tests, signs, and rules of the road
- Every answer is grounded in retrieved handbook passages and returns up to 3 cleaned source excerpts the user can expand and read
- Answers follow a consistent structure: direct answer first, then **Key rules**, **Steps**, and **Watch out** sections only when they apply
- Conversational: follow-ups and challenges ("I thought it was 15") are rewritten into standalone questions using the chat history before retrieval, so context is never lost
- **G1 Practice Test mode** ([/quiz](https://ask-mto.com/quiz)): generates a scored multiple-choice test from handbook passages across 10 topics, with per-question explanations and sources. Answers are held server-side until submission
- **Streaming answers:** chat replies stream token by token over server-sent events (`/ask/stream`), so reading can start while the answer is still being written
- **Road-sign photos:** upload a photo of a sign in the chat; a GPT-4o-mini vision pass describes it (shape, colour, symbols), the description drives retrieval, and the answer is grounded in the handbook like any other
- **Bilingual:** an EN/FR toggle switches the whole interface and the answers (headings included) to French; the answer cache is language-aware so the two never mix

## Architecture

```mermaid
flowchart LR
    U[User] --> F[Next.js 14 frontend<br/>React + Tailwind, react-markdown]
    F -->|POST /ask + history| B[FastAPI backend]
    B --> C[Condense chain<br/>follow-up → standalone retrieval query]
    C --> R[FAISS retriever<br/>text-embedding-ada-002, k=8]
    R --> V[(Vectorstore<br/>72 handbook chunks, OCR + TF-IDF)]
    B --> L[Conversational answer chain<br/>GPT-4o-mini: handbook context +<br/>real conversation + user's exact words]
    L --> B
    B -->|answer + source excerpts| F
```

Both services deploy on Railway from this repo: the backend from `apps/backend` (Dockerfile, auto-deploys on push), the frontend from `apps/frontend` (Nixpacks). The RAG components preload in a background thread at startup, and standalone repeat questions are served from an in-memory answer cache.

## Engineering highlights

- **Conversational retrieval and generation:** the frontend sends the last 6 messages with each request. A condense chain (LangChain `LLMChain`) rewrites the follow-up into a standalone query used *only for retrieval*; generation runs through a separate conversational answer chain that sees the handbook context, the real conversation, and the user's exact words, so it can judge conclusions, challenges, and fragments ("So I can't take my G1 at 18" → it can: 16 is a minimum, not the only age). This replaced both a keyword heuristic that silently dropped context and a first design where the answer model only ever saw the rewritten question. A scripted 5-turn regression test lives in `evals/conversation_test.py`.
- **Grounding controls:** the prompt forbids inventing facts and forbids transferring rules between licence classes or people (a real failure this caught is documented under Evaluation). Specific facts (numbers, limits, fees) are held to a stricter standard than general definitions.
- **Structured output:** answers are generated in a fixed markdown structure and rendered with `react-markdown`; source excerpts are cleaned server-side (sentence-boundary start, OCR bullet repair, 280-char cap) and shown as collapsible citation cards.
- **Performance:** startup preloading removed a ~22s cold first question; measured warm latency is ~2.1s average end to end (see Evaluation). Repeat questions hit the in-memory cache.
- **Production debugging:** this app has survived a LangChain 1.x breaking change (fixed by pinning `langchain<1.0`), an OpenAI model deprecation (`gpt-3.5-turbo` → `gpt-4o-mini`, embeddings intentionally unchanged so the FAISS index stayed valid), and an exhausted API quota, each diagnosed from live logs and API responses.

## Evaluation

A regression eval lives in [`evals/`](evals/): 24 G1 questions with known handbook facts, run against the live API by `evals/run_evals.py`. Each answer is scored on whether it contains the expected fact, whether handbook sources were returned, and latency.

Latest run (2026-12-06, against the production backend):

| Metric | Result |
|---|---|
| Questions | 24 |
| Passed | 24 (100%) |
| Answers with sources | 100% |
| Latency, average | 1.92s |
| Latency, p95 | 2.52s |

The eval has already earned its keep, twice. Its first run caught the app confidently answering that an accompanying driver's blood-alcohol limit is "zero" — wrong; the handbook says less than 0.05, and zero is the *G1 driver's* rule. Retrieval had not surfaced the right passage, so the model substituted a similar rule. Fixes: retrieval widened from k=5 to k=8 and an explicit no-rule-transfer grounding rule added to the prompt. The question now answers correctly.

Its second lesson was a data problem, not a model problem: "What does a flashing red traffic light mean?" and "What does a diamond-shaped sign mean?" failed because the signs and signals content lives in images and tables in the handbook, so its OCR chunks were the weakest in the index and ranked below unrelated passages. The fix is a curated supplement (`apps/backend/app/supplement.json`): clean, verified passages for signs, signals and pavement markings, embedded at startup and merged into the live index. Both questions now pass, and the suite sits at 24/24. Chat answers also stream token by token over SSE (`/ask/stream`) so the wait feels shorter than the raw latency suggests.

A second suite, `evals/full_qa.py`, covers the whole product surface: 32 production checks across answer behaviour (including prompt-injection resistance), conversation topic switches, SSE streaming, the full quiz lifecycle (generation, scoring, one-shot submission, 30-question tests, weak-topic drills), vision input validation, French answers, feedback, PWA assets, and concurrency. Latest full run: **32/32 passed**, alongside 5/5 scripted conversation checks (`evals/conversation_test.py`). The production test plan lives in [`TEST_PLAN.md`](TEST_PLAN.md).

Planned: RAGAS scoring (faithfulness, answer relevancy, context precision) as eval v2; a stub already exists at `apps/backend/app/eval_ragas.py`.

## Run it locally

Prerequisites: Python 3.11+, Node.js 20+, an OpenAI API key.

```bash
# Backend
cd apps/backend
pip install -r requirements.txt
echo "OPENAI_API_KEY=your_key_here" > .env
uvicorn app.main:app --host 0.0.0.0 --port 8000
# The FAISS vectorstore is committed in apps/backend/vectorstore — no build step needed.

# Frontend (new terminal)
cd apps/frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
# Open http://localhost:3000
```

## Project structure

```
apps/backend/    FastAPI RAG API (app/main.py), prompt.yaml, Dockerfile, vectorstore/
apps/frontend/   Next.js chat UI (src/app/page.tsx)
evals/           Regression eval: questions.json, run_evals.py, results.json
```

## Roadmap

- RAGAS-based evaluation (v2)
- Rebuild the vectorstore from a cleaner handbook extraction (the current OCR lost most apostrophes, e.g. "driver s licence")
- Streaming for the practice test and photo answers (chat already streams)

## Disclaimer

Ask MTO is an independent educational project. It is **not affiliated with the Ontario Ministry of Transportation or the Government of Ontario**. Always confirm current rules in the [Official MTO Driver's Handbook](https://www.ontario.ca/document/official-mto-drivers-handbook).

## License

MIT
