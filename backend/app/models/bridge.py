from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional, TYPE_CHECKING
from sqlalchemy import (
    String,
    Text,
    Numeric,
    Date,
    DateTime,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.common import Security
    from app.models.portfolio import Transaction
    from app.models.research import InvestmentDecision
    from app.models.advisory import TargetAllocation, InvestmentPlan


class DecisionTransaction(Base):
    __tablename__ = "decision_transactions"
    __table_args__ = (
        UniqueConstraint(
            "decision_id", "transaction_id", name="uq_decision_transaction"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    decision_id: Mapped[int] = mapped_column(
        ForeignKey("investment_decisions.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[int] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    linked_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    investment_decision: Mapped["InvestmentDecision"] = relationship(
        back_populates="decision_transactions"
    )
    transaction: Mapped["Transaction"] = relationship(
        back_populates="decision_transactions"
    )


class AllocationSnapshot(Base):
    __tablename__ = "allocation_snapshots"
    __table_args__ = (
        UniqueConstraint(
            "snapshot_date",
            "target_allocation_id",
            name="uq_snapshot_target_allocation",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    snapshot_date: Mapped[date] = mapped_column(Date, nullable=False)
    total_value_jpy: Mapped[Decimal] = mapped_column(Numeric(18, 0), nullable=False)
    actual_stock_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_bond_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_reit_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_gold_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_fund_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_jpy_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    actual_usd_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    target_allocation_id: Mapped[int] = mapped_column(
        ForeignKey("target_allocations.id", ondelete="CASCADE"), nullable=False
    )
    gap_stock_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_bond_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_reit_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_gold_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_fund_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_jpy_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gap_usd_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    alert_level: Mapped[str] = mapped_column(
        String(10), nullable=False
    )  # none / low / medium / high
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    target_allocation: Mapped["TargetAllocation"] = relationship(
        back_populates="allocation_snapshots"
    )


class RebalanceOrder(Base):
    __tablename__ = "rebalance_orders"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    plan_id: Mapped[int] = mapped_column(
        ForeignKey("investment_plans.id", ondelete="CASCADE"), nullable=False
    )
    security_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("securities.id", ondelete="SET NULL"), nullable=True
    )
    order_type: Mapped[str] = mapped_column(String(4), nullable=False)  # buy / sell
    asset_class: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # stock / bond / fund
    currency: Mapped[str] = mapped_column(String(3), nullable=False)  # JPY / USD
    recommended_amount_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    priority: Mapped[str] = mapped_column(
        String(10), nullable=False
    )  # high / medium / low
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # pending / in_progress / completed / cancelled
    transaction_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    target_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    investment_plan: Mapped["InvestmentPlan"] = relationship(
        back_populates="rebalance_orders"
    )
    security: Mapped[Optional["Security"]] = relationship(
        back_populates="rebalance_orders"
    )
    transaction: Mapped[Optional["Transaction"]] = relationship(
        back_populates="rebalance_orders"
    )
