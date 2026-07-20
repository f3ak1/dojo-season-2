"""
UT-HST: 時系列資産履歴の最適化集計テスト
-------------------------------------------
対象: app.services.portfolio_service.calculate_portfolio_history_optimized
"""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.common import Security, Price, ExchangeRate, AppSetting
from app.models.portfolio import Transaction, Account
from app.services.portfolio_service import (
    calculate_portfolio_history_optimized,
    get_holdings_estimation,
)


@pytest.fixture(scope="function")
def test_env():
    """クエリカウント付きのインメモリ DB 環境。"""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(autocommit=False, autoflush=False, bind=engine)()

    session.add(AppSetting(key="jp_dividend_tax_rate", value="0.20315"))
    session.add(AppSetting(key="us_withholding_tax_rate", value="0.10"))
    for acc in [
        Account(id=1, name="特定口座", is_nisa=False),
        Account(id=2, name="NISA口座", is_nisa=True),
    ]:
        session.add(acc)
    session.commit()

    queries = []

    @event.listens_for(engine, "before_cursor_execute")
    def count_queries(conn, cursor, statement, parameters, context, executemany):
        queries.append(statement)

    yield session, queries, engine

    event.remove(engine, "before_cursor_execute", count_queries)
    session.close()
    Base.metadata.drop_all(bind=engine)


def test_portfolio_history_optimized_matches_naive(test_env):
    """UT-HST-01: 最適化集計の結果一致とクエリ O(1) 化の検証

    検証:
      - 最適化方式とナイーブ方式（日次ループ）の 30 日分評価額が完全一致（誤差 1 円以内）
      - 最適化方式のクエリ数が 6 以下（O(1)）
      - ナイーブ方式は 100 クエリ超（O(N)）
    """
    db, queries, engine = test_env
    today = date.today()

    sec_jpy = Security(
        symbol="7203.T",
        name="トヨタ",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="JP",
        currency="JPY",
    )
    sec_usd = Security(
        symbol="AAPL",
        name="Apple",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="foreign",
        currency="USD",
    )
    sec_fund = Security(
        symbol="FUND_A",
        name="投信A",
        asset_class="fund",
        sub_type="fund",
        exposure="stock",
        market="JP",
        currency="JPY",
    )
    db.add_all([sec_jpy, sec_usd, sec_fund])
    db.commit()

    for i in range(40):
        d = today - timedelta(days=i)
        db.add(
            ExchangeRate(
                rate_date=d,
                usd_jpy=Decimal("150.0") + Decimal(str(i * 0.1)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=sec_jpy.id,
                price_date=d,
                close_price=Decimal("2000.0") - Decimal(str(i * 5)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=sec_usd.id,
                price_date=d,
                close_price=Decimal("150.0") + Decimal(str(i * 0.5)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=sec_fund.id,
                price_date=d,
                close_price=Decimal("12000.0") + Decimal(str(i * 10)),
                source="yahoo",
            )
        )

    db.add(
        Transaction(
            security_id=sec_jpy.id,
            trade_date=today - timedelta(days=20),
            trade_type="buy",
            quantity=Decimal("100"),
            price=Decimal("2000"),
            commission=Decimal("50"),
            fx_rate=Decimal("1.0"),
            account_id=1,
        )
    )
    db.add(
        Transaction(
            security_id=sec_usd.id,
            trade_date=today - timedelta(days=15),
            trade_type="buy",
            quantity=Decimal("50"),
            price=Decimal("150"),
            commission=Decimal("5"),
            fx_rate=Decimal("150.0"),
            account_id=1,
        )
    )
    db.add(
        Transaction(
            security_id=sec_fund.id,
            trade_date=today - timedelta(days=10),
            trade_type="buy",
            quantity=Decimal("10000"),
            price=Decimal("12000"),
            commission=Decimal("0"),
            fx_rate=Decimal("1.0"),
            account_id=2,
        )
    )
    db.add(
        Transaction(
            security_id=sec_jpy.id,
            trade_date=today - timedelta(days=5),
            trade_type="sell",
            quantity=Decimal("30"),
            price=Decimal("2100"),
            commission=Decimal("50"),
            fx_rate=Decimal("1.0"),
            account_id=1,
        )
    )
    db.commit()
    queries.clear()

    # ナイーブ方式（日次ループ）
    days = 30
    naive_history = []
    for i in range(days - 1, -1, -1):
        target = today - timedelta(days=i)
        holdings = get_holdings_estimation(db, target)
        total = sum(Decimal(str(h["market_value_jpy"])) for h in holdings)
        naive_history.append(
            {"date": target.isoformat(), "total_value_jpy": float(total)}
        )
    naive_count = len(queries)
    queries.clear()

    # 最適化方式
    optimized_history = calculate_portfolio_history_optimized(db, days)
    optimized_count = len(queries)

    assert len(optimized_history) == len(naive_history)
    for opt, naive in zip(optimized_history, naive_history):
        assert opt["date"] == naive["date"]
        assert abs(opt["total_value_jpy"] - naive["total_value_jpy"]) <= 1.0

    assert optimized_count <= 6, f"最適化クエリ数が多すぎます: {optimized_count}"
    assert naive_count > 100, f"ナイーブクエリ数が想定より少ない: {naive_count}"
