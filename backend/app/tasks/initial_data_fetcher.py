import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy.orm import Session

from app.models.common import Security
from app.models.research import FinancialData
from app.tasks.price_fetcher import run_price_fetcher

logger = logging.getLogger(__name__)


def fetch_yfinance_financials(symbol: str) -> list[dict]:
    try:
        import yfinance as yf

        ticker = yf.Ticker(symbol)

        # yfinance annual financials
        financials = ticker.financials
        balance_sheet = ticker.balance_sheet
        cashflow = ticker.cashflow

        if financials.empty or balance_sheet.empty or cashflow.empty:
            return []

        # Try to get dividend history from ticker actions
        dividends_by_year: dict[int, Decimal] = {}
        try:
            divs = ticker.dividends
            if not divs.empty:
                for ts, val in divs.items():
                    year = ts.year
                    dividends_by_year[year] = dividends_by_year.get(
                        year, Decimal("0")
                    ) + Decimal(str(val))
        except Exception as e:
            logger.warning(
                f"Failed to fetch dividends history for {symbol} from yfinance: {e}"
            )

        # Try to get payout ratio from ticker info
        default_payout_ratio = Decimal("0.0")
        try:
            info_payout = ticker.info.get("payoutRatio")
            if info_payout is not None:
                default_payout_ratio = Decimal(str(info_payout))
        except Exception:
            pass

        records = []
        for col in financials.columns:
            # col is timestamp
            f_year = col.year
            # Get values safely
            revenue = (
                financials.loc["Total Revenue"].get(col)
                if "Total Revenue" in financials.index
                else None
            )
            op_profit = (
                financials.loc["Operating Income"].get(col)
                if "Operating Income" in financials.index
                else None
            )
            net_profit = (
                financials.loc["Net Income"].get(col)
                if "Net Income" in financials.index
                else None
            )

            equity = (
                balance_sheet.loc["Stockholders Equity"].get(col)
                if "Stockholders Equity" in balance_sheet.index
                else None
            )
            assets = (
                balance_sheet.loc["Total Assets"].get(col)
                if "Total Assets" in balance_sheet.index
                else None
            )

            op_cf = (
                cashflow.loc["Operating Cash Flow"].get(col)
                if "Operating Cash Flow" in cashflow.index
                else None
            )
            free_cf = (
                cashflow.loc["Free Cash Flow"].get(col)
                if "Free Cash Flow" in cashflow.index
                else None
            )

            roe = None
            if net_profit is not None and equity is not None and equity != 0:
                roe = Decimal(str(net_profit)) / Decimal(str(equity))

            equity_ratio = None
            if equity is not None and assets is not None and assets != 0:
                equity_ratio = Decimal(str(equity)) / Decimal(str(assets))

            div_per_share = dividends_by_year.get(f_year, Decimal("0.0"))

            # Calculate actual EPS and BPS if possible
            eps_val = None
            bps_val = None
            try:
                shares = ticker.info.get("sharesOutstanding") or ticker.info.get("impliedSharesOutstanding")
                if shares:
                    shares_dec = Decimal(str(shares))
                    if net_profit is not None and shares_dec != 0:
                        eps_val = Decimal(str(net_profit)) / shares_dec
                    if equity is not None and shares_dec != 0:
                        bps_val = Decimal(str(equity)) / shares_dec
            except Exception:
                pass

            # If BPS or EPS still None, fallback to info if it matches current year
            try:
                current_year = datetime.now().year
                if f_year == current_year or f_year == current_year - 1:
                    if eps_val is None:
                        info_eps = ticker.info.get("trailingEps")
                        if info_eps is not None:
                            eps_val = Decimal(str(info_eps))
                    if bps_val is None:
                        info_bps = ticker.info.get("bookValue")
                        if info_bps is not None:
                            bps_val = Decimal(str(info_bps))
            except Exception:
                pass

            records.append(
                {
                    "fiscal_year": f_year,
                    "fiscal_period": "annual",
                    "report_date": col.date(),
                    "revenue": Decimal(str(revenue)) if revenue is not None else None,
                    "operating_profit": Decimal(str(op_profit))
                    if op_profit is not None
                    else None,
                    "net_profit": Decimal(str(net_profit))
                    if net_profit is not None
                    else None,
                    "roe": roe,
                    "equity_ratio": equity_ratio,
                    "operating_cf": Decimal(str(op_cf)) if op_cf is not None else None,
                    "free_cf": Decimal(str(free_cf)) if free_cf is not None else None,
                    "dividend_per_share": div_per_share,
                    "payout_ratio": default_payout_ratio,
                    "data_type": "actual",
                    "eps": eps_val,
                    "bps": bps_val,
                    "last_fetched_at": datetime.now(timezone.utc),
                }
            )

        # ----------------------------------------------------
        # Fetch Forecast (Estimate) Data
        # ----------------------------------------------------
        try:
            info = ticker.info
            # We fetch forward estimates from info for current/next year
            # yfinance provides: forwardEps, revenueEstimates (not directly in info, but we can approximate or find forward metrics)
            # Let's extract typical forecast fields from ticker.info
            forward_pe = info.get("forwardPE")
            forward_eps = info.get("forwardEps")
            target_median_price = info.get("targetMedianPrice")
            
            # Forecast EPS is directly available
            forecast_eps = Decimal(str(forward_eps)) if forward_eps is not None else None
            
            # Approximate forecast revenue / net income if estimates are present
            # For simplicity, we can also look at consensus or company outlook if we have it.
            # Let's look for common yfinance estimate info fields:
            # - earningsGrowth (forecasted)
            # - revenueGrowth (forecasted)
            # If we don't have detailed forecast B/S C/F, we estimate key metrics (EPS, DPS, PER)
            # Let's check if yfinance has next year's earnings:
            # We can create a forecast record for the current/next year
            current_year = datetime.now().year
            
            # Check if we already have an actual record for current_year
            forecast_year = current_year
            if any(r["fiscal_year"] == current_year for r in records):
                forecast_year = current_year + 1
            
            # Generate forecast record
            f_rev = None
            # yfinance doesn't easily expose full forecasted statements in standard attributes,
            # but we can try to estimate forecast profit if we have EPS and shares
            shares = info.get("sharesOutstanding") or info.get("impliedSharesOutstanding")
            f_net_profit = None
            if forecast_eps is not None and shares:
                f_net_profit = forecast_eps * Decimal(str(shares))

            # Retrieve forward dividend rate
            f_dps = None
            f_payout = default_payout_ratio
            div_rate = info.get("dividendRate")
            if div_rate is not None:
                f_dps = Decimal(str(div_rate))
                if forecast_eps and forecast_eps != 0:
                    f_payout = f_dps / forecast_eps

            # Try to get ROE forecast (e.g. returnOnAssets/returnOnEquity or estimated)
            f_roe = None
            info_roe = info.get("returnOnEquity")
            if info_roe is not None:
                f_roe = Decimal(str(info_roe))

            # If forecast_eps or f_net_profit exists, save a forecast record
            if forecast_eps is not None or f_net_profit is not None or f_dps is not None:
                records.append(
                    {
                        "fiscal_year": forecast_year,
                        "fiscal_period": "annual",
                        "report_date": date(forecast_year, 12, 31),  # generic end of year
                        "revenue": None,
                        "operating_profit": None,
                        "net_profit": f_net_profit,
                        "roe": f_roe,
                        "equity_ratio": None,
                        "operating_cf": None,
                        "free_cf": None,
                        "dividend_per_share": f_dps,
                        "payout_ratio": f_payout,
                        "data_type": "forecast",
                        "eps": forecast_eps,
                        "bps": None,
                        "last_fetched_at": datetime.now(timezone.utc),
                    }
                )
        except Exception as fe:
            logger.warning(f"Failed to fetch or parse forecast financials for {symbol}: {fe}")

        return records
    except Exception as e:
        logger.warning(f"Failed to fetch financials for {symbol} using yfinance: {e}")
        return []


