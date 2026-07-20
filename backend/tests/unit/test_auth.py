import pytest
from unittest.mock import patch
from fastapi import HTTPException
from pydantic import SecretStr

from app.core.auth import verify_api_key


def test_verify_api_key_valid():
    with patch("app.core.auth.settings.APP_API_KEY", SecretStr("test-secret")):
        # Should not raise any exception when key matches
        verify_api_key(x_api_key="test-secret")


def test_verify_api_key_invalid():
    with patch("app.core.auth.settings.APP_API_KEY", SecretStr("test-secret")):
        with pytest.raises(HTTPException) as exc_info:
            verify_api_key(x_api_key="wrong-key")
        assert exc_info.value.status_code == 403
        assert "Invalid API Key" in exc_info.value.detail


def test_verify_api_key_missing_header():
    with patch("app.core.auth.settings.APP_API_KEY", SecretStr("test-secret")):
        with pytest.raises(HTTPException) as exc_info:
            verify_api_key(x_api_key=None)
        assert exc_info.value.status_code == 403


def test_verify_api_key_not_configured():
    with patch("app.core.auth.settings.APP_API_KEY", None):
        with pytest.raises(HTTPException) as exc_info:
            verify_api_key(x_api_key="any-key")
        assert exc_info.value.status_code == 403
        assert "not configured" in exc_info.value.detail


def test_verify_api_key_empty_secret():
    with patch("app.core.auth.settings.APP_API_KEY", SecretStr("  ")):
        with pytest.raises(HTTPException) as exc_info:
            verify_api_key(x_api_key="any-key")
        assert exc_info.value.status_code == 403
        assert "not configured" in exc_info.value.detail
