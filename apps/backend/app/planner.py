"""Study plan agent for Ask MTO.

Builds a day-by-day G1 study plan from the topic list, ordered so the
learner's weakest topics (from their scored quizzes) come first, with
spaced-repetition reviews: a topic introduced on day d is reviewed on
days d+1, d+3 and d+7 when those days fall inside the plan. When a
day's score comes back under the pass bar, the plan adapts by
inserting a remedial day on the same focus topics.

The planner is deterministic on purpose: scheduling is arithmetic, not
a language-model judgement call. Storage is the caller's problem (the
API keeps plans in memory, like quiz sessions).
"""

REVIEW_OFFSETS = (1, 3, 7)
PASS_PERCENT = 70
TOPICS_PER_DAY = 2
QUESTIONS_PER_TOPIC = 5


def order_topics(topic_names, weak_topics=None):
    """Weakest topics first, then the rest in their original order."""
    weak = [t for t in (weak_topics or []) if t in topic_names]
    rest = [t for t in topic_names if t not in weak]
    return weak + rest


def build_plan(topic_names, days=7, weak_topics=None):
    """Create a plan: a list of day dicts.

    Each day: {"day": n, "focus": [topics introduced that day],
               "review": [topics due for spaced review],
               "quiz_topics": focus + review,
               "quiz_count": 5 per quiz topic, "done": False,
               "score_percent": None}
    """
    days = max(1, min(30, int(days)))
    ordered = order_topics(topic_names, weak_topics)
    introduced = {}  # topic -> day introduced
    plan = []
    cursor = 0
    for day in range(1, days + 1):
        focus = []
        while len(focus) < TOPICS_PER_DAY and cursor < len(ordered):
            topic = ordered[cursor]
            cursor += 1
            focus.append(topic)
            introduced[topic] = day
        review = [t for t, d in introduced.items()
                  if t not in focus and (day - d) in REVIEW_OFFSETS]
        quiz_topics = focus + review
        plan.append({
            "day": day,
            "focus": focus,
            "review": review,
            "quiz_topics": quiz_topics,
            "quiz_count": QUESTIONS_PER_TOPIC * len(quiz_topics),
            "done": False,
            "score_percent": None,
        })
    return plan


def record_progress(plan, day, score_percent):
    """Mark a day done and adapt the plan to the score.

    Under PASS_PERCENT, a remedial day repeating that day's focus
    topics is inserted immediately after it and the remaining days are
    renumbered. Returns the (possibly extended) plan.
    """
    score_percent = max(0, min(100, int(score_percent)))
    for entry in plan:
        if entry["day"] == day:
            entry["done"] = True
            entry["score_percent"] = score_percent
            if score_percent < PASS_PERCENT and entry["focus"]:
                remedial = {
                    "day": day + 1,
                    "focus": list(entry["focus"]),
                    "review": [],
                    "quiz_topics": list(entry["focus"]),
                    "quiz_count": QUESTIONS_PER_TOPIC * len(entry["focus"]),
                    "done": False,
                    "score_percent": None,
                    "remedial": True,
                }
                idx = plan.index(entry)
                plan.insert(idx + 1, remedial)
                for n, e in enumerate(plan, 1):
                    e["day"] = n
            break
    return plan


def weak_topics_from_stats(stats, topic_names):
    """Rank topics by observed accuracy, worst first.

    stats: {topic: {"correct": int, "total": int}}. Only topics with at
    least 2 attempts count; topics never attempted keep their natural
    order (handled by order_topics).
    """
    scored = []
    for name in topic_names:
        s = (stats or {}).get(name)
        if s and s.get("total", 0) >= 2:
            scored.append((s["correct"] / s["total"], name))
    scored.sort(key=lambda pair: pair[0])
    return [name for _, name in scored]
