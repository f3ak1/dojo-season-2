"""
UT-PF: ポートフォリオ計算・コーポレートアクション単体テスト
-----------------------------------------------------------------
対象:
  app.services.portfolio_service.*
  app.utils.allocation.calculate_portfolio_weights
"""

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.common import Security, Price, AppSetting
from app.models.portfolio import Transaction, Dividend, CorporateAction
from app.services.portfolio_service import (
    calculate_weighted_average_costs,
    calculate_dividend_tax,
    apply_corporate_action,
    calculate_realized_pnl,
)
from app.utils.allocation import calculate_portfolio_weights


@pytest.fixture(scope="function")
def temp_db():
    """各ユニットテスト用の分離インメモリ SQLite セッション。"""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(autocommit=False, autoflush=False, bind=engine)()

    session.add(AppSetting(key="jp_dividend_tax_rate", value="0.20315"))
    session.add(AppSetting(key="us_withholding_tax_rate", value="0.10"))

    from app.models.portfolio import Account

    session.add(Account(id=1, name="特定口座", is_nisa=False))
    session.add(Account(id=2, name="NISA口座", is_nisa=True))
    session.add(Account(id=3, name="一般口座", is_nisa=False))
    session.commit()

    yield session

    session.close()
    Base.metadata.drop_all(bind=engine)


# ---------------------------------------------------------------------------
# UT-PF-01: 加重平均コスト計算（JPY）
# ---------------------------------------------------------------------------


def test_weighted_average_cost_jpy(temp_db):
    """UT-PF-01: 日本株の複数回購入に対する加重平均コスト算出

    検証: JPY 建て銘柄の WAC（現地/円）が理論値と一致する
    """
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

    for qty, price, comm in [(100, "2000.0", "50.0"), (50, "2100.0", "30.0")]:
        temp_db.add(
            Transaction(
                security_id=sec.id,
                trade_date=date(2026, 6, 1),
                trade_type="buy",
                quantity=Decimal(str(qty)),
                price=Decimal(price),
                commission=Decimal(comm),
                fx_rate=Decimal("1.0"),
                account_id=1,
            )
        )
    temp_db.commit()

    res = calculate_weighted_average_costs(temp_db, sec.id, date(2026, 6, 3))

    assert res["qty"] == Decimal("150")
    expected_cost = Decimal("305080") / Decimal("150")  # (200050 + 105030) / 150
    assert res["cost_local"] == expected_cost
    assert res["cost_jpy"] == expected_cost


# ---------------------------------------------------------------------------
# UT-PF-02: 加重平均コスト計算（USD・為替/手数料）
# ---------------------------------------------------------------------------


def test_weighted_average_cost_usd_with_fx(temp_db):
    """UT-PF-02: 外貨建資産の購入・部分売却でWACが崩れないことを検証

    検証: 売却処理が WAC 単価に悪影響を与えない
    """
    sec = Security(
        symbol="AAPL",
        name="Apple",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="foreign",
        currency="USD",
    )
    temp_db.add(sec)
    temp_db.commit()

    for trade_type, qty, price, comm, fx in [
        ("buy", "10", "150.0", "5.0", "150.0"),
        ("buy", "5", "160.0", "3.0", "152.0"),
        ("sell", "3", "165.0", "2.0", "151.0"),
    ]:
        temp_db.add(
            Transaction(
                security_id=sec.id,
                trade_date=date(2026, 6, 1),
                trade_type=trade_type,
                quantity=Decimal(qty),
                price=Decimal(price),
                commission=Decimal(comm),
                fx_rate=Decimal(fx),
                account_id=1,
            )
        )
    temp_db.commit()

    res = calculate_weighted_average_costs(temp_db, sec.id, date(2026, 6, 4))

    assert res["qty"] == Decimal("12")
    # 売却はWACに影響しない→買い分だけで計算
    # Buy1: (10*150+5)*150=225750, Buy2: (5*160+3)*152=122056 → total=347806 / 15
    assert res["cost_local"] == Decimal("2308.0") / Decimal("15")
    assert res["cost_jpy"] == Decimal("347806") / Decimal("15")


# ---------------------------------------------------------------------------
# UT-PF-03: 配当金課税計算
# ---------------------------------------------------------------------------


