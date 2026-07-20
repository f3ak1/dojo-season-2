import logging
from datetime import date, timedelta
from decimal import Decimal
import yfinance as yf
from app.core.database import SessionLocal
from app.models.common import ExchangeRate

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def import_past_5_years_exchange_rates():
    db = SessionLocal()
    try:
        today = date.today()
        start_date = today - timedelta(days=5 * 365)

        logger.info(
            f"Fetching USD/JPY exchange rates from yfinance for symbol 'USDJPY=X' from {start_date} to {today}..."
        )

        # Fetch USD/JPY data
        ticker = yf.Ticker("USDJPY=X")
        start_str = start_date.strftime("%Y-%m-%d")
        end_str = (today + timedelta(days=1)).strftime("%Y-%m-%d")
        hist = ticker.history(start=start_str, end=end_str, keepna=False)

        if hist.empty:
            logger.error("No exchange rate data retrieved from yfinance.")
            return

        logger.info(
            f"Retrieved {len(hist)} rows of exchange rate data. Saving to database..."
        )

        count_added = 0
        count_updated = 0

        for idx, row in hist.iterrows():
            rate_date = idx.date()
            rate_val = Decimal(str(row["Close"]))

            if rate_val.is_nan() or rate_val <= 0:
                continue

            # Check if record already exists
            exists = (
                db.query(ExchangeRate)
                .filter(ExchangeRate.rate_date == rate_date)
                .first()
            )
            if exists:
                exists.usd_jpy = rate_val
                count_updated += 1
            else:
                rate_rec = ExchangeRate(
                    rate_date=rate_date, usd_jpy=rate_val, source="yahoo"
                )
                db.add(rate_rec)
                count_added += 1

        db.commit()
        logger.info(
            f"Finished importing. Added: {count_added}, Updated: {count_updated}"
        )

    except Exception as e:
        logger.error(f"Error importing exchange rates: {str(e)}")
        db.rollback()
    finally:
        db.close()


if __name__ == "__main__":
    import_past_5_years_exchange_rates()
