from fastapi import APIRouter
from app.api.portfolio.securities import router as securities_router
from app.api.portfolio.transactions import router as transactions_router
from app.api.portfolio.holdings import router as holdings_router
from app.api.portfolio.dividends import router as dividends_router
from app.api.portfolio.corporate_actions import router as corporate_actions_router
from app.api.portfolio.settings_tags import router as settings_tags_router

from app.services.csv_import_service import TX_HEADER_MAP, DIV_HEADER_MAP
from app.tasks.price_fetcher import run_price_fetcher
from app.api.portfolio.securities import (
    background_fetch_security_prices,
    background_fetch_all_prices,
)

router = APIRouter(prefix="/api")

router.include_router(securities_router)
router.include_router(transactions_router)
router.include_router(holdings_router)
router.include_router(dividends_router)
router.include_router(corporate_actions_router)
router.include_router(settings_tags_router)
