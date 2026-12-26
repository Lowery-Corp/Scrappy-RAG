"""Record document chunk and token totals on each processed file."""

from alembic import op
import sqlalchemy as sa

revision = "d5c81a44e612"
down_revision = "d4b36c81e7a2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_file", sa.Column("chunk_count", sa.Integer(), nullable=True), schema="app")
    op.add_column("user_file", sa.Column("token_count", sa.Integer(), nullable=True), schema="app")


def downgrade() -> None:
    op.drop_column("user_file", "token_count", schema="app")
    op.drop_column("user_file", "chunk_count", schema="app")
