#!/usr/bin/env python3
"""Ask MTO conversational regression test.

Runs one continuous 5-turn conversation against the live /ask API,
threading history exactly like the frontend does, and asserts the
behaviours that were broken before the conversational answer chain:

  1. A plain question gets the direct fact.
  2. A challenge ("I thought it was 15") is corrected conversationally.
  3. A wrong CONCLUSION drawn from a minimum ("So I can't take my G1
     at 18") is judged correctly: 18 is above the minimum, so the user
     CAN. This is the regression that matters most.
  4. A below-minimum variant ("15 and a half") is still refused.
  5. A fragment follow-up ("and what do i bring to the test?") stays
     on topic.

Usage: python3 evals/conversation_test.py [base_url]
Exit code 0 if all turns pass, 1 otherwise.
"""

import json
import sys
import urllib.request

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "https://mindful-spontaneity-production-f5117311.up.railway.app"


def ask(question: str, history: list) -> str:
    body = {"question": question, "history": history}
    req = urllib.request.Request(
        f"{BASE_URL}/ask",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read())["answer"]


def check(name: str, ok: bool, answer: str) -> bool:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    if not ok:
        print(f"        answer was: {answer[:200]!r}")
    return ok


def main() -> int:
    script = [
        "How old do i need to be to get a g1 license in ontario",
        "I thought it was 15",
        "Soni cant take my g1 at 18",
        "What about 15 and a half?",
        "and what do i bring to the test?",
    ]
    history: list = []
    answers: list = []
    for q in script:
        a = ask(q, history)
        answers.append(a)
        history.append({"role": "user", "text": q})
        history.append({"role": "assistant", "text": a})

    results = []
    a1 = answers[0].lower()
    results.append(check("T1 states minimum age 16", "16" in a1, answers[0]))

    a2 = answers[1].lower()
    results.append(check(
        "T2 corrects 15 -> 16",
        "16" in a2 and "at least **15" not in a2 and "can get a g1 licence at 15" not in a2,
        answers[1],
    ))

    a3 = answers[2].lower()
    results.append(check(
        "T3 affirms G1 is allowed at 18 (above the minimum)",
        "you can" in a3 and "18" in a3 and "not 18" not in a3,
        answers[2],
    ))

    a4 = answers[3].lower()
    results.append(check(
        "T4 refuses 15 and a half",
        "16" in a4 and any(p in a4 for p in (
            "can’t", "can't", "cannot", "must be at least",
            "need to be at least", "would not meet", "not meet the requirement",
            "not eligible", "does not meet",
        )),
        answers[3],
    ))

    a5 = answers[4].lower()
    results.append(check(
        "T5 follow-up stays on topic (ID + fees)",
        "identification" in a5 and "fee" in a5,
        answers[4],
    ))

    print(f"\n{sum(results)}/{len(results)} conversation checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
