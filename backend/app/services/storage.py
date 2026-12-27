"""Ciphertext blob storage on disk (SDS 8: data/blobs/aa/bb/<random>.bin).

Blob names are random, never derived from file ids or names, so the folder
layout leaks nothing. The server only ever writes bytes it cannot read.
"""

from __future__ import annotations

import hashlib
import secrets
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from app.config import Settings
from app.errors import TooLarge

CHUNK = 1024 * 1024
GCM_TAG = 16


@dataclass
class StoredBlob:
    rel_path: str
    size: int
    sha256: bytes


def _abs(settings: Settings, rel_path: str) -> Path:
    path = (settings.blob_dir / rel_path).resolve()
    if not path.is_relative_to(settings.blob_dir.resolve()):
        raise ValueError("blob path escapes storage")
    return path


def write_stream(settings: Settings, src: BinaryIO, max_bytes: int) -> StoredBlob:
    """Copy an upload to a new random blob, hashing as it goes; enforce the size cap."""
    name = secrets.token_hex(16)
    rel = f"{name[:2]}/{name[2:4]}/{name}.bin"
    dest = _abs(settings, rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256()
    size = 0
    try:
        with dest.open("xb") as out:
            while chunk := src.read(CHUNK):
                size += len(chunk)
                if size > max_bytes:
                    raise TooLarge()
                h.update(chunk)
                out.write(chunk)
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    return StoredBlob(rel, size, h.digest())


def write_bytes(settings: Settings, data: bytes) -> StoredBlob:
    import io

    return write_stream(settings, io.BytesIO(data), len(data))


def path_of(settings: Settings, rel_path: str) -> Path:
    return _abs(settings, rel_path)


def read_bytes(settings: Settings, rel_path: str) -> bytes:
    return _abs(settings, rel_path).read_bytes()


def iter_blob(settings: Settings, rel_path: str) -> Iterator[bytes]:
    with _abs(settings, rel_path).open("rb") as f:
        while chunk := f.read(CHUNK):
            yield chunk


def delete(settings: Settings, rel_path: str) -> None:
    _abs(settings, rel_path).unlink(missing_ok=True)


def max_ciphertext(mb: int) -> int:
    return mb * 1024 * 1024 + GCM_TAG
