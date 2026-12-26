"""Record the provider and native vector size used for each file."""

from alembic import op
import sqlalchemy as sa

revision = "d4b36c81e7a2"
down_revision = "c6e4a9b22f31"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_file", sa.Column("embedding_provider", sa.String(length=32), nullable=True), schema="app")
    op.add_column("user_file", sa.Column("embedding_dimensions", sa.Integer(), nullable=True), schema="app")


def downgrade() -> None:
    op.drop_column("user_file", "embedding_dimensions", schema="app")
    op.drop_column("user_file", "embedding_provider", schema="app")
