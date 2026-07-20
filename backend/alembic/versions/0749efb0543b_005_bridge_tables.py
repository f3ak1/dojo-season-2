"""005_bridge_tables

Revision ID: 0749efb0543b
Revises: 95a2770d772f
Create Date: 2026-06-13 19:05:22.154735

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0749efb0543b"
down_revision: Union[str, Sequence[str], None] = "95a2770d772f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from datetime import datetime, timezone


def upgrade() -> None:
    # 1. decision_transactions
    op.create_table(
        "decision_transactions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("decision_id", sa.Integer(), nullable=False),
        sa.Column("transaction_id", sa.Integer(), nullable=False),
        sa.Column(
            "linked_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["decision_id"],
            ["investment_decisions.id"],
            name=op.f("fk_decision_transactions_decision_id_investment_decisions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["transaction_id"],
            ["transactions.id"],
            name=op.f("fk_decision_transactions_transaction_id_transactions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_decision_transactions")),
    )

    # 2. allocation_snapshots
    op.create_table(
        "allocation_snapshots",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("snapshot_date", sa.Date(), nullable=False),
        sa.Column("total_value_jpy", sa.Numeric(precision=18, scale=0), nullable=False),
        sa.Column("actual_stock_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_bond_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_reit_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_gold_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_fund_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_jpy_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("actual_usd_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("target_allocation_id", sa.Integer(), nullable=False),
        sa.Column("gap_stock_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_bond_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_reit_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_gold_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_fund_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_jpy_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gap_usd_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("alert_level", sa.String(length=10), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["target_allocation_id"],
            ["target_allocations.id"],
            name=op.f(
                "fk_allocation_snapshots_target_allocation_id_target_allocations"
            ),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_allocation_snapshots")),
        sa.UniqueConstraint(
            "snapshot_date", name=op.f("uq_allocation_snapshots_snapshot_date")
        ),
    )

    # 3. rebalance_orders
    op.create_table(
        "rebalance_orders",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("plan_id", sa.Integer(), nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=True),
        sa.Column("order_type", sa.String(length=4), nullable=False),
        sa.Column("asset_class", sa.String(length=20), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column(
            "recommended_amount_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column("priority", sa.String(length=10), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("transaction_id", sa.Integer(), nullable=True),
        sa.Column("target_date", sa.Date(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["investment_plans.id"],
            name=op.f("fk_rebalance_orders_plan_id_investment_plans"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_rebalance_orders_security_id_securities"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["transaction_id"],
            ["transactions.id"],
            name=op.f("fk_rebalance_orders_transaction_id_transactions"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rebalance_orders")),
    )


def downgrade() -> None:
    op.drop_table("rebalance_orders")
    op.drop_table("allocation_snapshots")
    op.drop_table("decision_transactions")
