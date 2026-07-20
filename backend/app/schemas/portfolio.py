from datetime import date, datetime
from decimal import Decimal
from typing import Optional, List, Literal
from pydantic import BaseModel, ConfigDict, Field


# Tag Schemas
class TagBase(BaseModel):
    name: str
    color: Optional[str] = None


class TagCreate(TagBase):
    pass


class TagOut(TagBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Security Schemas
class SecurityBase(BaseModel):
    symbol: str
    name: str
    asset_class: Literal["stock", "bond", "reit", "gold", "fund"]
    sub_type: Optional[str] = None
    exposure: Optional[str] = None
    market: Literal["JP", "foreign"]
    currency: Literal["JPY", "USD"]
    is_active: bool = True
    price_unit: int = 1
    notes: Optional[str] = None


class SecurityCreate(SecurityBase):
    pass


class SecurityUpdate(BaseModel):
    symbol: Optional[str] = None
    name: Optional[str] = None
    asset_class: Optional[Literal["stock", "bond", "reit", "gold", "fund"]] = None
    sub_type: Optional[str] = None
    exposure: Optional[str] = None
    market: Optional[Literal["JP", "foreign"]] = None
    currency: Optional[Literal["JPY", "USD"]] = None
    is_active: Optional[bool] = None
    price_unit: Optional[int] = None
    notes: Optional[str] = None


class SecurityOut(SecurityBase):
    id: int
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Account Schemas
class AccountBase(BaseModel):
    name: str = Field(..., max_length=50)
    is_nisa: bool = False
    brokerage: Optional[str] = Field(default=None, max_length=100)
    account_number: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = None


class AccountCreate(AccountBase):
    pass


class AccountUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=50)
    is_nisa: Optional[bool] = None
    brokerage: Optional[str] = Field(default=None, max_length=100)
    account_number: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = None


