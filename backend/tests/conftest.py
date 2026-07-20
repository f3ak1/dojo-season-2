"""
共通フィクスチャ
-----------------
テストレベルに依らず全テストで共有する pytest フィクスチャを定義する。

DB 構成
  - db_engine (session scope): セッション単位のインメモリ SQLite エンジン（全テーブル生成済み）
  - db (function scope): 関数単位のトランザクション付きセッション。テスト後に自動ロールバック
  - client (function scope): FastAPI TestClient。db を依存注入でオーバーライド済み

実ファイル DB（リストア堅牢化テスト用）
  - init_test_db_file (session scope, autouse): ./verify_test.db を作成し、セッション終了後に削除
"""

import os

os.environ["DATABASE_URL"] = "sqlite:///./verify_test.db"
os.environ["APP_API_KEY"] = "test-api-key"

import pytest
from datetime import date, timedelta
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.core.database import Base, get_db
from app.models import (
    Security,
    Price,
    ExchangeRate,
    AppSetting,
    UserProfile,
    TargetAllocation,
)

TEST_DATABASE_URL = "sqlite://"


# ---------------------------------------------------------------------------
# 実ファイル DB（リストア堅牢化テスト用）
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session", autouse=True)
def init_test_db_file():
    """UT-RST-01/02 が使用する実ファイルDBをセッション開始時に準備し、終了後に削除する。"""
    from app.core.config import settings
    from app.core.database import engine

    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    db_path = settings.DATABASE_URL.replace("sqlite:///", "")
    if os.path.exists(db_path):
        try:
            os.remove(db_path)
        except Exception:
            pass


# ---------------------------------------------------------------------------
# インメモリ DB フィクスチャ
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def db_engine():
    """セッション全体で共有するインメモリ SQLite エンジン。"""
    engine = create_engine(
        TEST_DATABASE_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="function")
def db(db_engine):
    """
    関数スコープの DB セッション。
    テスト終了後にトランザクションをロールバックしてクリーン状態を維持する。
    """
    connection = db_engine.connect()
    transaction = connection.begin()
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=connection
    )
    session = TestingSessionLocal()
    yield session
    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture(scope="function")
def client(db):
    """FastAPI TestClient。get_db 依存を db フィクスチャでオーバーライドする。"""

    def override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app, headers={"X-API-Key": "test-api-key"})
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# 共通マスタデータ（テスト計画書 §3 共通フィクスチャ）
# ---------------------------------------------------------------------------


@pytest.fixture(scope="function")
def seed_data(db):
    """
    統合テスト・受け入れテストが共通で使用する基本データセット。

    seeds:
      - AppSetting: jp_dividend_tax_rate=0.2031, us_withholding_tax_rate=0.10
      - Account: 特定口座(id=1), NISA口座(id=2), 一般口座(id=3)
      - Security: 7203.T, 8951.T, AAPL, GLD
      - Price: 各銘柄の直近90日分
      - ExchangeRate: 直近90日分（USD/JPY=150.00）
      - UserProfile: long_term_investor
      - TargetAllocation: stock=50% reit=10% bond=20% gold=10% fund=10%
    """
    # AppSettings
    db.add(AppSetting(key="jp_dividend_tax_rate", value="0.2031"))
    db.add(AppSetting(key="us_withholding_tax_rate", value="0.10"))

    # Accounts
    from app.models.portfolio import Account

    for acc in [
        Account(id=1, name="特定口座", is_nisa=False),
        Account(id=2, name="NISA口座", is_nisa=True),
        Account(id=3, name="一般口座", is_nisa=False),
    ]:
        db.add(acc)

    # Securities
    securities = [
        Security(
            symbol="7203.T",
            name="トヨタ自動車",
            asset_class="stock",
            sub_type="individual",
            exposure="stock",
            market="JP",
            currency="JPY",
            is_active=True,
        ),
        Security(
            symbol="8951.T",
            name="日本ビルファンド",
            asset_class="reit",
            sub_type="reit",
            exposure="reit",
            market="JP",
            currency="JPY",
            is_active=True,
        ),
        Security(
            symbol="AAPL",
            name="Apple Inc.",
            asset_class="stock",
            sub_type="individual",
            exposure="stock",
            market="foreign",
            currency="USD",
            is_active=True,
        ),
        Security(
            symbol="GLD",
            name="Gold ETF",
            asset_class="stock",
            sub_type="etf",
            exposure="gold",
            market="foreign",
            currency="USD",
            is_active=True,
        ),
    ]
    for sec in securities:
        db.add(sec)
    db.commit()

    # Prices (直近90日)
    today = date.today()
    for i in range(91):
        p_date = today - timedelta(days=i)
        db.add(
            Price(
                security_id=securities[0].id,
                price_date=p_date,
                close_price=Decimal(str(2000 + i)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=securities[1].id,
                price_date=p_date,
                close_price=Decimal(str(600000 - i * 100)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=securities[2].id,
                price_date=p_date,
                close_price=Decimal(str(150 + i * 0.1)),
                source="yahoo",
            )
        )
        db.add(
            Price(
                security_id=securities[3].id,
                price_date=p_date,
                close_price=Decimal(str(180 + i * 0.2)),
                source="yahoo",
            )
        )
        db.add(
            ExchangeRate(rate_date=p_date, usd_jpy=Decimal("150.00"), source="yahoo")
        )

    # UserProfile
    profile = UserProfile(
        age=35,
        family_composition="single",
        num_children=0,
        annual_income_jpy=Decimal("6000000"),
        income_stability="stable",
        dual_income=False,
        savings_jpy=Decimal("3000000"),
        investment_assets_jpy=Decimal("2000000"),
        liabilities_jpy=Decimal("0"),
        monthly_expenses_jpy=Decimal("200000"),
        monthly_investment_jpy=Decimal("100000"),
        lump_sum_jpy=Decimal("0"),
        target_retirement_age=60,
        objective_axis="asset_growth",
        style_axis="diversified",
        drawdown_tolerance="C",
        volatility_tolerance="B",
        risk_type="long_term_investor",
        is_current=True,
    )
    db.add(profile)
    db.commit()

    # TargetAllocation
    target = TargetAllocation(
        user_profile_id=profile.id,
        stock_pct=Decimal("50.00"),
        reit_pct=Decimal("10.00"),
        bond_pct=Decimal("20.00"),
        gold_pct=Decimal("10.00"),
        fund_pct=Decimal("10.00"),
        jpy_pct=Decimal("60.00"),
        usd_pct=Decimal("40.00"),
        is_current=True,
    )
    db.add(target)
    db.commit()

    return {
        "securities": {sec.symbol: sec for sec in securities},
        "profile": profile,
        "target": target,
    }


# ---------------------------------------------------------------------------
# pytest オプション・マーカー設定
# ---------------------------------------------------------------------------


def pytest_addoption(parser):
    parser.addoption(
        "--run-real-api",
        action="store_true",
        default=False,
        help="実通信テスト（realapi マーカー）を実行する",
    )


def pytest_configure(config):
    config.addinivalue_line("markers", "realapi: 実外部API通信が必要なテスト")


def pytest_collection_modifyitems(config, items):
    if config.getoption("--run-real-api"):
        return
    skip_realapi = pytest.mark.skip(reason="--run-real-api オプションが必要")
    for item in items:
        if "realapi" in item.keywords:
            item.add_marker(skip_realapi)
