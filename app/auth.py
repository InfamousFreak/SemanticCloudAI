import os
import hmac
from fastapi import Header, HTTPException

def _load_keys() -> dict:
    """API_KEYS="key1:alice,key2:bob" -> {"key1": "alice", "key2": "bob"}"""
    keys = {}
    for pair in os.getenv("API_KEYS", "").split(","):
        if ":" in pair:
            key, user = pair.split(":", 1)
            if key.strip() and user.strip():
                keys[key.strip()] = user.strip()
    return keys

def _match(candidate: str, secret: str) -> bool:
    return hmac.compare_digest(candidate.encode(), secret.encode())

def get_current_user(x_api_key: str = Header(None)) -> str:
    """Resolve the caller's user_id from the X-API-Key header. Fails closed."""
    keys = _load_keys()
    if not keys:
        raise HTTPException(status_code=503, detail="Server has no API_KEYS configured")
    if x_api_key:
        for key, user in keys.items():
            if _match(x_api_key, key):
                return user
    raise HTTPException(status_code=401, detail="Invalid or missing API key")

def require_admin(x_api_key: str = Header(None)) -> None:
    admin = os.getenv("ADMIN_API_KEY", "")
    if not admin:
        raise HTTPException(status_code=503, detail="ADMIN_API_KEY not configured")
    if not x_api_key or not _match(x_api_key, admin):
        raise HTTPException(status_code=403, detail="Admin key required")
