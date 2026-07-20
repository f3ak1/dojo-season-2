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
    from app.models.common import Security
    from app.models.bridge import DecisionTransaction


class MacroIndicator(Base):
    __tablename__ = "macro_indicators"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )  # e.g., US_10Y_YIELD
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)  # % / index / JPY
    source: Mapped[str] = mapped_column(String(100), nullable=False)
    fetch_frequency: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # daily / weekly / monthly / quarterly
    threshold_upper: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 4), nullable=True
    )
    threshold_lower: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 4), nullable=True
    )
    threshold_change_rate: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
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
    macro_snapshots: Mapped[List["MacroSnapshot"]] = relationship(
        back_populates="macro_indicator", cascade="all, delete-orphan"
    )


class MacroSnapshot(Base):
    __tablename__ = "macro_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    indicator_id: Mapped[int] = mapped_column(
        ForeignKey("macro_indicators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    snapshot_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    value: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    change_from_previous: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 4), nullable=True
    )
    is_alert: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    macro_indicator: Mapped["MacroIndicator"] = relationship(
        back_populates="macro_snapshots"
    )

    __table_args__ = (
        UniqueConstraint(
            "indicator_id", "snapshot_date", name="uq_macro_snapshots_indicator_date"
        ),
    )


class Theme(Base):
    __tablename__ = "themes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    sources: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # watching / tracking / closed
    detected_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    closed_at: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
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
    theme_securities: Mapped[List["ThemeSecurity"]] = relationship(
        back_populates="theme", cascade="all, delete-orphan"
    )
    investment_decisions: Mapped[List["InvestmentDecision"]] = relationship(
        back_populates="theme"
    )


class ThemeSecurity(Base):
    __tablename__ = "theme_securities"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    theme_id: Mapped[int] = mapped_column(
        ForeignKey("themes.id", ondelete="CASCADE"), nullable=False
    )
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False
    )
    value_chain_layer: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # upstream / manufacturing / downstream / infrastructure
    is_bottleneck: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    incorporation_status: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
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
    theme: Mapped["Theme"] = relationship(back_populates="theme_securities")
    security: Mapped["Security"] = relationship(back_populates="theme_securities")

    __table_args__ = (
        UniqueConstraint(
            "theme_id", "security_id", name="uq_theme_securities_theme_security"
        ),
    )


class FinancialData(Base):
    __tablename__ = "financial_data"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False
    )
    fiscal_year: Mapped[int] = mapped_column(nullable=False)
    fiscal_period: Mapped[str] = mapped_column(
        String(10), nullable=False
    )  # annual / q1 / q2 / q3
    report_date: Mapped[date] = mapped_column(Date, nullable=False)
    revenue: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 0), nullable=True)
    operating_profit: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 0), nullable=True
    )
    net_profit: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 0), nullable=True)
    roe: Mapped[Optional[Decimal]] = mapped_column(Numeric(7, 4), nullable=True)
    equity_ratio: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(7, 4), nullable=True
    )
    operating_cf: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 0), nullable=True
    )
    free_cf: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 0), nullable=True)
    dividend_per_share: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(10, 4), nullable=True
    )
    payout_ratio: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(7, 4), nullable=True
    )
    source: Mapped[str] = mapped_column(
        String(20), nullable=False, default="yahoo"
    )  # yahoo / edinet
    edinet_doc_id: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    data_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="actual"
    )  # actual / forecast
    last_fetched_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    eps: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 4), nullable=True)
    bps: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 4), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(back_populates="financial_data")

    __table_args__ = (
        UniqueConstraint(
            "security_id",
            "fiscal_year",
            "fiscal_period",
            "data_type",
            name="uq_financial_data_sec_yr_per_type",
        ),
    )


class ScreeningTemplate(Base):
    __tablename__ = "screening_templates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    conditions_json: Mapped[Any] = mapped_column(JSON, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class InvestmentDecision(Base):
    __tablename__ = "investment_decisions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False
    )
    decision_date: Mapped[date] = mapped_column(Date, nullable=False)
    decision_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # buy / sell / watch / pass
    macro_regime: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    theme_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("themes.id", ondelete="SET NULL"), nullable=True
    )
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    target_price: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 4), nullable=True
    )
    stop_loss_price: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(18, 4), nullable=True
    )
    snapshot_json: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # pending / executed / cancelled / watching
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(back_populates="investment_decisions")
    theme: Mapped[Optional["Theme"]] = relationship(
        back_populates="investment_decisions"
    )
    decision_transactions: Mapped[List["DecisionTransaction"]] = relationship(
        back_populates="investment_decision", cascade="all, delete-orphan"
    )
