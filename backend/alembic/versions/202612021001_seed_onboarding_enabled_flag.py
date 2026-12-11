"""Seed onboarding_enabled feature flag

Revision ID: 202612021001
Revises: 202612021000
Create Date: 2026-12-02 10:01:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "202612021001"
down_revision: str | None = "202612021000"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Defaults OFF: Eneo serves several organisations, and nobody should be
    # sent through the questions by an upgrade. Organisations opt in via admin.
    op.execute("""
        INSERT INTO global_feature_flags (id, name, description, enabled, created_at, updated_at)
        VALUES (
            gen_random_uuid(),
            'onboarding_enabled',
            'Ask new users two questions and give them a standard or advanced level in web-next',
            false,
            now(),
            now()
        )
        ON CONFLICT (name) DO NOTHING
    """)


def downgrade() -> None:
    op.execute("DELETE FROM tenant_feature_flags WHERE name = 'onboarding_enabled'")
    op.execute("DELETE FROM global_feature_flags WHERE name = 'onboarding_enabled'")
