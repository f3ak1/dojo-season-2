import logging
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import select, desc

from app.models.common import Security, Price, ExchangeRate
from app.models.portfolio import Transaction, Dividend, CorporateAction

logger = logging.getLogger(__name__)


def get_latest_rate_on_or_before(db: Session, target_date: date) -> Decimal:
    rate = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.rate_date <= target_date)
        .order_by(desc(ExchangeRate.rate_date))
        .first()
    )
    return rate.usd_jpy if rate else Decimal("150.0")


def calculate_positions_on_date(
    db: Session, security_id: int, target_date: date
) -> Dict[int, Decimal]:
    txs = (
        db.query(Transaction)
        .filter(
            Transaction.security_id == security_id,
            Transaction.trade_date < target_date,  # held prior to the ex-date
        )
        .all()
    )

    positions: Dict[int, Decimal] = {}
    for tx in txs:
        qty = Decimal(str(tx.quantity))
        if tx.trade_type == "buy":
            positions[tx.account_id] = positions.get(tx.account_id, Decimal("0")) + qty
        elif tx.trade_type == "sell":
            positions[tx.account_id] = max(
                Decimal("0"), positions.get(tx.account_id, Decimal("0")) - qty
            )

    return {k: v for k, v in positions.items() if v > 0}


def fetch_yfinance_history(
    symbol: str, start_date: date, end_date: date
) -> Dict[str, Any]:
    """
    Attempts to fetch history using yfinance. If yfinance is unavailable or fails,
    returns empty results so fallback logic can run.
    """
    try:
        import yfinance as yf

        ticker = yf.Ticker(symbol)
        start_str = start_date.strftime("%Y-%m-%d")
        end_str = (end_date + timedelta(days=1)).strftime("%Y-%m-%d")
        hist = ticker.history(start=start_str, end=end_str, keepna=False)

        prices = []
        dividends = []
        splits = []

        if not hist.empty:
            for idx, row in hist.iterrows():
                p_date = idx.date()
                if start_date <= p_date <= end_date:
                    close_val = Decimal(str(row["Close"]))
                    if not close_val.is_nan():
                        prices.append((p_date, close_val))
                    if "Dividends" in row and row["Dividends"] > 0:
                        div_val = Decimal(str(row["Dividends"]))
                        if not div_val.is_nan():
                            dividends.append((p_date, div_val))
                    if "Stock Splits" in row and row["Stock Splits"] > 0:
                        split_val = Decimal(str(row["Stock Splits"]))
                        if not split_val.is_nan():
                            splits.append((p_date, split_val))

        return {"prices": prices, "dividends": dividends, "splits": splits}
    except Exception as e:
        logger.warning(f"yfinance failed for {symbol}: {str(e)}")
        return {"prices": [], "dividends": [], "splits": []}


def run_price_fetcher(
    db: Session, security_id: Optional[int] = None, force: bool = False
):
    """
    Main job/task to fetch prices, dividends, and splits for active securities.
    """
    securities: list[Security] = []
    if security_id:
        sec = db.get(Security, security_id)
        if sec and sec.asset_class == "stock":
            securities.append(sec)
    else:
        securities = list(
            db.execute(
                select(Security).filter(
                    Security.is_active, Security.asset_class == "stock"
                )
            )
            .scalars()
            .all()
        )

    today = date.today()
    end_date = today - timedelta(days=1)

    for sec in securities:
        sec_symbol = sec.symbol
        try:
            # Determine start date
            if force:
                start_date = end_date - timedelta(days=5 * 365)  # 5 years ago
            else:
                latest_price = (
                    db.query(Price)
                    .filter(Price.security_id == sec.id)
                    .order_by(desc(Price.price_date))
                    .first()
                )
                if latest_price:
                    start_date = latest_price.price_date
                else:
                    start_date = end_date - timedelta(days=5 * 365)  # 5 years ago

            if start_date > end_date:
                logger.info(f"Prices for {sec_symbol} are already up to date.")
                continue

            logger.info(f"Fetching data for {sec_symbol} from {start_date} to {end_date}")
            data = fetch_yfinance_history(sec_symbol, start_date, end_date)

            # Save prices
            for p_date, val in data["prices"]:
                # Check unique constraint before save (overwrite if exists)
                price_exists = (
                    db.query(Price)
                    .filter(Price.security_id == sec.id, Price.price_date == p_date)
                    .first()
                )
                if price_exists:
                    price_exists.close_price = val
                else:
                    price_rec = Price(
                        security_id=sec.id,
                        price_date=p_date,
                        close_price=val,
                        source="yahoo",
                    )
                    db.add(price_rec)
            db.commit()

            # Process Dividends
            for div_date, div_amount in data["dividends"]:
                positions = calculate_positions_on_date(db, sec.id, div_date)
                if not positions:
                    continue

                fx_rate = get_latest_rate_on_or_before(db, div_date)
                us_withholding_rate = (
                    Decimal("0.10") if sec.market == "foreign" else Decimal("0.00")
                )

                for acct, qty in positions.items():
                    from app.models.portfolio import Account

                    account = db.get(Account, acct)
                    jp_tax_rate = (
                        Decimal("0.00")
                        if (account and account.is_nisa)
                        else Decimal("0.20315")
                    )

                    # Check duplicate
                    div_exists = (
                        db.query(Dividend)
                        .filter(
                            Dividend.security_id == sec.id,
                            Dividend.ex_date == div_date,
                            Dividend.account_id == acct,
                        )
                        .first()
                    )

                    gross = div_amount * qty
                    us_tax = gross * us_withholding_rate
                    net_after_us = gross - us_tax
                    jp_tax = net_after_us * jp_tax_rate
                    net_after_tax_local = net_after_us - jp_tax
                    net_after_tax_jpy = (
                        net_after_tax_local * fx_rate
                        if sec.currency == "USD"
                        else net_after_tax_local
                    )

                    if not div_exists:
                        div_rec = Dividend(
                            security_id=sec.id,
                            ex_date=div_date,
                            payment_date=div_date
                            + timedelta(days=14),  # standard estimate
                            amount_per_share=div_amount,
                            quantity=qty,
                            fx_rate=fx_rate if sec.currency == "USD" else None,
                            account_id=acct,
                            jp_tax_rate=jp_tax_rate,
                            us_withholding_rate=us_withholding_rate
                            if sec.currency == "USD"
                            else None,
                            is_received=False,
                            amount_after_tax_local=net_after_tax_local,
                            amount_after_tax_jpy=net_after_tax_jpy,
                            source="yahoo",
                        )
                        db.add(div_rec)
            db.commit()

            # Process Splits
            for split_date, split_ratio in data["splits"]:
                if split_ratio == Decimal("1.0"):
                    continue
                ca_exists = (
                    db.query(CorporateAction)
                    .filter(
                        CorporateAction.security_id == sec.id,
                        CorporateAction.action_date == split_date,
                        CorporateAction.action_type == "split",
                    )
                    .first()
                )
                if not ca_exists:
                    action_rec = CorporateAction(
                        security_id=sec.id,
                        action_date=split_date,
                        action_type="split",
                        ratio=split_ratio,
                        status="pending",
                        source="yahoo",
                    )
                    db.add(action_rec)
            db.commit()
        except Exception as e:
            db.rollback()
            logger.error(
                f"Error processing price/dividend/splits for {sec_symbol}: {str(e)}"
            )
