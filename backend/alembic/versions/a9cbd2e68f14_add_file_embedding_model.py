"""Store the embedding model used when a file is submitted for ingestion."""

from alembic import op
import sqlalchemy as sa

revision = "a9cbd2e68f14"
down_revision = "8f0d2e7c4a11"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_file", sa.Column("embedding_model", sa.String(length=255), nullable=True), schema="app")


def downgrade() -> None:
    op.drop_column("user_file", "embedding_model", schema="app")
