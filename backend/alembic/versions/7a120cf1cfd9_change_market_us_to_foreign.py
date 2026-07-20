"""change_market_us_to_foreign

Revision ID: 7a120cf1cfd9
Revises: 8ec03cbbb4f4
Create Date: 2026-06-16 15:14:30.288690

"""

from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "7a120cf1cfd9"
down_revision: Union[str, Sequence[str], None] = "8ec03cbbb4f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("UPDATE securities SET market = 'foreign' WHERE market = 'US'")


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("UPDATE securities SET market = 'US' WHERE market = 'foreign'")
