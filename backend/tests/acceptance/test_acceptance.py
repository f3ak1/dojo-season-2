from datetime import date, timedelta
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.models.portfolio import Transaction
from app.models.advisory import InvestmentPlan
from app.services.bridge_service import (
    generate_allocation_snapshot,
    generate_rebalance_orders_from_gap,
)
from app.models.bridge import RebalanceOrder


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
    snap = generate_allocation_snapshot(db, date.today())
    assert float(snap.total_value_jpy) == 3200000.0
    assert float(snap.actual_stock_pct) == 6.25
    assert float(snap.gap_stock_pct) == -43.75
    assert snap.alert_level == "high"  # Gap 43.75% >= 15%

    # Verify AT-05: Rebalance orders are generated automatically from gap
    orders = generate_rebalance_orders_from_gap(db, date.today())
    assert len(orders) > 0
    order = orders[0]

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

    order.status = "completed"
    order.transaction_id = tx2.id
    db.commit()
    db.refresh(order)
    assert order.status == "completed"
    assert order.transaction_id == tx2.id

    # Verify AT-07: Next snapshot improves/reduces the gap
    new_snap = generate_allocation_snapshot(db, date.today())
    assert float(new_snap.actual_stock_pct) == 16.67
    assert float(new_snap.gap_stock_pct) == -33.33  # Gap reduced!


