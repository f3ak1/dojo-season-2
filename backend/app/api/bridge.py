from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.bridge import AllocationSnapshot, RebalanceOrder
from app.schemas.bridge import AllocationSnapshotOut, RebalanceOrderOut
from app.services.bridge_service import (
    generate_allocation_snapshot,
    generate_rebalance_orders_from_gap,
)

router = APIRouter(prefix="/api")


@router.get("/allocation/snapshot", response_model=Optional[AllocationSnapshotOut])
def get_latest_snapshot(db: Session = Depends(get_db)):
    """
    Get the latest allocation snapshot. If none exists, generates one for today.
    """
    snapshot = (
        db.query(AllocationSnapshot)
        .order_by(AllocationSnapshot.snapshot_date.desc())
        .first()
    )
    if not snapshot:
        try:
            snapshot = generate_allocation_snapshot(db, date.today())
        except Exception as e:
            raise HTTPException(
                status_code=400, detail=f"Failed to generate initial snapshot: {str(e)}"
            )
    return snapshot


@router.post("/allocation/snapshot", response_model=AllocationSnapshotOut)
def trigger_snapshot(
    snapshot_date: Optional[date] = None, db: Session = Depends(get_db)
):
    """
    Manually generate a snapshot for the specified date (default is today).
    """
    target_date = snapshot_date or date.today()
    try:
        snapshot = generate_allocation_snapshot(db, target_date)
        return snapshot
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/allocation/gap")
def get_allocation_gap(db: Session = Depends(get_db)):
    """
    Get recommendations vs actual comparison gaps.
    """
    snapshot = (
        db.query(AllocationSnapshot)
        .order_by(AllocationSnapshot.snapshot_date.desc())
        .first()
    )
    if not snapshot:
        snapshot = generate_allocation_snapshot(db, date.today())

    return {
        "snapshot_date": snapshot.snapshot_date,
        "total_value_jpy": snapshot.total_value_jpy,
        "alert_level": snapshot.alert_level,
        "gaps": {
            "stock": {
                "actual": snapshot.actual_stock_pct,
                "target": snapshot.actual_stock_pct - snapshot.gap_stock_pct,
                "gap": snapshot.gap_stock_pct,
            },
            "bond": {
                "actual": snapshot.actual_bond_pct,
                "target": snapshot.actual_bond_pct - snapshot.gap_bond_pct,
                "gap": snapshot.gap_bond_pct,
            },
            "reit": {
                "actual": snapshot.actual_reit_pct,
                "target": snapshot.actual_reit_pct - snapshot.gap_reit_pct,
                "gap": snapshot.gap_reit_pct,
            },
            "gold": {
                "actual": snapshot.actual_gold_pct,
                "target": snapshot.actual_gold_pct - snapshot.gap_gold_pct,
                "gap": snapshot.gap_gold_pct,
            },
            "fund": {
                "actual": snapshot.actual_fund_pct,
                "target": snapshot.actual_fund_pct - snapshot.gap_fund_pct,
                "gap": snapshot.gap_fund_pct,
            },
            "jpy": {
                "actual": snapshot.actual_jpy_pct,
                "target": snapshot.actual_jpy_pct - snapshot.gap_jpy_pct,
                "gap": snapshot.gap_jpy_pct,
            },
            "usd": {
                "actual": snapshot.actual_usd_pct,
                "target": snapshot.actual_usd_pct - snapshot.gap_usd_pct,
                "gap": snapshot.gap_usd_pct,
            },
        },
    }


@router.get("/rebalance/orders", response_model=List[RebalanceOrderOut])
def list_rebalance_orders(
    status: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    """
    List rebalance orders, optionally filtered by status.
    """
    query = db.query(RebalanceOrder)
    if status:
        query = query.filter(RebalanceOrder.status == status)
    return (
        query.order_by(RebalanceOrder.created_at.desc()).offset(skip).limit(limit).all()
    )


@router.post("/rebalance/orders/generate", response_model=List[RebalanceOrderOut])
def generate_rebalance_orders(
    snapshot_date: Optional[date] = None, db: Session = Depends(get_db)
):
    """
    Generate rebalance orders from gap analysis on a target date.
    """
    target_date = snapshot_date or date.today()
    try:
        orders = generate_rebalance_orders_from_gap(db, target_date)
        return orders
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/rebalance/orders/{id}/execute", response_model=RebalanceOrderOut)
def execute_rebalance_order(
    id: int, transaction_id: int, db: Session = Depends(get_db)
):
    """
    Mark rebalance order as completed and link to a transaction ID.
    """
    order = db.get(RebalanceOrder, id)
    if not order:
        raise HTTPException(status_code=404, detail="RebalanceOrder not found")

    order.status = "completed"
    order.transaction_id = transaction_id
    db.commit()
    db.refresh(order)
    return order