def test_dividend_tax_calculation(temp_db):
    """UT-PF-03: 課税口座・NISA口座での配当税額計算（JP/US）

    検証:
      - 国内株/特定口座: 20.315% 課税
      - 国内株/NISA: 0% 課税
      - 米国株/特定口座: US 10%→JP 20.315% の二重課税
    """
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
    temp_db.add_all([sec_jpy, sec_usd])
    temp_db.commit()

    # 1. 国内株・特定口座 (20.315%)
    res = calculate_dividend_tax(
        temp_db, sec_jpy.id, 1, Decimal("100"), Decimal("50.0")
    )
    expected = Decimal("100") * Decimal("50.0") * (Decimal("1.0") - Decimal("0.20315"))
    import math
    ceiled_expected = Decimal(str(math.ceil(expected)))
    assert res["amount_after_tax_local"] == ceiled_expected
    assert res["amount_after_tax_jpy"] == ceiled_expected

    # 2. 国内株・NISA (0%)
    res_nisa = calculate_dividend_tax(
        temp_db, sec_jpy.id, 2, Decimal("100"), Decimal("50.0")
    )
    assert res_nisa["amount_after_tax_jpy"] == Decimal("5000.0")

    # 3. 米国株・特定口座（US10% → JP20.315%）
    res_usd = calculate_dividend_tax(
        temp_db, sec_usd.id, 1, Decimal("10"), Decimal("1.5"), Decimal("150.0")
    )
    gross = Decimal("10") * Decimal("1.5")
    after_us = gross * Decimal("0.90")
    after_jp = after_us * (Decimal("1.0") - Decimal("0.20315"))
    assert res_usd["amount_after_tax_local"] == after_jp
    assert res_usd["amount_after_tax_jpy"] == after_jp * Decimal("150.0")


# ---------------------------------------------------------------------------
# UT-PF-04: コーポレートアクション – 株式分割
# ---------------------------------------------------------------------------


def test_corporate_action_split(temp_db):
    """UT-PF-04: 2:1 株式分割適用

    検証:
      - 株価÷2、取引数量×2
      - 配当の amount_per_share÷2、quantity×2（総額不変）
      - status が applied に更新
    """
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

    p = Price(
        security_id=sec.id,
        price_date=date(2026, 6, 1),
        close_price=Decimal("2000.0"),
        source="test",
    )
    t = Transaction(
        security_id=sec.id,
        trade_date=date(2026, 6, 1),
        trade_type="buy",
        quantity=Decimal("100"),
        price=Decimal("2000.0"),
        commission=Decimal("0.0"),
        fx_rate=Decimal("1.0"),
        account_id=1,
    )
    d = Dividend(
        security_id=sec.id,
        ex_date=date(2026, 6, 1),
        payment_date=date(2026, 6, 25),
        amount_per_share=Decimal("50.0"),
        quantity=Decimal("100"),
        jp_tax_rate=Decimal("0.20315"),
        amount_after_tax_local=Decimal("3984.25"),
        amount_after_tax_jpy=Decimal("3984.25"),
        is_received=False,
        source="test",
        account_id=1,
    )
    ca = CorporateAction(
        security_id=sec.id,
        action_date=date(2026, 6, 5),
        action_type="split",
        ratio=Decimal("2.0"),
        status="pending",
    )
    temp_db.add_all([p, t, d, ca])
    temp_db.commit()

    apply_corporate_action(temp_db, ca.id)
    temp_db.refresh(p)
    temp_db.refresh(t)
    temp_db.refresh(d)
    temp_db.refresh(ca)

    assert ca.status == "applied"
    assert p.close_price == Decimal("1000.0")
    assert t.price == Decimal("1000.0")
    assert t.quantity == Decimal("200.0")
    assert d.amount_per_share == Decimal("25.0")
    assert d.quantity == Decimal("200.0")
    assert d.amount_after_tax_jpy == Decimal("3985")  # ceiled for JPY


# ---------------------------------------------------------------------------
# UT-PF-05: コーポレートアクション – 株式移転
# ---------------------------------------------------------------------------


