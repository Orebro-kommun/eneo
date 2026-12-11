from fastapi import HTTPException, status

from eneo.feature_flag.feature_flag_service import FeatureFlagService
from eneo.main.config import get_settings
from eneo.onboarding.onboarding_models import (
    ONBOARDING_VERSION,
    OnboardingAnswers,
    OnboardingLevel,
    OnboardingStatePublic,
    level_for,
)
from eneo.onboarding.onboarding_repo import OnboardingRepository
from eneo.roles.permissions import Permission
from eneo.users.user import UserInDB

FEATURE_FLAG = "onboarding_enabled"

# What everyone gets while the flag is off, and what admins always get:
# no questions and every feature, as before onboarding existed.
NO_ONBOARDING = OnboardingStatePublic(required=False, level=OnboardingLevel.ADVANCED)


class OnboardingService:
    def __init__(
        self,
        user: UserInDB,
        repo: OnboardingRepository,
        feature_flag_service: FeatureFlagService,
    ) -> None:
        super().__init__()
        self.user = user
        self.repo = repo
        self.feature_flag_service = feature_flag_service

    async def get_state(self) -> OnboardingStatePublic:
        if self._is_admin() or not await self._is_enabled():
            return NO_ONBOARDING
        row = await self.repo.get(self.user.id)
        if row is None:
            return OnboardingStatePublic(required=True, level=None)
        # A raised version asks again; the old level applies until then.
        return OnboardingStatePublic(
            required=row.onboarding_version < ONBOARDING_VERSION,
            level=OnboardingLevel(row.level),
        )

    async def submit_answers(self, answers: OnboardingAnswers) -> OnboardingStatePublic:
        return await self._complete(level_for(answers))

    async def skip(self) -> OnboardingStatePublic:
        """Leaving the questions gives the standard level and counts as done."""
        return await self._complete(OnboardingLevel.STANDARD)

    async def change_level(self, level: OnboardingLevel) -> OnboardingStatePublic:
        """The user's own choice in settings. Before the questions have been
        answered it replaces them, so it also counts as done."""
        await self._require_enabled()
        if self._is_admin():
            return NO_ONBOARDING
        row = await self.repo.get(self.user.id)
        if row is not None and row.onboarding_version >= ONBOARDING_VERSION:
            await self.repo.change_level(self.user.id, level)
        else:
            await self.repo.complete(self.user.id, level, ONBOARDING_VERSION)
        return OnboardingStatePublic(required=False, level=level)

    async def reset_state(self) -> OnboardingStatePublic:
        """Developer convenience: forget the current user's onboarding so the
        questions come back. Only in development."""
        if not get_settings().is_development:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "developer_tools_disabled",
                    "message": "Developer tools are only available in development.",
                },
            )
        await self.repo.delete(self.user.id)
        return await self.get_state()

    async def _complete(self, level: OnboardingLevel) -> OnboardingStatePublic:
        await self._require_enabled()
        if self._is_admin():
            return NO_ONBOARDING
        await self.repo.complete(self.user.id, level, ONBOARDING_VERSION)
        return OnboardingStatePublic(required=False, level=level)

    def _is_admin(self) -> bool:
        return Permission.ADMIN in self.user.permissions

    async def _is_enabled(self) -> bool:
        return await self.feature_flag_service.check_is_feature_enabled(
            feature_name=FEATURE_FLAG, tenant_id=self.user.tenant_id
        )

    async def _require_enabled(self) -> None:
        if not await self._is_enabled():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "onboarding_disabled",
                    "message": "Onboarding is not enabled for this organisation.",
                },
            )
