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
    from app.models.common import Security
    from app.models.bridge import RebalanceOrder, DecisionTransaction


# Association Tables
class TransactionTag(Base):
    __tablename__ = "transaction_tags"

    transaction_id: Mapped[int] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[int] = mapped_column(
        ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class DividendTag(Base):
    __tablename__ = "dividend_tags"

    dividend_id: Mapped[int] = mapped_column(
        ForeignKey("dividends.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[int] = mapped_column(
        ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    color: Mapped[Optional[str]] = mapped_column(
        String(7), nullable=True
    )  # e.g., #3B82F6
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    transactions: Mapped[List["Transaction"]] = relationship(
        secondary="transaction_tags", back_populates="tags"
    )
    dividends: Mapped[List["Dividend"]] = relationship(
        secondary="dividend_tags", back_populates="tags"
    )


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    is_nisa: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    brokerage: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    account_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    transactions: Mapped[List["Transaction"]] = relationship(back_populates="account")
    dividends: Mapped[List["Dividend"]] = relationship(back_populates="account")


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    trade_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    trade_type: Mapped[str] = mapped_column(String(4), nullable=False)  # buy / sell
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    commission: Mapped[Decimal] = mapped_column(
        Numeric(18, 6), nullable=False, default=Decimal("0")
    )
    fx_rate: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 6), nullable=True)
    account_id: Mapped[int] = mapped_column(
        ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(back_populates="transactions")
    account: Mapped["Account"] = relationship(back_populates="transactions")
    tags: Mapped[List["Tag"]] = relationship(
        secondary="transaction_tags", back_populates="transactions"
    )
    rebalance_orders: Mapped[List["RebalanceOrder"]] = relationship(
        back_populates="transaction"
    )
    decision_transactions: Mapped[List["DecisionTransaction"]] = relationship(
        back_populates="transaction", cascade="all, delete-orphan"
    )


class Dividend(Base):
    __tablename__ = "dividends"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ex_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    payment_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    amount_per_share: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    fx_rate: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 6), nullable=True)
    account_id: Mapped[int] = mapped_column(
        ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    jp_tax_rate: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4), nullable=True)
    us_withholding_rate: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(5, 4), nullable=True
    )
    is_received: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    amount_after_tax_jpy: Mapped[Decimal] = mapped_column(
        Numeric(18, 6), nullable=False
    )
    amount_after_tax_local: Mapped[Decimal] = mapped_column(
        Numeric(18, 6), nullable=False
    )
    source: Mapped[str] = mapped_column(
        String(20), nullable=False, default="yahoo"
    )  # yahoo / manual
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(back_populates="dividends")
    account: Mapped["Account"] = relationship(back_populates="dividends")
    tags: Mapped[List["Tag"]] = relationship(
        secondary="dividend_tags", back_populates="dividends"
    )

    __table_args__ = (
        UniqueConstraint(
            "security_id", "ex_date", "account_id", name="uq_dividends_sec_ex_acc"
        ),
    )


class CorporateAction(Base):
    __tablename__ = "corporate_actions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    security_id: Mapped[int] = mapped_column(
        ForeignKey("securities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    action_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    action_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # split / reverse_split / transfer / delisting
    ratio: Mapped[Optional[Decimal]] = mapped_column(Numeric(18, 6), nullable=True)
    new_security_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("securities.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending"
    )  # pending / applied / cancelled
    applied_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    source: Mapped[str] = mapped_column(
        String(20), nullable=False, default="yahoo"
    )  # yahoo / manual
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    security: Mapped["Security"] = relationship(
        back_populates="corporate_actions", foreign_keys=[security_id]
    )
    new_security: Mapped[Optional["Security"]] = relationship(
        back_populates="corporate_actions_destination", foreign_keys=[new_security_id]
    )
