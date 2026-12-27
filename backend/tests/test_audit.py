"""T-AUD: chain appends, verify detects edit, deletion (gap) and reorder; no secrets."""

from __future__ import annotations

import pytest
from sqlalchemy import delete, select

from app.models import AuditEntry
from app.services import audit
from app.services.audit import SYSTEM, Actor


@pytest.fixture
def db(app):  # type: ignore[no-untyped-def]
    with app.state.sessionmaker() as s:
        yield s


def _fill(db, settings, n: int = 5) -> None:  # type: ignore[no-untyped-def]
    for i in range(n):
        audit.append(db, settings, SYSTEM, "lab_action", details={"i": i})
    db.commit()


@pytest.mark.covers("INV-09", "FR-AUD-03")
def test_chain_appends_and_verifies(db, settings) -> None:  # type: ignore[no-untyped-def]
    _fill(db, settings)
    rows = db.scalars(select(AuditEntry).order_by(AuditEntry.seq)).all()
    assert [r.seq for r in rows] == [1, 2, 3, 4, 5]
    assert rows[0].prev_hash == audit.GENESIS
    assert all(rows[i].prev_hash == rows[i - 1].hash for i in range(1, 5))
    r = audit.verify(db, settings)
    assert r.ok and r.checked == 5 and r.head_hash == rows[-1].hash


@pytest.mark.covers("INV-09", "FR-AUD-04", "AC-04")
def test_verify_detects_edit(db, settings) -> None:  # type: ignore[no-untyped-def]
    _fill(db, settings)
    e = db.get(AuditEntry, 3)
    e.details = {"i": 99}
    db.commit()
    r = audit.verify(db, settings)
    assert not r.ok and r.first_bad_seq == 3 and "altered" in (r.reason or "")


@pytest.mark.covers("INV-09")
def test_verify_detects_deletion(db, settings) -> None:  # type: ignore[no-untyped-def]
    _fill(db, settings)
    db.execute(delete(AuditEntry).where(AuditEntry.seq == 2))
    db.commit()
    r = audit.verify(db, settings)
    assert not r.ok and r.first_bad_seq == 2 and "missing" in (r.reason or "")


@pytest.mark.covers("INV-09")
def test_verify_detects_reorder_and_tail_rewrite(db, settings) -> None:  # type: ignore[no-untyped-def]
    _fill(db, settings)
    a, b = db.get(AuditEntry, 2), db.get(AuditEntry, 3)
    a.details, b.details = b.details, a.details
    a.hash, b.hash = b.hash, a.hash
    db.commit()
    assert not audit.verify(db, settings).ok


@pytest.mark.covers("INV-09", "D-11")
def test_attacker_without_key_cannot_rebuild(db, settings) -> None:  # type: ignore[no-untyped-def]
    """Recomputing hashes with a guessed key still fails verification."""
    _fill(db, settings)
    e = db.get(AuditEntry, 4)
    e.details = {"i": "forged"}
    canon = audit.canonical(seq=e.seq, ts=e.ts, actor_id=e.actor_id, actor_label=e.actor_label,
                            ip=e.ip, event=e.event, target_type=e.target_type,
                            target_id=e.target_id, details=e.details)  # fmt: skip
    e.hash = audit.compute_hash(b"guessed-key" * 4, e.prev_hash, canon)
    db.commit()
    assert audit.verify(db, settings).first_bad_seq == 4


@pytest.mark.covers("FR-AUD-06")
@pytest.mark.parametrize(
    "key", ["password", "auth_key", "token", "code", "name", "wrapped_key", "email"]
)
def test_details_never_hold_secrets(db, settings, key) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(ValueError):
        audit.append(db, settings, SYSTEM, "lab_action", details={key: "x"})
    with pytest.raises(ValueError):
        audit.append(db, settings, SYSTEM, "lab_action", details={"nested": {key: "x"}})


@pytest.mark.covers("FR-AUD-06")
def test_long_strings_truncated_and_unknown_event_refused(db, settings) -> None:  # type: ignore[no-untyped-def]
    e = audit.append(db, settings, Actor("u", "user"), "lab_action", details={"reason": "x" * 500})
    assert len(e.details["reason"]) == 100
    with pytest.raises(ValueError):
        audit.append(db, settings, SYSTEM, "made_up_event")


@pytest.mark.covers("FR-AUD-01", "FR-AUD-06")
def test_full_flow_audit_has_no_secrets(app, new_client, clock) -> None:  # type: ignore[no-untyped-def]
    from tests.helpers import auth_key_b64, make_user, register, upload

    s = register(new_client(), make_user("alice"), clock)
    upload(s, b"x", "secret-name.pdf")
    with app.state.sessionmaker() as db:
        dump = " ".join(str((e.details, e.target_id)) for e in db.scalars(select(AuditEntry)))
    assert "secret-name" not in dump and auth_key_b64(s.user) not in dump
    assert s.totp_secret not in dump and "alice@amanah.test" not in dump
