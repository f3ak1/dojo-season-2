import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, select, func

from app.models.common import Security, Price, ExchangeRate, AppSetting
from app.models.portfolio import Transaction, Dividend, CorporateAction, Account, Tag


def get_settings_dict(db: Session) -> Dict[str, str]:
    settings = db.execute(select(AppSetting)).scalars().all()
    return {s.key: s.value for s in settings}


def _calculate_weighted_average_costs_from_txs(
    txs: List[Transaction],
) -> Dict[str, Decimal]:
    """
    In-memory calculation of weighted average cost price in both local currency and JPY from a list of transactions.
    """
    qty = Decimal("0")
    cost_local = Decimal("0")
    cost_jpy = Decimal("0")

    for tx in txs:
        tx_qty = Decimal(str(tx.quantity))
        tx_price = Decimal(str(tx.price))
        tx_comm = (
            Decimal(str(tx.commission)) if tx.commission is not None else Decimal("0")
        )
        fx = Decimal(str(tx.fx_rate)) if tx.fx_rate is not None else Decimal("1.0")

        if tx.trade_type == "buy":
            new_qty = qty + tx_qty
            if new_qty > 0:
                cost_local = (qty * cost_local + tx_qty * tx_price + tx_comm) / new_qty
                cost_jpy = (
                    qty * cost_jpy + (tx_qty * tx_price + tx_comm) * fx
                ) / new_qty
            qty = new_qty
        elif tx.trade_type == "sell":
            qty = max(Decimal("0"), qty - tx_qty)
            if qty == 0:
                cost_local = Decimal("0")
                cost_jpy = Decimal("0")

    return {"qty": qty, "cost_local": cost_local, "cost_jpy": cost_jpy}


def calculate_weighted_average_costs(
    db: Session, security_id: int, target_date: date
) -> Dict[str, Decimal]:
    """
    Calculates weighted average cost price in both local currency and JPY for a security up to target_date.
    Returns:
        {
            "qty": Decimal,
            "cost_local": Decimal,
            "cost_jpy": Decimal
        }
    """
    txs = (
        db.query(Transaction)
        .filter(
            Transaction.security_id == security_id,
            Transaction.trade_date <= target_date,
        )
        .order_by(Transaction.trade_date.asc(), Transaction.id.asc())
        .all()
    )
    return _calculate_weighted_average_costs_from_txs(txs)


def get_latest_price_on_or_before(
    db: Session, security_id: int, target_date: date
) -> Optional[Decimal]:
    price_rec = (
        db.query(Price)
        .filter(Price.security_id == security_id, Price.price_date <= target_date)
        .order_by(Price.price_date.desc())
        .first()
    )
    return Decimal(str(price_rec.close_price)) if price_rec else None

logger = logging.getLogger(__name__)


def get_latest_exchange_rate_on_or_before(db: Session, target_date: date) -> Decimal:
    rate_rec = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.rate_date <= target_date)
        .order_by(ExchangeRate.rate_date.desc())
        .first()
    )
    if not rate_rec:
        logger.warning(
            f"No exchange rate found on or before {target_date}. Falling back to default USD/JPY rate 150.0."
        )
        return Decimal("150.0")
    return Decimal(str(rate_rec.usd_jpy))


