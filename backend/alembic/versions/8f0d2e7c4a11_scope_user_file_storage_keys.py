"""scope user file storage keys by owner

Revision ID: 8f0d2e7c4a11
Revises: 7d08b2db318b
"""

from alembic import op

revision = "8f0d2e7c4a11"
down_revision = "7d08b2db318b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = 'app.user_file'::regclass
                  AND conname = 'user_file_storage_key_key'
            ) THEN
                ALTER TABLE app.user_file DROP CONSTRAINT user_file_storage_key_key;
            END IF;
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = 'app.user_file'::regclass
                  AND conname = 'uq_user_file_user_id_storage_key'
            ) THEN
                ALTER TABLE app.user_file
                    ADD CONSTRAINT uq_user_file_user_id_storage_key
                    UNIQUE (user_id, storage_key);
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = 'app.user_file'::regclass
                  AND conname = 'uq_user_file_user_id_storage_key'
            ) THEN
                ALTER TABLE app.user_file
                    DROP CONSTRAINT uq_user_file_user_id_storage_key;
            END IF;
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = 'app.user_file'::regclass
                  AND conname = 'user_file_storage_key_key'
            ) THEN
                ALTER TABLE app.user_file
                    ADD CONSTRAINT user_file_storage_key_key
                    UNIQUE (storage_key);
            END IF;
        END $$;
        """
    )
