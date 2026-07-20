from decimal import Decimal
from typing import List, Dict, Any


def calculate_portfolio_weights(
    holdings: List[Dict[str, Any]], cash_jpy: Decimal
) -> Dict[str, Any]:
    """
    Given a list of holdings (with 'market_value_jpy', 'exposure' and 'currency')
    and the cash amount in JPY, returns total portfolio metrics and category weights (in %).
    """
    stock_val = Decimal("0")
    bond_val = Decimal("0")
    reit_val = Decimal("0")
    gold_val = Decimal("0")
    fund_val = Decimal("0")

    jpy_sec_val = Decimal("0")
    usd_sec_val = Decimal("0")

    for h in holdings:
        val = Decimal(str(h["market_value_jpy"]))
        exp = h["exposure"]
        curr = h["currency"]

        if exp == "stock":
            stock_val += val
        elif exp == "bond":
            bond_val += val
        elif exp == "reit":
            reit_val += val
        elif exp == "gold":
            gold_val += val
        elif exp == "fund":
            fund_val += val

        if curr == "JPY":
            jpy_sec_val += val
        elif curr == "USD":
            usd_sec_val += val

    total_securities_val = stock_val + bond_val + reit_val + gold_val + fund_val
    total_val = total_securities_val + cash_jpy

    # Currency values including cash
    jpy_total_val = jpy_sec_val + cash_jpy
    usd_total_val = usd_sec_val

    denom = total_val if total_val > 0 else Decimal("1")

    return {
        "total_value_jpy": total_val,
        "jpy_total_val": jpy_total_val,
        "usd_total_val": usd_total_val,
        "stock_val": stock_val,
        "bond_val": bond_val,
        "reit_val": reit_val,
        "gold_val": gold_val,
        "fund_val": fund_val,
        "stock_pct": (stock_val / denom * 100).quantize(Decimal("0.01")),
        "bond_pct": (bond_val / denom * 100).quantize(Decimal("0.01")),
        "reit_pct": (reit_val / denom * 100).quantize(Decimal("0.01")),
        "gold_pct": (gold_val / denom * 100).quantize(Decimal("0.01")),
        "fund_pct": (fund_val / denom * 100).quantize(Decimal("0.01")),
        "jpy_pct": (jpy_total_val / denom * 100).quantize(Decimal("0.01")),
        "usd_pct": (usd_total_val / denom * 100).quantize(Decimal("0.01")),
    }
