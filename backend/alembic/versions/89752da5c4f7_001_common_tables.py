"""001_common_tables

Revision ID: 89752da5c4f7
Revises:
Create Date: 2026-06-13 19:04:55.468773

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "89752da5c4f7"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from datetime import datetime, timezone


def upgrade() -> None:
    # 1. securities
    op.create_table(
        "securities",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("symbol", sa.String(length=20), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("asset_class", sa.String(length=20), nullable=False),
        sa.Column("sub_type", sa.String(length=20), nullable=True),
        sa.Column("exposure", sa.String(length=20), nullable=False),
        sa.Column("market", sa.String(length=10), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_securities")),
        sa.UniqueConstraint("symbol", name=op.f("uq_securities_symbol")),
    )

    # 2. prices
    op.create_table(
        "prices",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("price_date", sa.Date(), nullable=False),
        sa.Column("close_price", sa.Numeric(precision=18, scale=6), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_prices_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_prices")),
        sa.UniqueConstraint(
            "security_id", "price_date", name="uq_prices_security_price_date"
        ),
    )

    # 3. exchange_rates
    op.create_table(
        "exchange_rates",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("rate_date", sa.Date(), nullable=False),
        sa.Column("usd_jpy", sa.Numeric(precision=10, scale=4), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exchange_rates")),
        sa.UniqueConstraint("rate_date", name=op.f("uq_exchange_rates_rate_date")),
    )

    # 4. market_indices
    op.create_table(
        "market_indices",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("index_date", sa.Date(), nullable=False),
        sa.Column("index_code", sa.String(length=20), nullable=False),
        sa.Column("index_name", sa.String(length=100), nullable=False),
        sa.Column("close_value", sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_market_indices")),
        sa.UniqueConstraint(
            "index_date", "index_code", name="uq_market_indices_date_code"
        ),
    )

    # 5. app_settings
    op.create_table(
        "app_settings",
        sa.Column("key", sa.String(length=50), nullable=False),
        sa.Column("value", sa.String(length=200), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_app_settings")),
    )

    # Seed app_settings
    app_settings_table = sa.table(
        "app_settings",
        sa.column("key", sa.String),
        sa.column("value", sa.String),
        sa.column("updated_at", sa.DateTime),
    )
    op.bulk_insert(
        app_settings_table,
        [
            {
                "key": "jp_dividend_tax_rate",
                "value": "0.20315",
                "updated_at": datetime.now(timezone.utc),
            },
            {
                "key": "us_withholding_tax_rate",
                "value": "0.10",
                "updated_at": datetime.now(timezone.utc),
            },
            {
                "key": "jp_capital_gains_tax_rate",
                "value": "0.20315",
                "updated_at": datetime.now(timezone.utc),
            },
        ],
    )


def downgrade() -> None:
    op.drop_table("app_settings")
    op.drop_table("market_indices")
    op.drop_table("exchange_rates")
    op.drop_table("prices")
    op.drop_table("securities")
