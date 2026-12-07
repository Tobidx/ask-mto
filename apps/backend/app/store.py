"""Durable store for the study plan agent's state.

Plans and learner stats start in memory (fast, and the API's working
copy), and every change is also written to a JSON file so they survive
restarts and redeploys. The file lives in DATA_DIR:

- On Railway, a volume is mounted at /data and DATA_DIR=/data, which
  makes the state durable across deploys.
- Anywhere else it defaults to apps/backend/data (local development).

Writes are atomic (write to a temp file, then rename) and guarded by a
lock. The store fails soft: if the file cannot be read or written, the
in-memory state stays authoritative and the API keeps working.
"""

import json
import os
import threading

_lock = threading.Lock()
_FILENAME = "study_state.json"


def _path():
    data_dir = os.getenv("DATA_DIR") or os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
    return os.path.join(data_dir, _FILENAME)


def load_state():
    """Return {"plans": {...}, "stats": {...}} from disk, or empty."""
    try:
        with open(_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
        plans = data.get("plans") if isinstance(data, dict) else None
        stats = data.get("stats") if isinstance(data, dict) else None
        return {"plans": plans if isinstance(plans, dict) else {},
                "stats": stats if isinstance(stats, dict) else {}}
    except FileNotFoundError:
        return {"plans": {}, "stats": {}}
    except Exception as e:
        print(f"⚠️ Study store unreadable, starting empty: {e}")
        return {"plans": {}, "stats": {}}


def save_state(plans, stats):
    """Persist plans and stats atomically. Returns True on success."""
    path = _path()
    tmp = path + ".tmp"
    with _lock:
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump({"plans": plans, "stats": stats}, fh)
            os.replace(tmp, path)
            return True
        except Exception as e:
            print(f"⚠️ Study store write failed (continuing in memory): {e}")
            return False
