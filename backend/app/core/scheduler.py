import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.core.database import SessionLocal
from app.tasks.price_fetcher import run_price_fetcher
from app.tasks.snapshot_generator import run_snapshot_generator

logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler(timezone="Asia/Tokyo")


def price_fetcher_job():
    logger.info("Executing scheduled price fetcher job.")
    db = SessionLocal()
    try:
        run_price_fetcher(db)
    except Exception as e:
        logger.error(f"Error in price fetcher job: {e}")
    finally:
        db.close()


def snapshot_generator_job():
    logger.info("Executing scheduled snapshot generator job.")
    db = SessionLocal()
    try:
        run_snapshot_generator(db)
    except Exception as e:
        logger.error(f"Error in snapshot generator job: {e}")
    finally:
        db.close()


def init_scheduler():
    """
    Initializes and starts the APScheduler.
    """
    # 1. Price fetcher runs daily on weekdays (Mon-Fri) at 18:00
    scheduler.add_job(
        price_fetcher_job,
        trigger=CronTrigger(day_of_week="mon-fri", hour=18, minute=0),
        id="price_fetcher",
        name="Fetch security prices, dividends, and splits daily",
        replace_existing=True,
    )

    # 3. Snapshot generator runs monthly on the 1st day at 00:00
    scheduler.add_job(
        snapshot_generator_job,
        trigger=CronTrigger(day="1", hour=0, minute=0),
        id="snapshot_generator",
        name="Generate monthly allocation snapshot",
        replace_existing=True,
    )

    scheduler.start()
    logger.info("APScheduler initialized and started successfully.")


def shutdown_scheduler():
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler shut down successfully.")
