from fastapi import APIRouter, Depends

from app.core.auth import verify_api_key

router = APIRouter(prefix="/api/auth", tags=["Auth"], dependencies=[Depends(verify_api_key)])


@router.get("/verify")
def verify():
    return {"status": "ok"}
