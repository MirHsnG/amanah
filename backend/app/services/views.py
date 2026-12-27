"""Serialisers shared by several routers."""

from __future__ import annotations

from typing import Any

from app.models import User


def user_out(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "status": user.status,
        "force_password_change": user.force_password_change,
        "recovery_confirmed": user.recovery_confirmed,
        "created_at": user.created_at.isoformat(),
        "settings": user.settings or {},
    }


def vault_out(user: User) -> dict[str, Any]:
    """What the browser needs to unlock: never anything it could not already derive."""
    return {
        "salt": user.kdf_salt,
        "iterations": user.kdf_iterations,
        "public_enc_key": user.public_enc_key,
        "public_sign_key": user.public_sign_key,
        "priv_enc_by_kek": user.priv_enc_by_kek,
        "priv_sign_by_kek": user.priv_sign_by_kek,
        "vault_key_by_kek": user.vault_key_by_kek,
    }


def vault_recovery_out(user: User) -> dict[str, Any]:
    return {
        "public_enc_key": user.public_enc_key,
        "public_sign_key": user.public_sign_key,
        "priv_enc_by_recovery": user.priv_enc_by_recovery,
        "priv_sign_by_recovery": user.priv_sign_by_recovery,
        "vault_key_by_recovery": user.vault_key_by_recovery,
    }