class AccountOut(AccountBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Transaction Schemas
class TransactionBase(BaseModel):
    security_id: int
    trade_date: date
    trade_type: Literal["buy", "sell"]
    quantity: Decimal = Field(..., gt=0)
    price: Decimal = Field(..., gt=0)
    commission: Decimal = Field(default=Decimal("0"), ge=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: int
    notes: Optional[str] = None


class TransactionCreate(TransactionBase):
    tag_ids: Optional[List[int]] = None
    decision_id: Optional[int] = None
    rebalance_order_id: Optional[int] = None


class TransactionUpdate(BaseModel):
    security_id: Optional[int] = None
    trade_date: Optional[date] = None
    trade_type: Optional[Literal["buy", "sell"]] = None
    quantity: Optional[Decimal] = Field(default=None, gt=0)
    price: Optional[Decimal] = Field(default=None, gt=0)
    commission: Optional[Decimal] = Field(default=None, ge=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: Optional[int] = None
    notes: Optional[str] = None
    tag_ids: Optional[List[int]] = None


class TransactionOut(TransactionBase):
    id: int
    created_at: datetime
    tags: List[TagOut] = []
    account: AccountOut
    model_config = ConfigDict(from_attributes=True)


# Dividend Schemas
class DividendBase(BaseModel):
    security_id: int
    ex_date: date
    payment_date: Optional[date] = None
    amount_per_share: Decimal = Field(..., gt=0)
    quantity: Decimal = Field(..., gt=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: int
    is_received: bool = False
    source: str = "yahoo"
    notes: Optional[str] = None


class DividendCreate(DividendBase):
    jp_tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=1)
    us_withholding_rate: Optional[Decimal] = Field(default=None, ge=0, le=1)
    amount_after_tax_local: Optional[Decimal] = None
    amount_after_tax_jpy: Optional[Decimal] = None
    tag_ids: Optional[List[int]] = None


class DividendUpdate(BaseModel):
    security_id: Optional[int] = None
    ex_date: Optional[date] = None
    payment_date: Optional[date] = None
    amount_per_share: Optional[Decimal] = Field(default=None, gt=0)
    quantity: Optional[Decimal] = Field(default=None, gt=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: Optional[int] = None
    jp_tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=1)
    us_withholding_rate: Optional[Decimal] = Field(default=None, ge=0, le=1)
    amount_after_tax_local: Optional[Decimal] = None
    amount_after_tax_jpy: Optional[Decimal] = None
    is_received: Optional[bool] = None
    notes: Optional[str] = None
    tag_ids: Optional[List[int]] = None


class DividendOut(DividendBase):
    id: int
    jp_tax_rate: Decimal
    us_withholding_rate: Optional[Decimal] = None
    amount_after_tax_local: Decimal
    amount_after_tax_jpy: Decimal
    created_at: datetime
    tags: List[TagOut] = []
    account: AccountOut
    model_config = ConfigDict(from_attributes=True)


# Corporate Action Schemas
class CorporateActionBase(BaseModel):
    security_id: int
    action_date: date
    action_type: Literal["split", "reverse_split", "transfer", "delisting"]
    ratio: Optional[Decimal] = Field(default=None, gt=0)
    new_security_id: Optional[int] = None
    status: Literal["pending", "applied", "cancelled"] = "pending"
    source: str = "yahoo"
    notes: Optional[str] = None


class CorporateActionCreate(CorporateActionBase):
    pass


class CorporateActionUpdate(BaseModel):
    security_id: Optional[int] = None
    action_date: Optional[date] = None
    action_type: Optional[
        Literal["split", "reverse_split", "transfer", "delisting"]
    ] = None
    ratio: Optional[Decimal] = Field(default=None, gt=0)
    new_security_id: Optional[int] = None
    status: Optional[Literal["pending", "applied", "cancelled"]] = None
    notes: Optional[str] = None


class CorporateActionOut(CorporateActionBase):
    id: int
    applied_at: Optional[datetime] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Price Schemas
class PriceBase(BaseModel):
    security_id: int
    price_date: date
    close_price: Decimal = Field(..., gt=0)
    source: str


class PriceCreate(PriceBase):
    pass


class PriceOut(PriceBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Exchange Rate Schemas
class ExchangeRateBase(BaseModel):
    rate_date: date
    usd_jpy: Decimal
    source: str


class ExchangeRateOut(ExchangeRateBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# App Setting Schemas
class AppSettingBase(BaseModel):
    key: str
    value: str


class AppSettingOut(AppSettingBase):
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


# Import Confirmation Schemas
class TransactionImportConfirmRow(BaseModel):
    security_id: int
    trade_date: date
    trade_type: Literal["buy", "sell"]
    quantity: Decimal = Field(..., gt=0)
    price: Decimal = Field(..., gt=0)
    commission: Decimal = Field(default=Decimal("0"), ge=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: int
    tags: Optional[str] = None
    notes: Optional[str] = None


class PriceImportConfirmRow(BaseModel):
    security_id: int
    date: date
    close_price: Decimal = Field(..., gt=0)


class DividendImportConfirmRow(BaseModel):
    security_id: int
    quantity: Decimal = Field(..., gt=0)
    amount_per_share: Decimal = Field(..., gt=0)
    fx_rate: Optional[Decimal] = Field(default=None, gt=0)
    account_id: int
    ex_date: date
    payment_date: Optional[date] = None
    is_received: bool = False
    tags: Optional[str] = None
    notes: Optional[str] = None
    amount_after_tax_local: Optional[Decimal] = None
    amount_after_tax_jpy: Optional[Decimal] = None
    jp_tax_rate: Optional[Decimal] = None
    us_withholding_rate: Optional[Decimal] = None


# Pagination Wrappers
class SecurityPageOut(BaseModel):
    total: int
    items: List[SecurityOut]


class TransactionPageOut(BaseModel):
    total: int
    items: List[TransactionOut]


class DividendPageOut(BaseModel):
    total: int
    items: List[DividendOut]


class CorporateActionPageOut(BaseModel):
    total: int
    items: List[CorporateActionOut]
