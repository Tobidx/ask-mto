#!/usr/bin/env python3
"""Ask MTO evaluation harness (v1).

Runs a fixed set of G1 questions with known handbook facts against the
live /ask API and scores each answer on:
  - keyword grounding: does the answer contain the expected fact(s)?
  - sources returned: did retrieval produce handbook sources?
  - latency: end-to-end response time

This is a lightweight smoke/regression eval. A RAGAS-based evaluation
(faithfulness, answer relevancy, context precision) is the planned v2.

Usage:
    python3 evals/run_evals.py [base_url]

Writes evals/results.json and prints a summary table.
"""

import json
import statistics
import sys
import time
import urllib.request
from pathlib import Path

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "https://mindful-spontaneity-production-f5117311.up.railway.app"
HERE = Path(__file__).parent


def _post_ask(payload: bytes):
    """POST /ask once. Uses requests when available: raw urllib from the
    eval machine gets ~30% of its connections closed by the egress path
    (curl and requests to the same endpoint are clean), and a transport
    drop is not an answer failure."""
    try:
        import requests
        resp = requests.post(
            f"{BASE_URL}/ask", data=payload,
            headers={"Content-Type": "application/json"}, timeout=120)
        resp.raise_for_status()
        return resp.json()
    except ImportError:
        req = urllib.request.Request(
            f"{BASE_URL}/ask",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            return json.loads(resp.read())


def ask(question: str) -> tuple[str, list, float, object]:
    payload = json.dumps({"question": question}).encode()
    last_err = None
    for attempt in range(2):
        start = time.time()
        try:
            data = _post_ask(payload)
            return (data.get("answer", ""), data.get("sources", []),
                    time.time() - start, data.get("verified"))
        except Exception as e:
            last_err = e
            if attempt == 0:
                time.sleep(2)
    raise last_err


def main() -> None:
    questions = json.loads((HERE / "questions.json").read_text())
    results = []
    for i, item in enumerate(questions, 1):
        try:
            answer, sources, latency, verified = ask(item["question"])
            low = answer.lower()
            hits = [k for k in item["expected"] if k.lower() in low]
            passed = len(hits) > 0
            results.append({
                "question": item["question"],
                "expected_any_of": item["expected"],
                "matched": hits,
                "passed": passed,
                "sources": len(sources),
                "verified": verified,
                "latency_s": round(latency, 2),
                "answer_chars": len(answer),
            })
            print(f"[{i:2}/{len(questions)}] {'PASS' if passed else 'FAIL'} "
                  f"{latency:5.2f}s src={len(sources)} ver={verified}  {item['question'][:60]}")
        except Exception as e:  # noqa: BLE001 - record and continue
            results.append({"question": item["question"], "error": str(e), "passed": False})
            print(f"[{i:2}/{len(questions)}] ERROR {e}  {item['question'][:60]}")

    scored = [r for r in results if "latency_s" in r]
    lat = [r["latency_s"] for r in scored]
    summary = {
        "base_url": BASE_URL,
        "total": len(results),
        "passed": sum(1 for r in results if r.get("passed")),
        "pass_rate": round(sum(1 for r in results if r.get("passed")) / len(results), 3) if results else 0,
        "with_sources_rate": round(sum(1 for r in scored if r["sources"] > 0) / len(scored), 3) if scored else 0,
        "verified_rate": round(sum(1 for r in scored if r.get("verified") is True) / len(scored), 3) if scored else 0,
        "latency_avg_s": round(statistics.mean(lat), 2) if lat else None,
        "latency_p95_s": round(sorted(lat)[max(0, int(len(lat) * 0.95) - 1)], 2) if lat else None,
        "latency_max_s": round(max(lat), 2) if lat else None,
    }
    (HERE / "results.json").write_text(json.dumps({"summary": summary, "results": results}, indent=2))
    print("\n=== SUMMARY ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