def test_corporate_action_transfer(temp_db):
    """UT-PF-05: 株式移転（株式交換）による旧銘柄→新銘柄の付替

    検証: 取引・配当の security_id が新銘柄 ID に変更される
    """
    old_sec = Security(
        symbol="OLD.T",
        name="Old Co",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="JP",
        currency="JPY",
    )
    new_sec = Security(
        symbol="NEW.T",
        name="New Co",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="JP",
        currency="JPY",
    )
    temp_db.add_all([old_sec, new_sec])
    temp_db.commit()

    t = Transaction(
        security_id=old_sec.id,
        trade_date=date(2026, 6, 1),
        trade_type="buy",
        quantity=Decimal("100"),
        price=Decimal("1000.0"),
        commission=Decimal("0.0"),
        fx_rate=Decimal("1.0"),
        account_id=1,
    )
    d = Dividend(
        security_id=old_sec.id,
        ex_date=date(2026, 6, 5),
        payment_date=date(2026, 6, 10),
        quantity=Decimal("100"),
        amount_per_share=Decimal("10"),
        amount_after_tax_jpy=Decimal("1000"),
        amount_after_tax_local=Decimal("1000"),
        fx_rate=Decimal("1.0"),
        account_id=1,
    )
    temp_db.add_all([t, d])
    temp_db.commit()

    ca = CorporateAction(
        security_id=old_sec.id,
        action_date=date(2026, 6, 15),
        action_type="transfer",
        status="pending",
        ratio=Decimal("1.0"),
        new_security_id=new_sec.id,
    )
    temp_db.add(ca)
    temp_db.commit()

    apply_corporate_action(temp_db, ca.id)
    temp_db.refresh(t)
    temp_db.refresh(d)

    assert t.security_id == new_sec.id
    assert d.security_id == new_sec.id


# ---------------------------------------------------------------------------
# UT-PF-06: コーポレートアクション – 上場廃止
# ---------------------------------------------------------------------------


def test_corporate_action_delisting(temp_db):
    """UT-PF-06: 上場廃止アクション適用で is_active が False になる"""
    sec = Security(
        symbol="DEL.T",
        name="Delist Co",
        asset_class="stock",
        sub_type="individual",
        exposure="stock",
        market="JP",
        currency="JPY",
        is_active=True,
    )
    temp_db.add(sec)
    temp_db.commit()

    ca = CorporateAction(
        security_id=sec.id,
        action_date=date(2026, 6, 15),
        action_type="delisting",
        status="pending",
    )
    temp_db.add(ca)
    temp_db.commit()

    apply_corporate_action(temp_db, ca.id)
    temp_db.refresh(sec)

    assert sec.is_active is False


# ---------------------------------------------------------------------------
# UT-PF-07: 実現損益計算
# ---------------------------------------------------------------------------


def test_realized_pnl(temp_db):
    """UT-PF-07: 売却後の実現損益算出

    検証: WAC を基準とした実現 PnL が理論値と一致する（誤差 0.01 円以内）
    """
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

    for tt, qty, price, comm in [
        ("buy", "100", "2000.0", "50.0"),
        ("buy", "50", "2100.0", "30.0"),
        ("sell", "50", "2200.0", "20.0"),
    ]:
        temp_db.add(
            Transaction(
                security_id=sec.id,
                trade_date=date(2026, 6, 1),
                trade_type=tt,
                quantity=Decimal(qty),
                price=Decimal(price),
                commission=Decimal(comm),
                fx_rate=Decimal("1.0"),
                account_id=1,
            )
        )
    temp_db.commit()

    pnl = calculate_realized_pnl(temp_db)
    # WAC = 305080/150 = 2033.866..., sell 50 @ 2200 - comm 20 = 8306.66 - 20 = 8286.66
    assert abs(pnl - Decimal("8286.67")) < Decimal("0.01")


# ---------------------------------------------------------------------------
# UT-PF-08: ポートフォリオ加重計算
# ---------------------------------------------------------------------------


def test_portfolio_weight_calculation():
    """UT-PF-08: exposure・通貨別のポートフォリオ比率算出

    検証: total_value・各 exposure 比率・通貨比率が正確に計算される
    """
    holdings = [
        {
            "security_id": 1,
            "market_value_jpy": Decimal("1000000"),
            "exposure": "stock",
            "currency": "JPY",
        },
        {
            "security_id": 2,
            "market_value_jpy": Decimal("2000000"),
            "exposure": "bond",
            "currency": "USD",
        },
    ]
    cash = Decimal("1000000")

    res = calculate_portfolio_weights(holdings, cash)

    assert res["total_value_jpy"] == Decimal("4000000")
    assert res["stock_pct"] == Decimal("25.00")  # 1M / 4M
    assert res["bond_pct"] == Decimal("50.00")  # 2M / 4M
    assert res["jpy_pct"] == Decimal("50.00")  # (1M stock + 1M cash) / 4M
    assert res["usd_pct"] == Decimal("50.00")  # 2M bond / 4M

    # エッジケース: 資産ゼロ
    res_zero = calculate_portfolio_weights([], Decimal("0"))
    assert res_zero["total_value_jpy"] == Decimal("0")
    assert res_zero["stock_pct"] == Decimal("0.00")
