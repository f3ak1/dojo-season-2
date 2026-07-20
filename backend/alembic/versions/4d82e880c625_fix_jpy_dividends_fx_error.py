"""fix_jpy_dividends_fx_error

Revision ID: 4d82e880c625
Revises: 7a120cf1cfd9
Create Date: 2026-06-16 15:45:22.552885

"""

from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "4d82e880c625"
down_revision: Union[str, Sequence[str], None] = "7a120cf1cfd9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        "UPDATE dividends "
        "SET amount_after_tax_jpy = amount_after_tax_local, fx_rate = NULL "
        "WHERE security_id IN (SELECT id FROM securities WHERE currency = 'JPY')"
    )


def downgrade() -> None:
    """Downgrade schema."""
    pass
