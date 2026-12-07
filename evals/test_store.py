#!/usr/bin/env python3
"""Unit tests for the durable study store (temp dir, no API key needed)."""
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "apps" / "backend"))

tmp = tempfile.mkdtemp()
os.environ["DATA_DIR"] = tmp

from app.store import load_state, save_state

# 1. Missing file loads as empty state
assert load_state() == {"plans": {}, "stats": {}}

# 2. Save then load round-trips plans and stats
plans = {"learner-1": [{"day": 1, "focus": ["A"]}]}
stats = {"learner-1": {"A": {"correct": 1, "total": 2}}}
assert save_state(plans, stats) is True
loaded = load_state()
assert loaded["plans"] == plans and loaded["stats"] == stats, loaded

# 3. The file on disk is valid JSON with both keys
raw = json.loads(Path(tmp, "study_state.json").read_text())
assert set(raw) == {"plans", "stats"}

# 4. A corrupt file fails soft to empty state, never raises
Path(tmp, "study_state.json").write_text("{not json")
assert load_state() == {"plans": {}, "stats": {}}

# 5. A file with the wrong shape fails soft too
Path(tmp, "study_state.json").write_text('{"plans": [1,2]}')
assert load_state() == {"plans": {}, "stats": {}}

print("store tests: 5/5 passed")
