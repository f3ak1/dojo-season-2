"""004_research_tables

Revision ID: 95a2770d772f
Revises: 862bcd386f52
Create Date: 2026-06-13 19:05:14.784409

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "95a2770d772f"
down_revision: Union[str, Sequence[str], None] = "862bcd386f52"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from datetime import datetime, timezone


def upgrade() -> None:
    # 1. macro_indicators
    op.create_table(
        "macro_indicators",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("unit", sa.String(length=20), nullable=False),
        sa.Column("source", sa.String(length=100), nullable=False),
        sa.Column("fetch_frequency", sa.String(length=20), nullable=False),
        sa.Column("threshold_upper", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column("threshold_lower", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column(
            "threshold_change_rate", sa.Numeric(precision=5, scale=2), nullable=True
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="1"),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_macro_indicators")),
        sa.UniqueConstraint("code", name=op.f("uq_macro_indicators_code")),
    )

    # 2. macro_snapshots
    op.create_table(
        "macro_snapshots",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("indicator_id", sa.Integer(), nullable=False),
        sa.Column("snapshot_date", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column(
            "change_from_previous", sa.Numeric(precision=18, scale=4), nullable=True
        ),
        sa.Column("is_alert", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["indicator_id"],
            ["macro_indicators.id"],
            name=op.f("fk_macro_snapshots_indicator_id_macro_indicators"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_macro_snapshots")),
        sa.UniqueConstraint(
            "indicator_id", "snapshot_date", name="uq_macro_snapshots_indicator_date"
        ),
    )

    # 3. themes
    op.create_table(
        "themes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("sources", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("detected_at", sa.Date(), nullable=False),
        sa.Column("review_date", sa.Date(), nullable=True),
        sa.Column("closed_at", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_themes")),
    )

    # 4. theme_securities
    op.create_table(
        "theme_securities",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("theme_id", sa.Integer(), nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("value_chain_layer", sa.String(length=20), nullable=False),
        sa.Column("is_bottleneck", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("incorporation_status", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_theme_securities_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["theme_id"],
            ["themes.id"],
            name=op.f("fk_theme_securities_theme_id_themes"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_theme_securities")),
        sa.UniqueConstraint(
            "theme_id", "security_id", name="uq_theme_securities_theme_security"
        ),
    )

    # 5. financial_data
    op.create_table(
        "financial_data",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("fiscal_year", sa.Integer(), nullable=False),
        sa.Column("fiscal_period", sa.String(length=10), nullable=False),
        sa.Column("report_date", sa.Date(), nullable=False),
        sa.Column("revenue", sa.Numeric(precision=18, scale=0), nullable=True),
        sa.Column("operating_profit", sa.Numeric(precision=18, scale=0), nullable=True),
        sa.Column("net_profit", sa.Numeric(precision=18, scale=0), nullable=True),
        sa.Column("roe", sa.Numeric(precision=7, scale=4), nullable=True),
        sa.Column("equity_ratio", sa.Numeric(precision=7, scale=4), nullable=True),
        sa.Column("operating_cf", sa.Numeric(precision=18, scale=0), nullable=True),
        sa.Column("free_cf", sa.Numeric(precision=18, scale=0), nullable=True),
        sa.Column(
            "dividend_per_share", sa.Numeric(precision=10, scale=4), nullable=True
        ),
        sa.Column("payout_ratio", sa.Numeric(precision=7, scale=4), nullable=True),
        sa.Column(
            "source", sa.String(length=20), nullable=False, server_default="yahoo"
        ),
        sa.Column("edinet_doc_id", sa.String(length=20), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_financial_data_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_financial_data")),
        sa.UniqueConstraint(
            "security_id",
            "fiscal_year",
            "fiscal_period",
            name="uq_financial_data_sec_yr_per",
        ),
    )

    # 6. screening_templates
    op.create_table(
        "screening_templates",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("conditions_json", sa.JSON(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_screening_templates")),
    )

    # 7. investment_decisions
    op.create_table(
        "investment_decisions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("decision_date", sa.Date(), nullable=False),
        sa.Column("decision_type", sa.String(length=20), nullable=False),
        sa.Column("macro_regime", sa.String(length=50), nullable=True),
        sa.Column("theme_id", sa.Integer(), nullable=True),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("target_price", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column("stop_loss_price", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column("snapshot_json", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_investment_decisions_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["theme_id"],
            ["themes.id"],
            name=op.f("fk_investment_decisions_theme_id_themes"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_investment_decisions")),
    )


def downgrade() -> None:
    op.drop_table("investment_decisions")
    op.drop_table("screening_templates")
    op.drop_table("financial_data")
    op.drop_table("theme_securities")
    op.drop_table("themes")
    op.drop_table("macro_snapshots")
    op.drop_table("macro_indicators")
