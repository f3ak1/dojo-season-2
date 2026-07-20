from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.common import Security
from app.models.portfolio import CorporateAction
from app.schemas.portfolio import (
    CorporateActionCreate,
    CorporateActionOut,
    CorporateActionPageOut,
)
from app.services.portfolio_service import apply_corporate_action
from app.utils.csv_export import generate_csv_response

router = APIRouter()


@router.get("/corporate-actions", response_model=CorporateActionPageOut)
def list_corporate_actions(
    status: Optional[str] = None,
    q: Optional[str] = None,
    format: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    query = db.query(CorporateAction)
    if status is not None:
        query = query.filter(CorporateAction.status == status)
    if q:
        query = query.join(CorporateAction.security).filter(
            (Security.symbol.ilike(f"%{q}%")) | (Security.name.ilike(f"%{q}%"))
        )

    query = query.options(joinedload(CorporateAction.security)).order_by(
        CorporateAction.action_date.desc()
    )

    if format == "csv":
        actions = query.all()
        data = [
            {
                "id": c.id,
                "symbol": c.security.symbol,
                "name": c.security.name,
                "action_date": c.action_date,
                "action_type": c.action_type,
                "ratio": c.ratio,
                "status": c.status,
                "applied_at": c.applied_at.strftime("%Y-%m-%d %H:%M:%S")
                if c.applied_at
                else "",
                "notes": c.notes,
            }
            for c in actions
        ]
        return generate_csv_response(data, "corporate_actions")

    total = query.count()
    actions = query.offset(skip).limit(limit).all()
    return {"total": total, "items": actions}


@router.post("/corporate-actions", response_model=CorporateActionOut, status_code=201)
def create_corporate_action(
    ca_in: CorporateActionCreate, db: Session = Depends(get_db)
):
    existing = (
        db.query(CorporateAction)
        .filter(
            CorporateAction.security_id == ca_in.security_id,
            CorporateAction.action_date == ca_in.action_date,
            CorporateAction.action_type == ca_in.action_type,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Corporate action for this security on this date already exists",
        )

    ca = CorporateAction(**ca_in.model_dump())
    db.add(ca)
    db.commit()
    db.refresh(ca)
    return ca


@router.patch("/corporate-actions/{id}/apply", response_model=CorporateActionOut)
def apply_ca_route(id: int, db: Session = Depends(get_db)):
    try:
        action = apply_corporate_action(db, id)
        return action
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/corporate-actions/{id}/cancel", response_model=CorporateActionOut)
def cancel_ca_route(id: int, db: Session = Depends(get_db)):
    action = db.get(CorporateAction, id)
    if not action:
        raise HTTPException(status_code=404, detail="Corporate Action not found")
    if action.status != "pending":
        raise HTTPException(
            status_code=400, detail=f"Corporate Action is already {action.status}"
        )

    action.status = "cancelled"
    db.commit()
    db.refresh(action)
    return action
