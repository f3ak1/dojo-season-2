import logging
from datetime import date
from sqlalchemy.orm import Session
from app.services.bridge_service import (
    generate_allocation_snapshot,
    generate_rebalance_orders_from_gap,
)

logger = logging.getLogger(__name__)


def run_snapshot_generator(db: Session):
    today = date.today()
    logger.info(f"Running monthly allocation snapshot generator for {today}")
    try:
        snapshot = generate_allocation_snapshot(db, today)
        logger.info(f"Successfully generated allocation snapshot ID: {snapshot.id}")

        orders = generate_rebalance_orders_from_gap(db, today)
        logger.info(f"Generated {len(orders)} rebalance orders.")
    except Exception as e:
        logger.error(f"Failed to generate monthly snapshot: {e}")
        db.rollback()
        raise e
