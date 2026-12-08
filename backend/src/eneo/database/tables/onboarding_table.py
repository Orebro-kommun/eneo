from datetime import datetime
from uuid import UUID

from sqlalchemy import TIMESTAMP, CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from eneo.database.tables.base_class import BaseWithTableName, TimestampMixin


class OnboardingState(TimestampMixin, BaseWithTableName):
    """Per-user onboarding result: one row per user, written when the user
    finishes or skips the questions.

    Only the resulting level is stored, never the individual answers. No row
    means the user has not completed onboarding; admins never get a row,
    since they always use the advanced level.
    """

    __table_args__ = (
        CheckConstraint(
            "level IN ('standard', 'advanced')", name="ck_onboarding_state_level"
        ),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    level: Mapped[str] = mapped_column(String(16), nullable=False)
    onboarding_version: Mapped[int] = mapped_column(Integer, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False
    )
