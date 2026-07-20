from typing import Optional
from fastapi import Depends, HTTPException
from fastapi.security import APIKeyHeader, APIKeyQuery

from app.core.config import settings

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)
api_key_query = APIKeyQuery(name="api_key", auto_error=False)


def verify_api_key(
    x_api_key: Optional[str] = Depends(api_key_header),
    api_key: Optional[str] = Depends(api_key_query),
):
    if not settings.APP_API_KEY:
        return

    expected = settings.APP_API_KEY.get_secret_value().strip()
    if not expected:
        return

    if x_api_key == expected or api_key == expected:
        return

    raise HTTPException(status_code=403, detail="Invalid API Key or API Key missing.")
