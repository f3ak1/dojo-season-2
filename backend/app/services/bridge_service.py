from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List
from sqlalchemy.orm import Session

from app.models.advisory import UserProfile, TargetAllocation, InvestmentPlan
from app.models.research import InvestmentDecision
from app.models.bridge import DecisionTransaction, AllocationSnapshot, RebalanceOrder
from app.services.portfolio_service import get_holdings_estimation


def link_decision_transaction(
    db: Session, decision_id: int, transaction_id: int
) -> DecisionTransaction:
    """
    Links a research decision and a transaction, updating decision status to executed.
    """
    decision = db.get(InvestmentDecision, decision_id)
    if not decision:
        raise ValueError(f"InvestmentDecision {decision_id} not found")

    # Create linkage record
    link = DecisionTransaction(
        decision_id=decision_id,
        transaction_id=transaction_id,
        linked_at=datetime.now(timezone.utc),
    )
    db.add(link)

    # Update decision status to executed
    if decision.status == "pending":
        decision.status = "executed"

    db.commit()
    return link


def generate_allocation_snapshot(
    db: Session, snapshot_date: date
) -> AllocationSnapshot:
    """
    Calculates actual exposure/currency percentages, compares with latest target allocation,
    determines alert level, and saves the snapshot.
    """
    # Delete existing snapshot on the same date to avoid UNIQUE constraint violation
    existing = (
        db.query(AllocationSnapshot)
        .filter(AllocationSnapshot.snapshot_date == snapshot_date)
        .first()
    )
    if existing:
        db.delete(existing)
        db.flush()

    # Get holdings
    holdings = get_holdings_estimation(db, snapshot_date)

    # Get cash from current user profile
    profile = (
        db.query(UserProfile)
        .filter(UserProfile.is_current)
        .order_by(UserProfile.created_at.desc())
        .first()
    )
    cash_jpy = Decimal(str(profile.savings_jpy)) if profile else Decimal("0")

    # Calculate weights using shared utility (M-11)
    from app.utils.allocation import calculate_portfolio_weights

    w = calculate_portfolio_weights(holdings, cash_jpy)

    total_val = w["total_value_jpy"]
    actual_stock = w["stock_pct"]
    actual_bond = w["bond_pct"]
    actual_reit = w["reit_pct"]
    actual_gold = w["gold_pct"]
    actual_fund = w["fund_pct"]
    actual_jpy = w["jpy_pct"]
    actual_usd = w["usd_pct"]

    # Fetch latest target allocation
    target = (
        db.query(TargetAllocation)
        .filter(TargetAllocation.is_current)
        .order_by(TargetAllocation.created_at.desc())
        .first()
    )
    if not target:
        # Fallback if no target exists
        target = TargetAllocation(
            user_profile_id=profile.id if profile else 1,
            stock_pct=Decimal("0.0"),
            bond_pct=Decimal("0.0"),
            reit_pct=Decimal("0.0"),
            gold_pct=Decimal("0.0"),
            fund_pct=Decimal("0.0"),
            jpy_pct=Decimal("0.0"),
            usd_pct=Decimal("0.0"),
            is_current=True,
        )
        db.add(target)
        db.flush()

    gap_stock = actual_stock - Decimal(str(target.stock_pct))
    gap_bond = actual_bond - Decimal(str(target.bond_pct))
    gap_reit = actual_reit - Decimal(str(target.reit_pct))
    gap_gold = actual_gold - Decimal(str(target.gold_pct))
    gap_fund = actual_fund - Decimal(str(target.fund_pct))
    gap_jpy = actual_jpy - Decimal(str(target.jpy_pct))
    gap_usd = actual_usd - Decimal(str(target.usd_pct))

    # Alert level logic: max gap across all axes
    gaps = [gap_stock, gap_bond, gap_reit, gap_gold, gap_fund, gap_jpy, gap_usd]
    max_abs_gap = max(abs(g) for g in gaps)

    # Use 0.5% threshold to avoid noise from rounding errors (M-14)
    if max_abs_gap >= 15:
        alert_level = "high"
    elif max_abs_gap >= 5:
        alert_level = "medium"
    elif max_abs_gap >= Decimal("0.5"):
        alert_level = "low"
    else:
        alert_level = "none"

    snapshot = AllocationSnapshot(
        snapshot_date=snapshot_date,
        total_value_jpy=total_val.quantize(Decimal("1.")),
        actual_stock_pct=actual_stock,
        actual_bond_pct=actual_bond,
        actual_reit_pct=actual_reit,
        actual_gold_pct=actual_gold,
        actual_fund_pct=actual_fund,
        actual_jpy_pct=actual_jpy,
        actual_usd_pct=actual_usd,
        target_allocation_id=target.id,
        gap_stock_pct=gap_stock,
        gap_bond_pct=gap_bond,
        gap_reit_pct=gap_reit,
        gap_gold_pct=gap_gold,
        gap_fund_pct=gap_fund,
        gap_jpy_pct=gap_jpy,
        gap_usd_pct=gap_usd,
        alert_level=alert_level,
    )
    db.add(snapshot)
    db.commit()
    return snapshot


