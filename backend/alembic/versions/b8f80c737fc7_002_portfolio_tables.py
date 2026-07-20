"""002_portfolio_tables

Revision ID: b8f80c737fc7
Revises: 89752da5c4f7
Create Date: 2026-06-13 19:05:03.040526

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b8f80c737fc7"
down_revision: Union[str, Sequence[str], None] = "89752da5c4f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from datetime import datetime, timezone


def upgrade() -> None:
    # 1. tags
    op.create_table(
        "tags",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("color", sa.String(length=7), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tags")),
        sa.UniqueConstraint("name", name=op.f("uq_tags_name")),
    )

    # 2. transactions
    op.create_table(
        "transactions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("trade_date", sa.Date(), nullable=False),
        sa.Column("trade_type", sa.String(length=4), nullable=False),
        sa.Column("quantity", sa.Numeric(precision=18, scale=6), nullable=False),
        sa.Column("price", sa.Numeric(precision=18, scale=6), nullable=False),
        sa.Column(
            "commission",
            sa.Numeric(precision=18, scale=6),
            nullable=False,
            server_default="0",
        ),
        sa.Column("fx_rate", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column(
            "account_type",
            sa.String(length=20),
            nullable=False,
            server_default="specific",
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_transactions_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_transactions")),
    )

    # 3. dividends
    op.create_table(
        "dividends",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("ex_date", sa.Date(), nullable=False),
        sa.Column("payment_date", sa.Date(), nullable=True),
        sa.Column(
            "amount_per_share", sa.Numeric(precision=18, scale=6), nullable=False
        ),
        sa.Column("quantity", sa.Numeric(precision=18, scale=6), nullable=False),
        sa.Column("fx_rate", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column(
            "account_type",
            sa.String(length=20),
            nullable=False,
            server_default="specific",
        ),
        sa.Column("jp_tax_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column(
            "us_withholding_rate", sa.Numeric(precision=5, scale=4), nullable=True
        ),
        sa.Column("is_received", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column(
            "amount_after_tax_jpy", sa.Numeric(precision=18, scale=6), nullable=False
        ),
        sa.Column(
            "amount_after_tax_local", sa.Numeric(precision=18, scale=6), nullable=False
        ),
        sa.Column(
            "source", sa.String(length=20), nullable=False, server_default="yahoo"
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_dividends_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dividends")),
        sa.UniqueConstraint(
            "security_id", "ex_date", "account_type", name="uq_dividends_sec_ex_acc"
        ),
    )

    # 4. transaction_tags
    op.create_table(
        "transaction_tags",
        sa.Column("transaction_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["tags.id"],
            name=op.f("fk_transaction_tags_tag_id_tags"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["transaction_id"],
            ["transactions.id"],
            name=op.f("fk_transaction_tags_transaction_id_transactions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "transaction_id", "tag_id", name=op.f("pk_transaction_tags")
        ),
    )

    # 5. dividend_tags
    op.create_table(
        "dividend_tags",
        sa.Column("dividend_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["dividend_id"],
            ["dividends.id"],
            name=op.f("fk_dividend_tags_dividend_id_dividends"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["tags.id"],
            name=op.f("fk_dividend_tags_tag_id_tags"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("dividend_id", "tag_id", name=op.f("pk_dividend_tags")),
    )

    # 6. corporate_actions
    op.create_table(
        "corporate_actions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("security_id", sa.Integer(), nullable=False),
        sa.Column("action_date", sa.Date(), nullable=False),
        sa.Column("action_type", sa.String(length=20), nullable=False),
        sa.Column("ratio", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column("new_security_id", sa.Integer(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), nullable=False, server_default="pending"
        ),
        sa.Column("applied_at", sa.DateTime(), nullable=True),
        sa.Column(
            "source", sa.String(length=20), nullable=False, server_default="yahoo"
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            default=lambda: datetime.now(timezone.utc),
        ),
        sa.ForeignKeyConstraint(
            ["new_security_id"],
            ["securities.id"],
            name=op.f("fk_corporate_actions_new_security_id_securities"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["security_id"],
            ["securities.id"],
            name=op.f("fk_corporate_actions_security_id_securities"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_corporate_actions")),
    )


def downgrade() -> None:
    op.drop_table("corporate_actions")
    op.drop_table("dividend_tags")
    op.drop_table("transaction_tags")
    op.drop_table("dividends")
    op.drop_table("transactions")
    op.drop_table("tags")
