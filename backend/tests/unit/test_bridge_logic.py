"""
UT-BRG: ブリッジサービスロジック単体テスト
--------------------------------------------
対象: app.services.bridge_service.generate_allocation_snapshot
"""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.advisory import UserProfile, TargetAllocation
from app.services.bridge_service import generate_allocation_snapshot


@pytest.fixture(scope="function")
def temp_db():
    """アドバイザリープロファイルと目標配分をシード済みのインメモリ DB。"""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(autocommit=False, autoflush=False, bind=engine)()

    profile = UserProfile(
        age=35,
        family_composition="single",
        annual_income_jpy=Decimal("6000000"),
        income_stability="stable",
        savings_jpy=Decimal("500000"),
        investment_assets_jpy=Decimal("500000"),
        monthly_expenses_jpy=Decimal("200000"),
        monthly_investment_jpy=Decimal("50000"),
        drawdown_tolerance="C",
        volatility_tolerance="B",
        risk_type="long_term_investor",
        objective_axis="asset_growth",
        style_axis="passive",
        is_current=True,
    )
    session.add(profile)
    session.commit()

    target = TargetAllocation(
        user_profile_id=profile.id,
        stock_pct=Decimal("50.0"),
        bond_pct=Decimal("10.0"),
        reit_pct=Decimal("0.0"),
        gold_pct=Decimal("0.0"),
        fund_pct=Decimal("0.0"),
        jpy_pct=Decimal("50.0"),
        usd_pct=Decimal("50.0"),
        is_current=True,
    )
    session.add(target)
    session.commit()

    yield session

    session.close()
    Base.metadata.drop_all(bind=engine)


def test_allocation_alert_level_boundaries(monkeypatch, temp_db):
    """UT-BRG-01: アロケーションスナップショットのアラートレベル境界値検証

    対象: stock_pct = 50.0（目標値）に対する各乖離幅とアラートレベルのマッピング

    境界値:
      gap < 0.5%  → none
      0.5% <= gap < 5.0%  → low
      5.0% <= gap < 15.0% → medium
      gap >= 15.0%        → high
    """

    def mock_calc_weights(holdings, cash_jpy):
        return mock_weights

    monkeypatch.setattr(
        "app.utils.allocation.calculate_portfolio_weights", mock_calc_weights
    )
    monkeypatch.setattr(
        "app.services.bridge_service.get_holdings_estimation", lambda db, dt: []
    )

    test_cases = [
        (Decimal("50.49"), "none"),
        (Decimal("50.50"), "low"),
        (Decimal("54.99"), "low"),
        (Decimal("55.00"), "medium"),
        (Decimal("64.99"), "medium"),
        (Decimal("65.00"), "high"),
    ]

    for idx, (actual_stock, expected_alert) in enumerate(test_cases):
        mock_weights = {
            "total_value_jpy": Decimal("1000000"),
            "stock_val": Decimal("500000"),
            "bond_val": Decimal("100000"),
            "reit_val": Decimal("0"),
            "gold_val": Decimal("0"),
            "fund_val": Decimal("0"),
            "stock_pct": actual_stock,
            "bond_pct": Decimal("10.00"),
            "reit_pct": Decimal("0.00"),
            "gold_pct": Decimal("0.00"),
            "fund_pct": Decimal("0.00"),
            "jpy_pct": Decimal("50.00"),
            "usd_pct": Decimal("50.00"),
        }
        snapshot = generate_allocation_snapshot(
            temp_db, date(2026, 6, 20) + timedelta(days=idx)
        )
        assert snapshot.alert_level == expected_alert, (
            f"actual_stock={actual_stock} → expected={expected_alert}, got={snapshot.alert_level}"
        )
