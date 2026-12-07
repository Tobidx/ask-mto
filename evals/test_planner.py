#!/usr/bin/env python3
"""Unit tests for the study plan agent (pure logic, no API key needed)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "apps" / "backend"))
from app.planner import (build_plan, record_progress, order_topics,
                         weak_topics_from_stats)

TOPICS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]

# 1. Plan has the requested number of days, 2 new topics per day
plan = build_plan(TOPICS, days=5)
assert len(plan) == 5
assert plan[0]["focus"] == ["A", "B"] and plan[1]["focus"] == ["C", "D"]
assert all(e["day"] == i + 1 for i, e in enumerate(plan))

# 2. All topics are introduced across a long enough plan
plan = build_plan(TOPICS, days=7)
introduced = [t for e in plan for t in e["focus"]]
assert sorted(introduced) == TOPICS, introduced

# 3. Spaced review: a topic from day 1 is reviewed on days 2, 4 and 8
plan = build_plan(TOPICS, days=10)
reviews = {e["day"]: e["review"] for e in plan}
assert "A" in reviews[2] and "A" in reviews[4] and "A" in reviews[8], reviews
assert "A" not in reviews[3]

# 4. Quiz count is 5 per quiz topic
assert plan[0]["quiz_count"] == 5 * len(plan[0]["quiz_topics"])

# 5. Weak topics are scheduled first
plan = build_plan(TOPICS, days=3, weak_topics=["H", "E"])
assert plan[0]["focus"] == ["H", "E"], plan[0]

# 6. Days are clamped to 1..30
assert len(build_plan(TOPICS, days=0)) == 1
assert len(build_plan(TOPICS, days=99)) == 30

# 7. A passing score marks the day done and does not extend the plan
plan = build_plan(TOPICS, days=5)
plan = record_progress(plan, 1, 85)
assert plan[0]["done"] is True and plan[0]["score_percent"] == 85
assert len(plan) == 5

# 8. A failing score inserts a remedial day on the same focus topics
plan = build_plan(TOPICS, days=5)
plan = record_progress(plan, 1, 40)
assert len(plan) == 6
assert plan[1].get("remedial") is True and plan[1]["focus"] == ["A", "B"]
assert all(e["day"] == i + 1 for i, e in enumerate(plan))

# 9. Weak topics come from observed accuracy, worst first, min 2 attempts
stats = {"A": {"correct": 2, "total": 2}, "B": {"correct": 0, "total": 3},
         "C": {"correct": 1, "total": 1}, "D": {"correct": 1, "total": 4}}
assert weak_topics_from_stats(stats, TOPICS) == ["B", "D", "A"]

# 10. order_topics keeps unlisted topics in natural order
assert order_topics(TOPICS, ["J", "B"])[:2] == ["J", "B"]
assert order_topics(TOPICS, []) == TOPICS
assert order_topics(TOPICS, ["not a topic"]) == TOPICS

print("planner tests: 10/10 passed")
