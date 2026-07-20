from datetime import date
from decimal import Decimal
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.common import Security
from app.models.portfolio import Account, Transaction
from app.utils.helpers import map_account_name_to_id
from app.services.portfolio_service import (
    _calculate_weighted_average_costs_from_txs,
    get_security_overview_details,
)
from app.services.csv_import_service import TX_HEADER_MAP, DIV_HEADER_MAP
from app.schemas.portfolio import DividendImportConfirmRow


def test_map_account_name_to_id():
    # Setup test account list
    accounts = [
        Account(id=1, name="特定口座", is_nisa=False),
        Account(id=2, name="NISA口座", is_nisa=True),
        Account(id=3, name="一般口座", is_nisa=False),
    ]

    # Exact matches
    assert map_account_name_to_id("特定口座", accounts) == 1
    assert map_account_name_to_id("NISA口座", accounts) == 2
    assert map_account_name_to_id("一般口座", accounts) == 3

    # Partial matches and normalizations
    assert map_account_name_to_id("特定", accounts) == 1
    assert map_account_name_to_id("nisa", accounts) == 2
    assert map_account_name_to_id("一般", accounts) == 3
    assert map_account_name_to_id("Specific", accounts) == 1
    assert map_account_name_to_id("NISA", accounts) == 2
    assert map_account_name_to_id("General", accounts) == 3

    # None cases
    assert map_account_name_to_id("不明口座", accounts) is None
    assert map_account_name_to_id("", accounts) is None


def test_calculate_weighted_average_costs_from_txs():
    # Setup mock transactions
    txs = [
        Transaction(
            trade_type="buy",
            quantity=Decimal("10"),
            price=Decimal("100"),
            commission=Decimal("5"),
            fx_rate=Decimal("150"),
        ),
        Transaction(
            trade_type="buy",
            quantity=Decimal("5"),
            price=Decimal("110"),
            commission=Decimal("2"),
            fx_rate=Decimal("152"),
        ),
        Transaction(
            trade_type="sell",
            quantity=Decimal("3"),
            price=Decimal("120"),
            commission=Decimal("1"),
            fx_rate=Decimal("150"),
        ),
    ]

    res = _calculate_weighted_average_costs_from_txs(txs)

    assert res["qty"] == Decimal("12")
    # Verified by manually stepping through
    # Buy 1: qty = 10, cost_local = (0 + 1000 + 5) / 10 = 100.5
    #        cost_jpy = (0 + 1005 * 150) / 10 = 15075
    # Buy 2: new_qty = 15, cost_local = (10 * 100.5 + 5 * 110 + 2) / 15 = (1005 + 550 + 2) / 15 = 1557 / 15 = 103.8
    #        cost_jpy = (10 * 15075 + (550 + 2) * 152) / 15 = (150750 + 83904) / 15 = 234654 / 15 = 15643.6
    # Sell: qty = 12, cost remains 103.8 and 15643.6
    assert res["cost_local"] == Decimal("103.8")
    assert res["cost_jpy"] == Decimal("15643.6")




def test_header_maps():
    assert TX_HEADER_MAP["取引日"] == "trade_date"
    assert DIV_HEADER_MAP["受領状態"] == "is_received"


def test_dividend_import_confirm_row_schema():
    row_data = {
        "security_id": 1,
        "quantity": "100.5",
        "amount_per_share": "1.50",
        "fx_rate": "150.25",
        "account_id": 2,
        "ex_date": "2026-06-20",
        "payment_date": "2026-06-25",
        "is_received": True,
        "tags": "tag1,tag2",
        "notes": "Test notes",
    }
    row = DividendImportConfirmRow(**row_data)
    assert row.security_id == 1
    assert row.quantity == Decimal("100.5")
    assert row.amount_per_share == Decimal("1.50")
    assert row.fx_rate == Decimal("150.25")
    assert row.account_id == 2
    assert row.ex_date == date(2026, 6, 20)
    assert row.payment_date == date(2026, 6, 25)
    assert row.is_received is True
    assert row.tags == "tag1,tag2"
    assert row.notes == "Test notes"




@pytest.fixture(scope="function")
def temp_db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(autocommit=False, autoflush=False, bind=engine)()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)


def test_get_security_overview_details(temp_db):
    # Test not found
    assert get_security_overview_details(temp_db, 999) is None

    # Test found
    sec = Security(
        symbol="7203.T",
        name="トヨタ",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="JP",
        currency="JPY",
    )
    temp_db.add(sec)
    temp_db.commit()

    overview = get_security_overview_details(temp_db, sec.id)
    assert overview is not None
    assert overview["security"]["symbol"] == "7203.T"
    assert overview["security"]["name"] == "トヨタ"
    assert overview["security"]["asset_class"] == "stock"
    assert overview["latest_price"] is None
    assert overview["holding"] is None
    assert len(overview["dividends"]) == 0
    assert len(overview["transactions"]) == 0
