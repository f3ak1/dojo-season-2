from datetime import date, timedelta
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.models.portfolio import Transaction
from app.models.bridge import DecisionTransaction
from app.models.advisory import InvestmentPlan



def test_scenario_advisory_portfolio_flow(client: TestClient, db: Session, seed_data):
    sec = seed_data["securities"]["7203.T"]
    target = seed_data["target"]

    # Create 3-year plan (plan_id is FK for RebalanceOrder)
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
    db.commit()

    # Setup baseline data: portfolio has 7203.T (causing deviation since JPY cash is 3,000,000 and 7203.T JPY is 200,000)
    tx1 = Transaction(
        security_id=sec.id,
        trade_date=date.today() - timedelta(days=5),
        trade_type="buy",
        quantity=Decimal("100"),
        price=Decimal("2000"),
        commission=Decimal("0"),
        fx_rate=Decimal("1"),
        account_id=1,
    )
    db.add(tx1)
    db.commit()

    # Verify AT-04: Snapshot generation with actual values, gaps, and alert level
    response = client.post("/api/allocation/snapshot")
    assert response.status_code == 200, response.text
    snap = response.json()
    assert float(snap["total_value_jpy"]) == 3200000.0
    assert float(snap["actual_stock_pct"]) == 6.25
    assert float(snap["gap_stock_pct"]) == -43.75
    assert snap["alert_level"] == "high"  # Gap 43.75% >= 15%

    # Verify AT-05: Rebalance orders are generated automatically from gap
    response = client.post("/api/rebalance/orders/generate")
    assert response.status_code == 200
    orders = response.json()
    assert len(orders) > 0
    order_id = orders[0]["id"]

    # Verify AT-06: Execute rebalance order linking with transaction
    # Create transaction for rebalancing (buying more JPY stock)
    tx2 = Transaction(
        security_id=sec.id,
        trade_date=date.today(),
        trade_type="buy",
        quantity=Decimal("200"),
        price=Decimal("2000"),
        commission=Decimal("0"),
        fx_rate=Decimal("1"),
        account_id=1,
    )
    db.add(tx2)
    db.commit()

    response = client.patch(
        f"/api/rebalance/orders/{order_id}/execute?transaction_id={tx2.id}"
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "completed"
    assert response.json()["transaction_id"] == tx2.id

    # Verify AT-07: Next snapshot improves/reduces the gap
    # Buy 200 more shares @ 2000 JPY means stock value goes up by 400,000 JPY.
    # Total stock value = 600,000 JPY. Total portfolio value = 3,600,000 JPY.
    # Stock percentage = 600,000 / 3,600,000 * 100 = 16.67%
    # Stock target is 50%. Gap is 16.67 - 50 = -33.33%.
    # Before gap was -43.75%. The new gap -33.33% is indeed closer to 0 (gap reduced)!
    response = client.post("/api/allocation/snapshot")
    assert response.status_code == 200
    new_snap = response.json()
    assert float(new_snap["actual_stock_pct"]) == 16.67
    assert float(new_snap["gap_stock_pct"]) == -33.33  # Gap reduced!