def generate_rebalance_orders_from_gap(
    db: Session, snapshot_date: date
) -> List[RebalanceOrder]:
    """
    Generate rebalance orders from allocation gaps (gap >= 15%).
    Checks and skips if a pending order already exists to prevent duplicate generation (M-13).
    """
    snapshot = (
        db.query(AllocationSnapshot)
        .filter(AllocationSnapshot.snapshot_date == snapshot_date)
        .first()
    )
    if not snapshot:
        snapshot = generate_allocation_snapshot(db, snapshot_date)

    target_alloc = db.get(TargetAllocation, snapshot.target_allocation_id)
    if not target_alloc:
        return []

    # Get or create InvestmentPlan to reference
    plan = (
        db.query(InvestmentPlan)
        .filter(InvestmentPlan.target_allocation_id == target_alloc.id)
        .first()
    )
    if not plan:
        plan = InvestmentPlan(
            target_allocation_id=target_alloc.id,
            plan_year=1,
            new_investment_jpy=Decimal("0"),
            net_asset_increase_jpy=Decimal("0"),
            target_achievement_rate=Decimal("0"),
            estimated_drawdown_jpy=Decimal("0"),
            estimated_volatility_pct=Decimal("0"),
        )
        db.add(plan)
        db.flush()

    orders = []
    total_val = Decimal(str(snapshot.total_value_jpy))

    categories = [
        ("stock", snapshot.gap_stock_pct, "stock", target_alloc.stock_pct),
        ("bond", snapshot.gap_bond_pct, "bond", target_alloc.bond_pct),
        ("reit", snapshot.gap_reit_pct, "reit", target_alloc.reit_pct),
        (
            "gold",
            snapshot.gap_gold_pct,
            "fund",
            target_alloc.gold_pct,
        ),  # gold is represented as ETF (fund or stock asset class in orders)
        ("fund", snapshot.gap_fund_pct, "fund", target_alloc.fund_pct),
    ]

    for cat_name, gap, asset_cls, target_pct in categories:
        gap_val = Decimal(str(gap))
        # Rebalance only if absolute gap is >= 15%
        if abs(gap_val) >= 15:
            # Check if there is already a pending order for this plan and asset_class (M-13)
            existing_pending = (
                db.query(RebalanceOrder)
                .filter(
                    RebalanceOrder.plan_id == plan.id,
                    RebalanceOrder.asset_class == asset_cls,
                    RebalanceOrder.status == "pending",
                )
                .first()
            )
            if existing_pending:
                continue

            order_type = "sell" if gap_val > 0 else "buy"
            amount_jpy = (abs(gap_val) / 100 * total_val).quantize(Decimal("1."))

            reason = f"Divergence detected in {cat_name}: Actual {float(target_pct + gap_val):.2f}%, Target {float(target_pct):.2f}% (Gap: {float(gap_val):+.2f}%)"

            # Create RebalanceOrder
            order = RebalanceOrder(
                plan_id=plan.id,
                security_id=None,  # Asset class level rebalance
                order_type=order_type,
                asset_class=asset_cls,
                currency="JPY",
                recommended_amount_jpy=amount_jpy,
                priority="high",
                reason=reason,
                status="pending",
                target_date=date.today(),
            )
            db.add(order)
            orders.append(order)

    if orders:
        db.commit()

    return orders
