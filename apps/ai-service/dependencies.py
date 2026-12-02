import hmac
from typing import Optional

from fastapi import Header, HTTPException, status

from config import get_settings


async def verify_internal_key(
    x_internal_key: Optional[str] = Header(default=None, alias="X-Internal-Key"),
) -> None:
    """Enforce X-Internal-Key header whenever AI_INTERNAL_KEY is configured."""
    expected_key = get_settings().ai_internal_key.strip()
    if not expected_key:
        return
    if not x_internal_key or not hmac.compare_digest(x_internal_key, expected_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Internal-Key header",
        )
