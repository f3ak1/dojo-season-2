from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional, List, TYPE_CHECKING
from sqlalchemy import (
    String,
    Text,
    Numeric,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.portfolio import Transaction, Dividend, CorporateAction
    from app.models.research import ThemeSecurity, FinancialData, InvestmentDecision
    from app.models.bridge import RebalanceOrder


class Security(Base):
    __tablename__ = "securities"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    asset_class: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # stock / bond / fund
    sub_type: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True
    )  # individual / etf / reit / -
    exposure: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # stock / bond / reit / gold / fund
    market: Mapped[str] = mapped_column(String(10), nullable=False)  # JP / foreign
    currency: Mapped[str] = mapped_column(String(3), nullable=False)  # JPY / USD
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    price_unit: Mapped[int] = mapped_column(
        nullable=False, default=1, server_default="1"
    )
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
    prices: Mapped[List["Price"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    transactions: Mapped[List["Transaction"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    dividends: Mapped[List["Dividend"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    corporate_actions: Mapped[List["CorporateAction"]] = relationship(
        back_populates="security",
        foreign_keys="[CorporateAction.security_id]",
        cascade="all, delete-orphan",
    )
    corporate_actions_destination: Mapped[List["CorporateAction"]] = relationship(
        back_populates="new_security", foreign_keys="[CorporateAction.new_security_id]"
    )
    theme_securities: Mapped[List["ThemeSecurity"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    financial_data: Mapped[List["FinancialData"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    investment_decisions: Mapped[List["InvestmentDecision"]] = relationship(
        back_populates="security", cascade="all, delete-orphan"
    )
    rebalance_orders: Mapped[List["RebalanceOrder"]] = relationship(
        back_populates="security"
    )


class Price(Base):
    __tablename__ = "prices"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    price_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    close_price: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    source: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # yahoo / csv / manual
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(back_populates="prices")

    __table_args__ = (
        UniqueConstraint(
            "security_id", "price_date", name="uq_prices_security_price_date"
        ),
    )


class ExchangeRate(Base):
    __tablename__ = "exchange_rates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    rate_date: Mapped[date] = mapped_column(Date, nullable=False, unique=True)
    usd_jpy: Mapped[Decimal] = mapped_column(Numeric(10, 4), nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)  # yahoo / manual
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )


class MarketIndex(Base):
    __tablename__ = "market_indices"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    index_date: Mapped[date] = mapped_column(Date, nullable=False)
    index_code: Mapped[str] = mapped_column(String(20), nullable=False)  # ^N225, etc.
    index_name: Mapped[str] = mapped_column(String(100), nullable=False)
    close_value: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    __table_args__ = (
        UniqueConstraint(
            "index_date", "index_code", name="uq_market_indices_date_code"
        ),
    )


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(String(200), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
