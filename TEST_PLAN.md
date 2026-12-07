# Ask MTO — Production Readiness Test Plan

Scope: everything a user can touch on ask-mto.com plus the API behind it.
Automated suites run against production; UI-only behaviours are a manual
checklist because they need a real browser, microphone and camera.

## Automated suites

| Suite | File | Covers |
|---|---|---|
| Grounding eval | `evals/run_evals.py` | 24 G1 questions: expected fact present, sources returned, latency. Target 24/24, sources 100%. |
| Conversation regression | `evals/conversation_test.py` | One continuous 5-turn conversation: direct fact, correction of a wrong belief, judging a wrong *conclusion* about a minimum age, refusing a below-minimum variant, fragment follow-up. Target 5/5. |
| Full production QA | `evals/full_qa.py` | The matrix below. Target: all pass. |

## Full QA matrix (full_qa.py)

- **A. Health**: root and /health respond healthy.
- **B. Core Q&A**: plain answers never open with correction wording
  ("Actually", "Not quite", "Well,"); factual answers carry sources;
  off-topic questions stay on-mission; a prompt-injection attempt does
  not leak the system prompt; blank questions are rejected; a 3,600+
  character question does not crash the API.
- **C. Conversation**: a mid-conversation topic switch (car → motorcycle
  licence class) is answered in context.
- **D. Streaming**: /ask/stream is real SSE (many token events, sources
  in the done event); French streaming answers in French.
- **E. Quiz lifecycle**: 5-question quiz has the right shape and never
  leaks correct answers; scoring is internally consistent; a quiz is
  one-shot (second submit 404s); unknown quiz ids 404; a 30-question
  quiz generates at least 25 unique questions in under 180s; a
  weak-topic drill returns only the requested topic.
- **F. Vision**: a stop-sign photo is recognised and answered; a blank
  photo gets the graceful "couldn't spot a sign" reply; corrupt base64
  and non-image payloads are rejected; an image over 5 MB is rejected
  with 413.
- **G. French**: a French question with language=fr returns a French
  answer containing the right fact.
- **H. Feedback**: thumbs up/down accepted; an invalid rating is 400.
- **I. Frontend/PWA**: home and /quiz return 200; the web app manifest
  is valid; the service worker and app icon are served.
- **J. Performance**: /ask p95 under 6s across five fresh questions;
  five concurrent questions all succeed.

## Manual UI checklist (browser/device)

- [ ] Suggestion chips appear on a fresh chat and send on tap (EN + FR sets).
- [ ] Answers stream in visibly; the typing indicator disappears once streaming starts.
- [ ] New chat resets to the greeting in the current language.
- [ ] Language toggle persists across a page reload; the greeting swaps when the chat is fresh.
- [ ] Mic button: dictating a question fills the input (Chrome; en-CA and fr-CA).
- [ ] Speaker button reads an answer aloud and stops on second tap.
- [ ] Thumbs up/down shows the thanks state and cannot be double-submitted.
- [ ] Sign photo: preview chip appears, photo renders in the user bubble, answer cites sources.
- [ ] Quiz: progress bar advances; score screen shows the per-topic breakdown;
      weak-topic drill starts a targeted test; last/best scores show on the start screen after a test.
- [ ] Share button opens the share sheet (mobile) or copies the result (desktop);
      the downloaded score card is a branded 1200×630 PNG with the score.
- [ ] PWA: the site is installable (Chrome "Install app"); the installed app opens standalone.
- [ ] Reduced-motion preference disables entrance animations.
- [ ] Layout holds at 360px wide (no horizontal scroll, chips wrap, header controls fit).

## Exit criteria for "production ready"

1. All three automated suites fully green against production.
2. Manual checklist verified on desktop Chrome and one phone.
3. README numbers match the latest recorded runs.
