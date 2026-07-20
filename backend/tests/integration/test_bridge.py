"""
IT-BRG: Bridge API 統合テスト
--------------------------------
対象エンドポイント:
  POST  /api/allocation/snapshot
  GET   /api/allocation/snapshot
  GET   /api/allocation/gap
  POST  /api/rebalance/orders/generate
  GET   /api/rebalance/orders
  PATCH /api/rebalance/orders/{id}/execute
"""

from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.portfolio import Transaction
from app.models.advisory import InvestmentPlan


def test_allocation_snapshot_and_gap_alert(client: TestClient, db: Session, seed_data):
    """IT-BRG-01: スナップショット生成・乖離幅・アラートレベル判定

    検証:
      - 実績 stock_pct が 6.25%（目標 50%、乖離 -43.75%）
      - alert_level が "high"（|43.75%| >= 15%）
      - GET snapshot / GET gap でも同内容が返る
    """
    sec = seed_data["securities"]["7203.T"]
    db.add(
        Transaction(
            security_id=sec.id,
            trade_date=date.today() - timedelta(days=5),
            trade_type="buy",
            quantity=Decimal("100"),
            price=Decimal("2000"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.commit()

    response = client.post("/api/allocation/snapshot")
    assert response.status_code == 200, response.text
    snap = response.json()
    assert float(snap["total_value_jpy"]) > 0
    assert float(snap["actual_stock_pct"]) == 6.25
    assert float(snap["gap_stock_pct"]) == -43.75
    assert snap["alert_level"] == "high"

    response = client.get("/api/allocation/snapshot")
    assert response.status_code == 200
    assert response.json()["id"] == snap["id"]

    response = client.get("/api/allocation/gap")
    assert response.status_code == 200
    gap = response.json()
    assert gap["alert_level"] == "high"
    assert float(gap["gaps"]["stock"]["gap"]) == -43.75


def test_rebalance_order_generation_and_execution(
    client: TestClient, db: Session, seed_data
):
    """IT-BRG-02: リバランス指示の自動生成・取引リンク・完了マーク

    検証:
      - スナップショット後にリバランス注文が生成される（乖離 >= 15%）
      - PATCH /execute で注文が completed になり transaction_id が紐付く
    """
    sec = seed_data["securities"]["7203.T"]
    target = seed_data["target"]

    plan = InvestmentPlan(
        target_allocation_id=target.id,
        plan_year=1,
        new_investment_jpy=Decimal("1000000"),
        sell_amount_jpy=Decimal("0"),
        tax_cost_jpy=Decimal("0"),
        commission_jpy=Decimal("0"),
        net_asset_increase_jpy=Decimal("1000000"),
        target_achievement_rate=Decimal("100.00"),
        estimated_drawdown_jpy=Decimal("100000"),
        estimated_volatility_pct=Decimal("12.50"),
    )
    db.add(plan)

    tx = Transaction(
        security_id=sec.id,
        trade_date=date.today() - timedelta(days=2),
        trade_type="buy",
        quantity=Decimal("200"),
        price=Decimal("2000"),
        commission=Decimal("0"),
        fx_rate=Decimal("1"),
        account_id=1,
    )
    db.add(tx)
    db.commit()

    client.post("/api/allocation/snapshot")

    response = client.post("/api/rebalance/orders/generate")
    assert response.status_code == 200, response.text
    orders = response.json()
    assert len(orders) > 0
    order_id = orders[0]["id"]

    response = client.get("/api/rebalance/orders?status=pending")
    assert response.status_code == 200
    assert len(response.json()) > 0

    response = client.patch(
        f"/api/rebalance/orders/{order_id}/execute?transaction_id={tx.id}"
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "completed"
    assert response.json()["transaction_id"] == tx.id
