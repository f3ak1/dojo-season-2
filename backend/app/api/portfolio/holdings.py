from datetime import date
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.portfolio_service import (
    get_holdings_estimation,
    calculate_portfolio_history_optimized,
    calculate_realized_pnl,
)
from app.utils.csv_export import generate_csv_response

router = APIRouter()


@router.get("/portfolio/holdings")
def list_holdings(
    date_str: Optional[date] = Query(None, alias="date"),
    tag_id: Optional[int] = Query(None),
    format: Optional[str] = None,
    db: Session = Depends(get_db),
):
    target_date = date_str or date.today()
    holdings = get_holdings_estimation(db, target_date, tag_id=tag_id)

    if format == "csv":
        sorted_holdings = sorted(
            holdings,
            key=lambda x: (
                x.get("asset_class") or "",
                x.get("currency") or "",
                x.get("symbol") or "",
            ),
        )
        csv_data = [
            {
                "symbol": h["symbol"],
                "name": h["name"],
                "asset_class": h["asset_class"],
                "exposure": h["exposure"],
                "currency": h["currency"],
                "quantity": h["quantity"],
                "cost_price_local": h["cost_price_local"],
                "cost_price_jpy": h["cost_price_jpy"],
                "market_price_local": h["market_price_local"],
                "market_price_jpy": h["market_price_jpy"],
                "market_value_jpy": h["market_value_jpy"],
                "cost_value_jpy": h["cost_value_jpy"],
                "unrealized_pnl_jpy": h["unrealized_pnl_jpy"],
                "pnl_rate": h["pnl_rate"],
            }
            for h in sorted_holdings
        ]
        return generate_csv_response(csv_data, "holdings")

    return holdings


@router.get("/portfolio/summary")
def get_portfolio_summary(
    date_str: Optional[date] = Query(None, alias="date"),
    tag_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    target_date = date_str or date.today()
    holdings = get_holdings_estimation(db, target_date, tag_id=tag_id)

    asset_classes = {
        "stock": Decimal("0"),
        "bond": Decimal("0"),
        "reit": Decimal("0"),
        "gold": Decimal("0"),
        "fund": Decimal("0"),
    }
    currencies = {"JPY": Decimal("0"), "USD": Decimal("0")}
    markets = {"JP": Decimal("0"), "foreign": Decimal("0")}
    total_val = Decimal("0")

    for h in holdings:
        val = Decimal(str(h["market_value_jpy"]))
        exp = h["exposure"]
        curr = h["currency"]
        market = h.get("market", "JP")

        if exp in asset_classes:
            asset_classes[exp] += val
        if curr in currencies:
            currencies[curr] += val
        if market in markets:
            markets[market] += val
        else:
            markets[market] = val
        total_val += val

    return {
        "total_value_jpy": total_val,
        "asset_classes": asset_classes,
        "currencies": currencies,
        "markets": markets,
    }


@router.get("/portfolio/pnl")
def get_portfolio_pnl(db: Session = Depends(get_db)):
    holdings = get_holdings_estimation(db, date.today())
    unrealized_pnl = sum(Decimal(str(h["unrealized_pnl_jpy"])) for h in holdings)
    realized_pnl = calculate_realized_pnl(db)

    return {
        "unrealized_pnl_jpy": unrealized_pnl,
        "realized_pnl_jpy": realized_pnl,
        "total_pnl_jpy": unrealized_pnl + realized_pnl,
    }


@router.get("/portfolio/history")
def get_portfolio_history(
    days: int = 30, tag_id: Optional[int] = Query(None), db: Session = Depends(get_db)
):
    return calculate_portfolio_history_optimized(db, days, tag_id=tag_id)
