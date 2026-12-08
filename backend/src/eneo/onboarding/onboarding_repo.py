from datetime import datetime, timezone
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert as pg_insert

from eneo.database.database import AsyncSession
from eneo.database.tables.onboarding_table import OnboardingState
from eneo.onboarding.onboarding_models import OnboardingLevel


class OnboardingRepository:
    def __init__(self, session: AsyncSession) -> None:
        super().__init__()
        self.session = session

    async def get(self, user_id: UUID) -> OnboardingState | None:
        stmt = sa.select(OnboardingState).where(OnboardingState.user_id == user_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def complete(
        self, user_id: UUID, level: OnboardingLevel, version: int
    ) -> None:
        """Record a finished onboarding: insert the row, or overwrite an
        older one (for example after the onboarding version was raised)."""
        now = datetime.now(timezone.utc)
        stmt = (
            pg_insert(OnboardingState)
            .values(
                user_id=user_id,
                level=level.value,
                onboarding_version=version,
                completed_at=now,
            )
            .on_conflict_do_update(
                index_elements=[OnboardingState.user_id],
                set_={
                    "level": level.value,
                    "onboarding_version": version,
                    "completed_at": now,
                    "updated_at": sa.func.now(),
                },
            )
        )
        await self.session.execute(stmt)

    async def change_level(self, user_id: UUID, level: OnboardingLevel) -> None:
        """Switch the level of a completed onboarding; keeps when and in
        which version it was completed."""
        await self.session.execute(
            sa.update(OnboardingState)
            .where(OnboardingState.user_id == user_id)
            .values(level=level.value)
        )

    async def delete(self, user_id: UUID) -> None:
        await self.session.execute(
            sa.delete(OnboardingState).where(OnboardingState.user_id == user_id)
        )
