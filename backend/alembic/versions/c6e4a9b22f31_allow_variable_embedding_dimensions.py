"""Allow embeddings from models with different vector dimensions."""

from alembic import op
from pgvector.sqlalchemy import Vector

revision = "c6e4a9b22f31"
down_revision = "a9cbd2e68f14"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "file_chunk",
        "embedding",
        existing_type=Vector(1536),
        type_=Vector(),
        existing_nullable=False,
        postgresql_using="embedding::vector",
        schema="app",
    )


def downgrade() -> None:
    op.alter_column(
        "file_chunk",
        "embedding",
        existing_type=Vector(),
        type_=Vector(1536),
        existing_nullable=False,
        postgresql_using="embedding::vector(1536)",
        schema="app",
    )
