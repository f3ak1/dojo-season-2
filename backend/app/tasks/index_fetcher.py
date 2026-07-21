import logging
from datetime import date, timedelta
from decimal import Decimal
import yfinance as yf
from app.core.database import SessionLocal
from app.models.common import MarketIndex

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Major indices to fetch
TARGET_INDICES = [
    {"code": "^N225", "name": "日経平均株価"},
    {"code": "^GSPC", "name": "S&P 500"},
    {"code": "^IXIC", "name": "NASDAQ Composite"},
    {"code": "^DJI", "name": "ダウ平均"},
]


def run_index_fetcher(db=None, days: int = 5 * 365) -> dict:
    close_db = False
    if db is None:
        db = SessionLocal()
        close_db = True

    try:
        today = date.today()
        start_date = today - timedelta(days=days)
        start_str = start_date.strftime("%Y-%m-%d")
        end_str = (today + timedelta(days=1)).strftime("%Y-%m-%d")

        total_added = 0
        total_updated = 0

        for index_info in TARGET_INDICES:
            code = index_info["code"]
            name = index_info["name"]

            logger.info(f"Fetching market index '{name}' ({code}) from yfinance...")
            ticker = yf.Ticker(code)
            hist = ticker.history(start=start_str, end=end_str, keepna=False)

            if hist.empty:
                logger.warning(f"No index data retrieved for {code}.")
                continue

            count_added = 0
            count_updated = 0

            for idx, row in hist.iterrows():
                index_date = idx.date()
                close_val = Decimal(str(row["Close"]))

                if close_val.is_nan() or close_val <= 0:
                    continue

                exists = (
                    db.query(MarketIndex)
                    .filter(
                        MarketIndex.index_code == code,
                        MarketIndex.index_date == index_date,
                    )
                    .first()
                )

                if exists:
                    exists.close_value = close_val
                    exists.index_name = name
                    count_updated += 1
                else:
                    rec = MarketIndex(
                        index_date=index_date,
                        index_code=code,
                        index_name=name,
                        close_value=close_val,
                    )
                    db.add(rec)
                    count_added += 1

            total_added += count_added
            total_updated += count_updated
            logger.info(f"Index {code}: added {count_added}, updated {count_updated}")

        db.commit()
        return {
            "status": "success",
            "message": "Market indices updated successfully",
            "added": total_added,
            "updated": total_updated,
        }
    except Exception as e:
        logger.error(f"Error fetching market indices: {str(e)}")
        db.rollback()
        raise e
    finally:
        if close_db:
            db.close()


if __name__ == "__main__":
    run_index_fetcher()
