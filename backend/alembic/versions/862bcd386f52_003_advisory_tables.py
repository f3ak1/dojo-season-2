"""003_advisory_tables

Revision ID: 862bcd386f52
Revises: b8f80c737fc7
Create Date: 2026-06-13 19:05:07.618216

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "862bcd386f52"
down_revision: Union[str, Sequence[str], None] = "b8f80c737fc7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from datetime import datetime, timezone


def upgrade() -> None:
    # 1. user_profiles
    op.create_table(
        "user_profiles",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("age", sa.Integer(), nullable=False),
        sa.Column("family_composition", sa.String(length=20), nullable=False),
        sa.Column("num_children", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "annual_income_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column("income_stability", sa.String(length=20), nullable=False),
        sa.Column("dual_income", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("savings_jpy", sa.Numeric(precision=18, scale=0), nullable=False),
        sa.Column(
            "investment_assets_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "liabilities_jpy",
            sa.Numeric(precision=18, scale=0),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "monthly_expenses_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "monthly_investment_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "lump_sum_jpy",
            sa.Numeric(precision=18, scale=0),
            nullable=False,
            server_default="0",
        ),
        sa.Column("target_retirement_age", sa.Integer(), nullable=True),
        sa.Column("objective_axis", sa.String(length=20), nullable=False),
        sa.Column("style_axis", sa.String(length=20), nullable=False),
        sa.Column("drawdown_tolerance", sa.String(length=1), nullable=False),
        sa.Column("volatility_tolerance", sa.String(length=1), nullable=False),
        sa.Column("risk_type", sa.String(length=30), nullable=False),
        sa.Column("qualitative_answers_json", sa.JSON(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_current", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_profiles")),
    )

    # 2. target_allocations
    op.create_table(
        "target_allocations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_profile_id", sa.Integer(), nullable=False),
        sa.Column("stock_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("reit_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("bond_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("gold_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("fund_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("jpy_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("usd_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["user_profile_id"],
            ["user_profiles.id"],
            name=op.f("fk_target_allocations_user_profile_id_user_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_target_allocations")),
    )

    # 3. investment_plans
    op.create_table(
        "investment_plans",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("target_allocation_id", sa.Integer(), nullable=False),
        sa.Column("plan_year", sa.Integer(), nullable=False),
        sa.Column(
            "new_investment_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "sell_amount_jpy",
            sa.Numeric(precision=18, scale=0),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "tax_cost_jpy",
            sa.Numeric(precision=18, scale=0),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "commission_jpy",
            sa.Numeric(precision=18, scale=0),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "net_asset_increase_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "target_achievement_rate", sa.Numeric(precision=5, scale=2), nullable=False
        ),
        sa.Column(
            "estimated_drawdown_jpy", sa.Numeric(precision=18, scale=0), nullable=False
        ),
        sa.Column(
            "estimated_volatility_pct", sa.Numeric(precision=5, scale=2), nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["target_allocation_id"],
            ["target_allocations.id"],
            name=op.f("fk_investment_plans_target_allocation_id_target_allocations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_investment_plans")),
        sa.UniqueConstraint(
            "target_allocation_id", "plan_year", name="uq_investment_plans_alloc_year"
        ),
    )

    # 4. review_logs
    op.create_table(
        "review_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("review_date", sa.Date(), nullable=False),
        sa.Column("review_type", sa.String(length=20), nullable=False),
        sa.Column("event_trigger", sa.String(length=100), nullable=True),
        sa.Column("profile_updated", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column(
            "allocation_updated", sa.Boolean(), nullable=False, server_default="0"
        ),
        sa.Column("plan_updated", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("new_profile_id", sa.Integer(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["new_profile_id"],
            ["user_profiles.id"],
            name=op.f("fk_review_logs_new_profile_id_user_profiles"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_review_logs")),
    )


def downgrade() -> None:
    op.drop_table("review_logs")
    op.drop_table("investment_plans")
    op.drop_table("target_allocations")
    op.drop_table("user_profiles")
