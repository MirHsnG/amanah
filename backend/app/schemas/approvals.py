from __future__ import annotations

from pydantic import Field

from app.schemas.common import Strict, Wrapped384


class RequestIn(Strict):
    # Untrusted text, shown escaped to approvers (INV-14).
    reason: str = Field(min_length=1, max_length=500)


class ApproveIn(Strict):
    rewrapped_share: Wrapped384  # the approver's share, re-wrapped for the requester
