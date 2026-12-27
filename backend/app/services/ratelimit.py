"""In-memory sliding-window rate limiter (SDS 6.6, D-10). Single process only."""

from __future__ import annotations

import threading
import time
from collections import deque

from app.errors import RateLimited

# bucket -> (max events, window seconds)
LIMITS: dict[str, tuple[int, int]] = {
    "login_ip": (10, 60),
    "login_email": (20, 3600),
    "register_ip": (5, 3600),
    "recover_ip": (10, 3600),
    "prelogin_ip": (30, 60),
    "link_open_ip": (30, 60),
    "quick_upload_ip": (5, 3600),
    "user_lookup": (30, 60),
    "account_verify": (10, 60),
    "totp": (10, 60),
}


class RateLimiter:
    def __init__(self) -> None:
        self._events: dict[tuple[str, str], deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, bucket: str, key: str, now: float | None = None) -> None:
        """Record one event; raise RateLimited if the window is already full."""
        limit, window = LIMITS[bucket]
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._events.setdefault((bucket, key), deque())
            while q and q[0] <= now - window:
                q.popleft()
            if len(q) >= limit:
                raise RateLimited(int(q[0] + window - now) + 1)
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


limiter = RateLimiter()
