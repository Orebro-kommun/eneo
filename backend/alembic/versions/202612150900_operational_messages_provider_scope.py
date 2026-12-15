"""Let an operational message target a model provider.

Revision ID: 202612150900
Revises: 202611301000
Adds a nullable provider_id column and widens the scope check to allow
scope_type 'provider'. No existing row changes: every stored message keeps
provider_id null, which the widened check requires of the other scopes.
Downgrade refuses while provider messages exist: the older schema cannot hold
them, and deleting an outage notice is the operator's decision, not a rollback's.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "202612150900"
down_revision: str = "202611301000"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "operational_messages"
_CHECK = "ck_operational_messages_scope"

_FOUR_SCOPES = (
    "(scope_type = 'organisation' AND space_id IS NULL"
    " AND assistant_id IS NULL AND completion_model_id IS NULL)"
    " OR (scope_type = 'space' AND space_id IS NOT NULL"
    " AND assistant_id IS NULL AND completion_model_id IS NULL)"
    " OR (scope_type = 'assistant' AND assistant_id IS NOT NULL"
    " AND space_id IS NULL AND completion_model_id IS NULL)"
    " OR (scope_type = 'model' AND completion_model_id IS NOT NULL"
    " AND space_id IS NULL AND assistant_id IS NULL)"
)

_FIVE_SCOPES = (
    "(scope_type = 'organisation' AND space_id IS NULL"
    " AND assistant_id IS NULL AND completion_model_id IS NULL"
    " AND provider_id IS NULL)"
    " OR (scope_type = 'space' AND space_id IS NOT NULL"
    " AND assistant_id IS NULL AND completion_model_id IS NULL"
    " AND provider_id IS NULL)"
    " OR (scope_type = 'assistant' AND assistant_id IS NOT NULL"
    " AND space_id IS NULL AND completion_model_id IS NULL"
    " AND provider_id IS NULL)"
    " OR (scope_type = 'model' AND completion_model_id IS NOT NULL"
    " AND space_id IS NULL AND assistant_id IS NULL"
    " AND provider_id IS NULL)"
    " OR (scope_type = 'provider' AND provider_id IS NOT NULL"
    " AND space_id IS NULL AND assistant_id IS NULL"
    " AND completion_model_id IS NULL)"
)


def upgrade() -> None:
    op.add_column(
        _TABLE,
        sa.Column(
            "provider_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("model_providers.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.create_index(f"ix_{_TABLE}_provider_id", _TABLE, ["provider_id"])
    op.drop_constraint(_CHECK, _TABLE, type_="check")
    op.create_check_constraint(_CHECK, _TABLE, _FIVE_SCOPES)


def downgrade() -> None:
    # Hold off new provider messages until the schema no longer allows them.
    op.execute(f"LOCK TABLE {_TABLE} IN ACCESS EXCLUSIVE MODE")
    provider_count = int(
        op.get_bind()
        .execute(
            sa.text(f"SELECT count(*) FROM {_TABLE} WHERE scope_type = 'provider'")
        )
        .scalar_one()
    )
    if provider_count:
        raise RuntimeError(
            "Cannot downgrade operational messages while "
            f"{provider_count} message(s) target a model provider. Retarget or "
            "delete them (keep a copy if they matter) before retrying."
        )
    op.drop_constraint(_CHECK, _TABLE, type_="check")
    op.drop_index(f"ix_{_TABLE}_provider_id", _TABLE)
    op.drop_column(_TABLE, "provider_id")
    op.create_check_constraint(_CHECK, _TABLE, _FOUR_SCOPES)