def get_holdings_estimation(
    db: Session,
    target_date: date,
    security_ids: Optional[List[int]] = None,
    tag_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """
    Get active holdings on a target date, with current price, exchange rate, and PnL.
    Optimized to eliminate N+1 query problem by batch-loading data.
    """
    # Find all unique security_id with transactions on or before target_date
    query = select(Transaction.security_id).filter(
        Transaction.trade_date <= target_date
    )
    if security_ids is not None:
        query = query.filter(Transaction.security_id.in_(security_ids))
    if tag_id is not None:
        if tag_id == -1:
            query = query.filter(~Transaction.tags.any())
        else:
            query = query.join(Transaction.tags).filter(Tag.id == tag_id)
    sec_ids = db.execute(query.distinct()).scalars().all()

    if not sec_ids:
        return []

    usd_jpy = get_latest_exchange_rate_on_or_before(db, target_date)
    holdings = []

    # 1. Batch load securities
    securities = db.query(Security).filter(Security.id.in_(sec_ids)).all()
    sec_map = {s.id: s for s in securities}

    # 2. Batch load transactions up to target_date ordered chronologically
    txs_query = db.query(Transaction).filter(
        Transaction.security_id.in_(sec_ids), Transaction.trade_date <= target_date
    )
    if tag_id is not None:
        if tag_id == -1:
            txs_query = txs_query.filter(~Transaction.tags.any())
        else:
            txs_query = txs_query.join(Transaction.tags).filter(Tag.id == tag_id)
    txs = txs_query.order_by(Transaction.trade_date.asc(), Transaction.id.asc()).all()
    txs_map: Dict[int, List[Transaction]] = {}
    for tx in txs:
        txs_map.setdefault(tx.security_id, []).append(tx)

    # 3. Batch load latest prices on or before target_date
    subq = (
        select(Price.security_id, func.max(Price.price_date).label("max_date"))
        .filter(Price.security_id.in_(sec_ids), Price.price_date <= target_date)
        .group_by(Price.security_id)
        .subquery()
    )
    latest_prices = (
        db.query(Price)
        .join(
            subq,
            and_(
                Price.security_id == subq.c.security_id,
                Price.price_date == subq.c.max_date,
            ),
        )
        .all()
    )
    prices_map = {p.security_id: Decimal(str(p.close_price)) for p in latest_prices}

    for sid in sec_ids:
        sec = sec_map.get(sid)
        if not sec:
            continue

        # In-memory calculate weighted average costs
        sec_txs = txs_map.get(sid, [])
        costs = _calculate_weighted_average_costs_from_txs(sec_txs)
        qty = costs["qty"]
        cost_local = costs["cost_local"]
        cost_jpy = costs["cost_jpy"]

        if qty <= 0:
            continue

        local_price = prices_map.get(sid, Decimal("0"))
        fx_rate = usd_jpy if sec.currency == "USD" else Decimal("1.0")

        # Calculation formula using security price unit (e.g. 100 for bond, 10000 for fund, 1 for stock)
        factor = Decimal(str(sec.price_unit)) if sec.price_unit else Decimal("1.0")

        market_price_jpy = local_price * fx_rate
        market_value_jpy = (qty * local_price / factor) * fx_rate
        cost_value_jpy = qty * cost_jpy / factor
        unrealized_pnl_jpy = market_value_jpy - cost_value_jpy

        market_value_local = qty * local_price / factor
        cost_value_local = qty * cost_local / factor
        unrealized_pnl_local = market_value_local - cost_value_local

        if sec.currency == "USD":
            market_value_local = market_value_local.quantize(Decimal("0.01"))
            unrealized_pnl_local = unrealized_pnl_local.quantize(Decimal("0.01"))
        else:
            market_value_local = market_value_local.quantize(Decimal("1."))
            unrealized_pnl_local = unrealized_pnl_local.quantize(Decimal("1."))

        holdings.append(
            {
                "security_id": sec.id,
                "symbol": sec.symbol,
                "name": sec.name,
                "asset_class": sec.asset_class,
                "sub_type": sec.sub_type,
                "exposure": sec.exposure,
                "market": sec.market,
                "currency": sec.currency,
                "quantity": qty,
                "cost_price_local": cost_local,
                "cost_price_jpy": cost_jpy,
                "market_price_local": local_price,
                "market_price_jpy": market_price_jpy,
                "market_value_local": market_value_local,
                "market_value_jpy": market_value_jpy.quantize(Decimal("1.")),
                "cost_value_jpy": cost_value_jpy.quantize(Decimal("1.")),
                "unrealized_pnl_local": unrealized_pnl_local,
                "unrealized_pnl_jpy": unrealized_pnl_jpy.quantize(Decimal("1.")),
                "pnl_rate": (unrealized_pnl_local / cost_value_local * 100)
                if cost_value_local > 0
                else Decimal("0"),
            }
        )

    return holdings


def calculate_dividend_tax(
    db: Session,
    security_id: int,
    account_id: int,
    quantity: Decimal,
    amount_per_share: Decimal,
    fx_rate: Optional[Decimal] = None,
) -> Dict[str, Any]:
    sec = db.get(Security, security_id)
    if not sec:
        raise ValueError(f"Security with id {security_id} not found")

    account = db.get(Account, account_id)
    if not account:
        raise ValueError(f"Account with id {account_id} not found")

    settings_dict = get_settings_dict(db)

    # Set tax rates
    if account.is_nisa:
        jp_tax_rate = Decimal("0.0")
    else:
        jp_tax_rate = Decimal(settings_dict.get("jp_dividend_tax_rate", "0.20315"))

    if sec.currency == "USD":
        us_withholding_rate = Decimal(
            settings_dict.get("us_withholding_tax_rate", "0.10")
        )
    else:
        us_withholding_rate = Decimal("0.0")

    import math
    price_unit = Decimal(str(sec.price_unit)) if sec.price_unit else Decimal("1.0")

    # Local after tax
    if sec.currency == "JPY":
        raw_local = (
            quantity * amount_per_share / price_unit * (Decimal("1.0") - jp_tax_rate)
        )
        amount_after_tax_local = Decimal(str(math.ceil(raw_local)))
        amount_after_tax_jpy = amount_after_tax_local
    else:  # USD
        # Double taxation order
        amount_after_us_tax = (
            quantity * amount_per_share / price_unit * (Decimal("1.0") - us_withholding_rate)
        )
        amount_after_tax_local = amount_after_us_tax * (Decimal("1.0") - jp_tax_rate)
        rate = fx_rate if fx_rate is not None else Decimal("1.0")
        amount_after_tax_jpy = amount_after_tax_local * rate

    return {
        "jp_tax_rate": jp_tax_rate,
        "us_withholding_rate": us_withholding_rate,
        "amount_after_tax_local": amount_after_tax_local,
        "amount_after_tax_jpy": amount_after_tax_jpy,
    }


def apply_corporate_action(db: Session, action_id: int) -> CorporateAction:
    action = db.get(CorporateAction, action_id)
    if not action:
        raise ValueError(f"Corporate Action {action_id} not found")

    if action.status != "pending":
        raise ValueError(f"Corporate Action is already {action.status}")

    ratio = Decimal(str(action.ratio)) if action.ratio else Decimal("1.0")
    sec_id = action.security_id
    action_date = action.action_date

    if action.action_type in ("split", "reverse_split"):
        # Determine multiplier based on split or reverse_split
        if action.action_type == "split":
            # split: price / ratio, qty * ratio
            price_multiplier = Decimal("1.0") / ratio
            qty_multiplier = ratio
        else:
            # reverse_split: price * ratio, qty / ratio
            price_multiplier = ratio
            qty_multiplier = Decimal("1.0") / ratio

        # 1. Update prices close_price
        prices = (
            db.query(Price)
            .filter(Price.security_id == sec_id, Price.price_date < action_date)
            .all()
        )
        for p in prices:
            p.close_price = p.close_price * price_multiplier

        # 2. Update transactions
        txs = (
            db.query(Transaction)
            .filter(
                Transaction.security_id == sec_id, Transaction.trade_date < action_date
            )
            .all()
        )
        for t in txs:
            t.price = t.price * price_multiplier
            t.quantity = t.quantity * qty_multiplier

        # 3. Update dividends
        divs = (
            db.query(Dividend)
            .filter(Dividend.security_id == sec_id, Dividend.ex_date < action_date)
            .all()
        )
        for d in divs:
            d.amount_per_share = d.amount_per_share * price_multiplier
            d.quantity = d.quantity * qty_multiplier
            # Recalculate tax-adjusted amount
            tax_res = calculate_dividend_tax(
                db,
                d.security_id,
                d.account_id,
                d.quantity,
                d.amount_per_share,
                d.fx_rate,
            )
            d.amount_after_tax_local = tax_res["amount_after_tax_local"]
            d.amount_after_tax_jpy = tax_res["amount_after_tax_jpy"]

    elif action.action_type == "transfer":
        if not action.new_security_id:
            raise ValueError(
                "new_security_id is required for transfer corporate action"
            )
        new_sec_id = action.new_security_id
        # Update transactions and dividends security_id
        db.query(Transaction).filter(
            Transaction.security_id == sec_id, Transaction.trade_date < action_date
        ).update({"security_id": new_sec_id})
        db.query(Dividend).filter(
            Dividend.security_id == sec_id, Dividend.ex_date < action_date
        ).update({"security_id": new_sec_id})

    elif action.action_type == "delisting":
        sec = db.get(Security, sec_id)
        if sec:
            sec.is_active = False

    action.status = "applied"
    action.applied_at = datetime.now(timezone.utc)
    db.commit()
    return action


def calculate_portfolio_history_optimized(
    db: Session, days: int, tag_id: Optional[int] = None
) -> List[Dict[str, Any]]:
    """
    Calculates portfolio evaluation timeseries for last N days optimized for performance.
    Eliminates N+1 query problem by batch-loading data and simulating chronologically in memory.
    """
    today = date.today()
    start_date = today - timedelta(days=days - 1)

    # 1. Get active security IDs that have transactions
    active_sec_ids_query = select(Transaction.security_id).distinct()
    if tag_id is not None:
        if tag_id == -1:
            active_sec_ids_query = active_sec_ids_query.filter(~Transaction.tags.any())
        else:
            active_sec_ids_query = active_sec_ids_query.join(Transaction.tags).filter(Tag.id == tag_id)
    active_sec_ids = (
        db.execute(active_sec_ids_query).scalars().all()
    )

    if not active_sec_ids:
        # No transactions at all, return empty history with 0 values
        history = []
        target_date = start_date
        while target_date <= today:
            history.append({"date": target_date.isoformat(), "total_value_jpy": 0.0})
            target_date += timedelta(days=1)
        return history

    # 2. Batch load securities
    securities = db.query(Security).filter(Security.id.in_(active_sec_ids)).all()
    sec_map = {s.id: s for s in securities}

    # 3. Batch load transactions ordered by date
    txs_query = db.query(Transaction).filter(Transaction.security_id.in_(active_sec_ids))
    if tag_id is not None:
        if tag_id == -1:
            txs_query = txs_query.filter(~Transaction.tags.any())
        else:
            txs_query = txs_query.join(Transaction.tags).filter(Tag.id == tag_id)
    txs = (
        txs_query.order_by(Transaction.trade_date.asc(), Transaction.id.asc())
        .all()
    )

    # 4. Batch load all prices for active securities ordered by date
    prices = (
        db.query(Price)
        .filter(Price.security_id.in_(active_sec_ids))
        .order_by(Price.price_date.asc())
        .all()
    )
    prices_by_date: Dict[date, Dict[int, Decimal]] = {}
    for p in prices:
        prices_by_date.setdefault(p.price_date, {})[p.security_id] = Decimal(
            str(p.close_price)
        )

    # 5. Batch load all exchange rates ordered by date
    rates = db.query(ExchangeRate).order_by(ExchangeRate.rate_date.asc()).all()
    rates_by_date = {r.rate_date: Decimal(str(r.usd_jpy)) for r in rates}

    # 6. Calculate initial holdings quantity up to start_date
    holdings_qty: Dict[int, Decimal] = {}  # security_id -> quantity
    for tx in txs:
        if tx.trade_date < start_date:
            sid = tx.security_id
            qty = holdings_qty.get(sid, Decimal("0"))
            tx_qty = Decimal(str(tx.quantity))
            if tx.trade_type == "buy":
                holdings_qty[sid] = qty + tx_qty
            elif tx.trade_type == "sell":
                holdings_qty[sid] = max(Decimal("0"), qty - tx_qty)

    # Group start_date and future transactions by date
    tx_by_date: Dict[date, List[Transaction]] = {}
    for tx in txs:
        if tx.trade_date >= start_date:
            tx_by_date.setdefault(tx.trade_date, []).append(tx)

    # 7. Initialize price and rate caches for the state at start_date
    current_prices = {}  # security_id -> price
    for p_date in sorted(prices_by_date.keys()):
        if p_date < start_date:
            for sid, price in prices_by_date[p_date].items():
                current_prices[sid] = price
        else:
            break

    current_rate = Decimal("100.0")  # default fallback
    for r_date in sorted(rates_by_date.keys()):
        if r_date < start_date:
            current_rate = rates_by_date[r_date]
        else:
            break

    # 8. Run chronological simulation loop
    history = []
    target_date = start_date
    while target_date <= today:
        # Update exchange rate if available on this date
        if target_date in rates_by_date:
            current_rate = rates_by_date[target_date]

        # Update prices if available on this date
        if target_date in prices_by_date:
            for sid, price in prices_by_date[target_date].items():
                current_prices[sid] = price

        # Update holdings quantities based on transactions on this date
        if target_date in tx_by_date:
            for tx in tx_by_date[target_date]:
                sid = tx.security_id
                qty = holdings_qty.get(sid, Decimal("0"))
                tx_qty = Decimal(str(tx.quantity))
                if tx.trade_type == "buy":
                    holdings_qty[sid] = qty + tx_qty
                elif tx.trade_type == "sell":
                    holdings_qty[sid] = max(Decimal("0"), qty - tx_qty)

        # Calculate total JPY portfolio value for this date
        total_val = Decimal("0")
        for sid, qty in holdings_qty.items():
            if qty <= 0:
                continue
            sec = sec_map.get(sid)
            if not sec:
                continue

            local_price = current_prices.get(sid, Decimal("0"))
            fx_rate = current_rate if sec.currency == "USD" else Decimal("1.0")
            factor = Decimal(str(sec.price_unit)) if sec.price_unit else Decimal("1.0")

            market_value_jpy = (qty * local_price / factor) * fx_rate
            total_val += market_value_jpy

        history.append(
            {
                "date": target_date.isoformat(),
                "total_value_jpy": float(total_val.quantize(Decimal("1."))),
            }
        )

        target_date += timedelta(days=1)

    return history


def calculate_realized_pnl(db: Session) -> Decimal:
    """
    Calculates total realized P&L across all transactions in the portfolio.
    Optimized to eliminate N+1 queries by batch-loading all transactions.
    """
    txs = (
        db.query(Transaction)
        .order_by(Transaction.trade_date.asc(), Transaction.id.asc())
        .all()
    )

    txs_map: Dict[int, List[Transaction]] = {}
    for tx in txs:
        txs_map.setdefault(tx.security_id, []).append(tx)

    realized_pnl = Decimal("0")

    for sid, sec_txs in txs_map.items():
        qty = Decimal("0")
        cost_local = Decimal("0")
        cost_jpy = Decimal("0")

        for tx in sec_txs:
            tx_qty = Decimal(str(tx.quantity))
            tx_price = Decimal(str(tx.price))
            tx_comm = (
                Decimal(str(tx.commission))
                if tx.commission is not None
                else Decimal("0")
            )
            fx = Decimal(str(tx.fx_rate)) if tx.fx_rate is not None else Decimal("1.0")

            if tx.trade_type == "buy":
                new_qty = qty + tx_qty
                if new_qty > 0:
                    cost_local = (
                        qty * cost_local + tx_qty * tx_price + tx_comm
                    ) / new_qty
                    cost_jpy = (
                        qty * cost_jpy + (tx_qty * tx_price + tx_comm) * fx
                    ) / new_qty
                qty = new_qty
            elif tx.trade_type == "sell":
                # Realized pnl calculation: (sell price - buy cost) * qty - commission
                pnl_jpy_trade = tx_qty * (tx_price * fx - cost_jpy) - tx_comm * fx
                realized_pnl += pnl_jpy_trade

                qty = max(Decimal("0"), qty - tx_qty)
                if qty == 0:
                    cost_local = Decimal("0")
                    cost_jpy = Decimal("0")

    return realized_pnl


def get_security_overview_details(
    db: Session, security_id: int
) -> Optional[Dict[str, Any]]:
    """
    Fetches all details for a security (latest price, holdings, dividends, themes, decisions, price history, financials, corporate actions, transactions)
    and formats them for overview. Returns None if security not found.
    """
    from app.models.research import FinancialData

    sec = db.get(Security, security_id)
    if not sec:
        return None

    # Latest price
    latest_price = (
        db.query(Price)
        .filter(Price.security_id == security_id)
        .order_by(Price.price_date.desc())
        .first()
    )

    # Holdings
    holdings = get_holdings_estimation(db, date.today(), security_ids=[security_id])
    holding_info = next((h for h in holdings if h["security_id"] == security_id), None)

    # Dividends
    dividends = (
        db.query(Dividend)
        .options(joinedload(Dividend.account))
        .filter(Dividend.security_id == security_id)
        .order_by(Dividend.ex_date.desc())
        .all()
    )

    # Themes
    themes = [ts.theme.name for ts in sec.theme_securities]

    # Decisions
    decisions = [
        {
            "decision_date": d.decision_date.isoformat(),
            "decision_type": d.decision_type,
            "status": d.status,
            "target_price": float(d.target_price)
            if d.target_price is not None
            else None,
            "stop_loss_price": float(d.stop_loss_price)
            if d.stop_loss_price is not None
            else None,
            "rationale": d.rationale,
        }
        for d in sec.investment_decisions
    ]

    # Price history for chart (all data, sorted ascending)
    prices_history = (
        db.query(Price)
        .filter(Price.security_id == security_id)
        .order_by(Price.price_date.asc())
        .all()
    )

    # Financials
    financials = (
        db.query(FinancialData)
        .filter(FinancialData.security_id == security_id)
        .order_by(FinancialData.fiscal_year.asc(), FinancialData.fiscal_period.asc())
        .all()
    )

    # Corporate Actions
    corporate_actions = (
        db.query(CorporateAction)
        .filter(CorporateAction.security_id == security_id)
        .all()
    )

    # Transactions
    transactions = (
        db.query(Transaction)
        .options(joinedload(Transaction.account))
        .filter(Transaction.security_id == security_id)
        .order_by(Transaction.trade_date.desc())
        .all()
    )

    # Generate dynamic forward-filled price history up to today without saving to DB
    prices_list = []
    if prices_history:
        today = date.today()
        # Create map of existing prices
        existing_prices = {p.price_date: float(p.close_price) for p in prices_history}
        start_date = prices_history[0].price_date

        curr_date = start_date
        last_val = existing_prices[start_date]

        while curr_date <= today:
            if curr_date.weekday() < 5:  # Weekdays only
                val = existing_prices.get(curr_date, last_val)
                prices_list.append({"date": curr_date.isoformat(), "close_price": val})
                last_val = val
            curr_date += timedelta(days=1)

    return {
        "security": {
            "id": sec.id,
            "symbol": sec.symbol,
            "name": sec.name,
            "asset_class": sec.asset_class,
            "currency": sec.currency,
            "exposure": sec.exposure,
            "market": sec.market,
            "price_unit": sec.price_unit,
        },
        "latest_price": float(latest_price.close_price) if latest_price else None,
        "holding": holding_info,
        "dividends": [
            {
                "id": d.id,
                "ex_date": d.ex_date.isoformat(),
                "payment_date": d.payment_date.isoformat() if d.payment_date else None,
                "amount_per_share": float(d.amount_per_share),
                "quantity": float(d.quantity),
                "fx_rate": float(d.fx_rate) if d.fx_rate is not None else None,
                "account_type": d.account.name,
                "is_received": d.is_received,
                "amount_after_tax_jpy": float(d.amount_after_tax_jpy),
                "amount_after_tax_local": float(d.amount_after_tax_local),
            }
            for d in dividends
        ],
        "themes": themes,
        "decisions": decisions,
        "prices": prices_list,
        "financials": [
            {
                "fiscal_year": f.fiscal_year,
                "fiscal_period": f.fiscal_period,
                "report_date": f.report_date.isoformat(),
                "revenue": float(f.revenue) if f.revenue is not None else None,
                "operating_profit": float(f.operating_profit)
                if f.operating_profit is not None
                else None,
                "net_profit": float(f.net_profit) if f.net_profit is not None else None,
                "roe": float(f.roe) if f.roe is not None else None,
                "equity_ratio": float(f.equity_ratio)
                if f.equity_ratio is not None
                else None,
                "operating_cf": float(f.operating_cf)
                if f.operating_cf is not None
                else None,
                "free_cf": float(f.free_cf) if f.free_cf is not None else None,
                "dividend_per_share": float(f.dividend_per_share)
                if f.dividend_per_share is not None
                else None,
                "payout_ratio": float(f.payout_ratio)
                if f.payout_ratio is not None
                else None,
                "source": f.source,
                "data_type": f.data_type,
                "last_fetched_at": f.last_fetched_at.isoformat() if f.last_fetched_at else None,
                "eps": float(f.eps) if f.eps is not None else None,
                "bps": float(f.bps) if f.bps is not None else None,
            }
            for f in financials
        ],
        "corporate_actions": [
            {
                "id": c.id,
                "action_date": c.action_date.isoformat(),
                "action_type": c.action_type,
                "ratio": float(c.ratio) if c.ratio is not None else None,
                "status": c.status,
                "notes": c.notes,
            }
            for c in corporate_actions
        ],
        "transactions": [
            {
                "id": t.id,
                "trade_date": t.trade_date.isoformat(),
                "trade_type": t.trade_type,
                "quantity": float(t.quantity),
                "price": float(t.price),
                "commission": float(t.commission) if t.commission is not None else 0.0,
                "fx_rate": float(t.fx_rate) if t.fx_rate is not None else 1.0,
                "account_type": t.account.name,
                "notes": t.notes,
                "tags": [tag.name for tag in t.tags],
            }
            for t in transactions
        ],
    }
