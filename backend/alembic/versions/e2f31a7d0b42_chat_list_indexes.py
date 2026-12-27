"""Support cursor pagination and latest-message previews."""

from alembic import op

revision = "e2f31a7d0b42"
down_revision = "d5c81a44e612"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_conversation_user_cursor", "user_conversation", ["user_id", "created_at", "conversation_id"], schema="app")
    op.create_index("ix_message_conversation_latest", "conversation_message", ["user_conversation_id", "created_at", "id"], schema="app")


def downgrade() -> None:
    op.drop_index("ix_message_conversation_latest", table_name="conversation_message", schema="app")
    op.drop_index("ix_conversation_user_cursor", table_name="user_conversation", schema="app")
