from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict


class AllocationSnapshotBase(BaseModel):
    snapshot_date: date
    total_value_jpy: Decimal
    actual_stock_pct: Decimal
    actual_bond_pct: Decimal
    actual_reit_pct: Decimal
    actual_gold_pct: Decimal
    actual_fund_pct: Decimal
    actual_jpy_pct: Decimal
    actual_usd_pct: Decimal
    target_allocation_id: int
    gap_stock_pct: Decimal
    gap_bond_pct: Decimal
    gap_reit_pct: Decimal
    gap_gold_pct: Decimal
    gap_fund_pct: Decimal
    gap_jpy_pct: Decimal
    gap_usd_pct: Decimal
    alert_level: str


class AllocationSnapshotOut(AllocationSnapshotBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class RebalanceOrderBase(BaseModel):
    plan_id: int
    security_id: Optional[int] = None
    order_type: str  # buy / sell
    asset_class: str
    currency: str
    recommended_amount_jpy: Decimal
    priority: str
    reason: str
    status: str
    target_date: Optional[date] = None


class RebalanceOrderOut(RebalanceOrderBase):
    id: int
    transaction_id: Optional[int] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