def run_financial_data_fetch(db: Session, security_id: int) -> dict:
    sec = db.get(Security, security_id)
    if not sec:
        logger.error(f"Security with ID {security_id} not found for financial fetch")
        return {"status": "error", "message": f"Security ID {security_id} not found", "count": 0}

    logger.info(f"Fetching financial data for {sec.symbol}")
    fin_records = fetch_yfinance_financials(sec.symbol)

    if not fin_records:
        logger.warning(
            f"No financial records fetched from yfinance for {sec.symbol}. Skipping financial data creation."
        )
        return {"status": "warning", "message": f"No financial records fetched for {sec.symbol}", "count": 0}

    count = 0
    for rec in fin_records:
        exists = (
            db.query(FinancialData)
            .filter(
                FinancialData.security_id == sec.id,
                FinancialData.fiscal_year == rec["fiscal_year"],
                FinancialData.fiscal_period == rec["fiscal_period"],
                FinancialData.data_type == rec["data_type"],
            )
            .first()
        )

        if exists:
            for k, v in rec.items():
                setattr(exists, k, v)
            exists.last_fetched_at = datetime.now(timezone.utc)
        else:
            fin = FinancialData(security_id=sec.id, **rec, source="yahoo")
            db.add(fin)
        count += 1

    db.commit()
    logger.info(f"Financial data fetch completed for {sec.symbol} ({count} records saved)")
    return {"status": "success", "message": f"Financial data updated for {sec.symbol}", "count": count}


def run_initial_data_fetch(db: Session, security_id: int):
    sec = db.get(Security, security_id)
    if not sec:
        logger.error(f"Security with ID {security_id} not found for initial fetch")
        return

    logger.info(f"Running initial data fetch for {sec.symbol}")

    # 1. Fetch Prices, Dividends, Splits (calls price_fetcher)
    run_price_fetcher(db, security_id=sec.id)

    # 2. Fetch Financial Data
    run_financial_data_fetch(db, security_id=sec.id)

