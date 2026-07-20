from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional, Any, List, TYPE_CHECKING
from sqlalchemy import (
    String,
    Text,
    Numeric,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    JSON,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.bridge import AllocationSnapshot, RebalanceOrder


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    age: Mapped[int] = mapped_column(nullable=False)
    family_composition: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # single / couple / family
    num_children: Mapped[int] = mapped_column(nullable=False, default=0)
    annual_income_jpy: Mapped[Decimal] = mapped_column(Numeric(18, 0), nullable=False)
    income_stability: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # stable / variable / self_employed
    dual_income: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    savings_jpy: Mapped[Decimal] = mapped_column(Numeric(18, 0), nullable=False)
    investment_assets_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    liabilities_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False, default=Decimal("0")
    )
    monthly_expenses_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    monthly_investment_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    lump_sum_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False, default=Decimal("0")
    )
    target_retirement_age: Mapped[Optional[int]] = mapped_column(nullable=True)
    objective_axis: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # asset_growth / income / preservation / hybrid
    style_axis: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # passive / active / thematic / diversified
    drawdown_tolerance: Mapped[str] = mapped_column(
        String(1), nullable=False
    )  # A / B / C / D
    volatility_tolerance: Mapped[str] = mapped_column(
        String(1), nullable=False
    )  # A / B / C / D
    risk_type: Mapped[str] = mapped_column(
        String(30), nullable=False
    )  # long_term_investor etc.
    qualitative_answers_json: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    target_allocations: Mapped[List["TargetAllocation"]] = relationship(
        back_populates="user_profile", cascade="all, delete-orphan"
    )
    review_logs: Mapped[List["ReviewLog"]] = relationship(back_populates="new_profile")


class TargetAllocation(Base):
    __tablename__ = "target_allocations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_profile_id: Mapped[int] = mapped_column(
        ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False
    )
    stock_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    reit_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    bond_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    gold_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    fund_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    jpy_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    usd_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    user_profile: Mapped["UserProfile"] = relationship(
        back_populates="target_allocations"
    )
    investment_plans: Mapped[List["InvestmentPlan"]] = relationship(
        back_populates="target_allocation", cascade="all, delete-orphan"
    )
    allocation_snapshots: Mapped[List["AllocationSnapshot"]] = relationship(
        back_populates="target_allocation"
    )


class InvestmentPlan(Base):
    __tablename__ = "investment_plans"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    target_allocation_id: Mapped[int] = mapped_column(
        ForeignKey("target_allocations.id", ondelete="CASCADE"), nullable=False
    )
    plan_year: Mapped[int] = mapped_column(nullable=False)  # 1 / 2 / 3
    new_investment_jpy: Mapped[Decimal] = mapped_column(Numeric(18, 0), nullable=False)
    sell_amount_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False, default=Decimal("0")
    )
    tax_cost_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False, default=Decimal("0")
    )
    commission_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False, default=Decimal("0")
    )
    net_asset_increase_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    target_achievement_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    estimated_drawdown_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 0), nullable=False
    )
    estimated_volatility_pct: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    target_allocation: Mapped["TargetAllocation"] = relationship(
        back_populates="investment_plans"
    )
    rebalance_orders: Mapped[List["RebalanceOrder"]] = relationship(
        back_populates="investment_plan", cascade="all, delete-orphan"
    )

    __table_args__ = (
        UniqueConstraint(
            "target_allocation_id", "plan_year", name="uq_investment_plans_alloc_year"
        ),
    )


class ReviewLog(Base):
    __tablename__ = "review_logs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    review_date: Mapped[date] = mapped_column(Date, nullable=False)
    review_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # annual / quarterly / event
    event_trigger: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    profile_updated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    allocation_updated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    plan_updated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    new_profile_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("user_profiles.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    new_profile: Mapped[Optional["UserProfile"]] = relationship(
        back_populates="review_logs"
    )
