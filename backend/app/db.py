"""Database engine and session (SDS 3, 8). SQLite in WAL mode with foreign keys on."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from starlette.requests import Request

from app.config import BACKEND_DIR, Settings


class Base(DeclarativeBase):
    pass


def _sqlite_pragmas(dbapi_conn: Any, _record: Any) -> None:
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA journal_mode=WAL")
    cur.execute("PRAGMA busy_timeout=5000")
    # Deleted rows are overwritten, so crypto-shredded keys do not linger in
    # free pages of the database file (FR-PRV-02).
    cur.execute("PRAGMA secure_delete=ON")
    cur.close()
    # Let SQLAlchemy's "begin" hook issue the BEGIN itself (pysqlite would
    # otherwise start transactions lazily and only for writes).
    dbapi_conn.isolation_level = None


def _begin_immediate(conn: Any) -> None:
    # Every transaction takes SQLite's write lock up front (SDS 11). This makes
    # check-then-update sequences (download counters, one-time links, TOTP
    # steps) atomic and orders the write lock before the audit chain lock.
    conn.exec_driver_sql("BEGIN IMMEDIATE")


def make_engine(db_path: Path) -> Engine:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False}
    )
    event.listen(engine, "connect", _sqlite_pragmas)
    event.listen(engine, "begin", _begin_immediate)
    return engine


def migrate(engine: Engine) -> None:
    """Bring the schema to the latest Alembic revision (idempotent)."""
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


_cli_engine: Engine | None = None


def get_engine(settings: Settings | None = None) -> Engine:
    """Engine for CLI commands and Alembic (the web app keeps its own on app.state)."""
    global _cli_engine
    if _cli_engine is None:
        from app.config import get_settings

        _cli_engine = make_engine((settings or get_settings()).db_path)
    return _cli_engine


def cli_session(settings: Settings | None = None) -> Session:
    return sessionmaker(bind=get_engine(settings), expire_on_commit=False)()


def get_db(request: Request) -> Iterator[Session]:
    from app.services.audit import release_if_held

    factory: sessionmaker[Session] = request.app.state.sessionmaker
    db = factory()
    try:
        yield db
    finally:
        db.close()
        release_if_held(db)
