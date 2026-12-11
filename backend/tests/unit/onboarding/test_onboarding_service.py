from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException

from eneo.onboarding.onboarding_models import (
    ONBOARDING_VERSION,
    OnboardingAnswers,
    OnboardingLevel,
)
from eneo.onboarding.onboarding_service import OnboardingService
from eneo.roles.permissions import Permission

STANDARD = OnboardingLevel.STANDARD
ADVANCED = OnboardingLevel.ADVANCED


class FakeRepo:
    """Keeps rows in memory and records every write."""

    def __init__(self, row=None):
        self.row = row
        self.writes: list[tuple] = []

    async def get(self, user_id):
        return self.row

    async def complete(self, user_id, level, version):
        self.writes.append(("complete", level, version))
        self.row = SimpleNamespace(level=level.value, onboarding_version=version)

    async def change_level(self, user_id, level):
        self.writes.append(("change_level", level))
        self.row.level = level.value

    async def delete(self, user_id):
        self.writes.append(("delete",))
        self.row = None


class FakeFlags:
    def __init__(self, enabled: bool):
        self.enabled = enabled

    async def check_is_feature_enabled(self, feature_name, tenant_id=None):
        assert feature_name == "onboarding_enabled"
        return self.enabled


def make_service(*, enabled=True, admin=False, row=None):
    user = SimpleNamespace(
        id=uuid4(),
        tenant_id=uuid4(),
        permissions={Permission.ADMIN} if admin else set(),
    )
    repo = FakeRepo(row)
    return OnboardingService(
        user=user, repo=repo, feature_flag_service=FakeFlags(enabled)
    ), repo


def stored(level: OnboardingLevel, version: int = ONBOARDING_VERSION):
    return SimpleNamespace(level=level.value, onboarding_version=version)


ANSWERS_ADVANCED = OnboardingAnswers(
    work_preference="explore", ai_experience="regularly"
)
ANSWERS_STANDARD = OnboardingAnswers(work_preference="guided", ai_experience="never")


# --- GET /state/ -------------------------------------------------------------


@pytest.mark.parametrize(
    ("enabled", "admin", "row", "required", "level"),
    [
        (False, False, None, False, ADVANCED),
        (False, False, stored(STANDARD), False, ADVANCED),
        (True, True, None, False, ADVANCED),
        (True, False, None, True, None),
        (True, False, stored(STANDARD), False, STANDARD),
        (True, False, stored(ADVANCED), False, ADVANCED),
        (True, False, stored(STANDARD, ONBOARDING_VERSION - 1), True, STANDARD),
    ],
    ids=[
        "flag off",
        "flag off keeps a stored level unused",
        "admin",
        "not answered yet",
        "completed standard",
        "completed advanced",
        "completed an older version",
    ],
)
async def test_state(enabled, admin, row, required, level):
    service, _ = make_service(enabled=enabled, admin=admin, row=row)
    state = await service.get_state()
    assert (state.required, state.level) == (required, level)


# --- Flag off: nothing can be stored -----------------------------------------


@pytest.mark.parametrize(
    "call",
    [
        lambda s: s.submit_answers(ANSWERS_ADVANCED),
        lambda s: s.skip(),
        lambda s: s.change_level(ADVANCED),
    ],
    ids=["answers", "skip", "level"],
)
async def test_writes_are_not_found_while_the_flag_is_off(call):
    service, repo = make_service(enabled=False)
    with pytest.raises(HTTPException) as error:
        await call(service)
    assert error.value.status_code == 404
    assert error.value.detail["code"] == "onboarding_disabled"
    assert repo.writes == []


# --- Admins: accepted, advanced, nothing stored ------------------------------


@pytest.mark.parametrize(
    "call",
    [
        lambda s: s.submit_answers(ANSWERS_STANDARD),
        lambda s: s.skip(),
        lambda s: s.change_level(STANDARD),
    ],
    ids=["answers", "skip", "level"],
)
async def test_admins_stay_advanced_and_nothing_is_stored(call):
    service, repo = make_service(admin=True)
    state = await call(service)
    assert (state.required, state.level) == (False, ADVANCED)
    assert repo.writes == []


# --- Answers and skip --------------------------------------------------------


async def test_answers_store_the_computed_level():
    service, repo = make_service()
    state = await service.submit_answers(ANSWERS_ADVANCED)
    assert (state.required, state.level) == (False, ADVANCED)
    assert repo.writes == [("complete", ADVANCED, ONBOARDING_VERSION)]
    assert (await service.get_state()).required is False


async def test_skipping_stores_standard_and_counts_as_done():
    service, repo = make_service()
    state = await service.skip()
    assert (state.required, state.level) == (False, STANDARD)
    assert repo.writes == [("complete", STANDARD, ONBOARDING_VERSION)]


# --- Changing level in settings ----------------------------------------------


async def test_choosing_a_level_before_answering_counts_as_done():
    service, repo = make_service()
    state = await service.change_level(ADVANCED)
    assert (state.required, state.level) == (False, ADVANCED)
    assert repo.writes == [("complete", ADVANCED, ONBOARDING_VERSION)]


async def test_changing_level_after_onboarding_keeps_the_completion():
    service, repo = make_service(row=stored(STANDARD))
    await service.change_level(ADVANCED)
    assert repo.writes == [("change_level", ADVANCED)]


async def test_changing_level_on_an_older_version_completes_the_current_one():
    service, repo = make_service(row=stored(STANDARD, ONBOARDING_VERSION - 1))
    await service.change_level(ADVANCED)
    assert repo.writes == [("complete", ADVANCED, ONBOARDING_VERSION)]


# --- Development reset -------------------------------------------------------


async def test_reset_is_not_found_outside_development():
    service, repo = make_service(row=stored(STANDARD))
    with patch(
        "eneo.onboarding.onboarding_service.get_settings",
        return_value=SimpleNamespace(is_development=False),
    ):
        with pytest.raises(HTTPException) as error:
            await service.reset_state()
    assert error.value.status_code == 404
    assert repo.writes == []


async def test_reset_in_development_asks_the_questions_again():
    service, repo = make_service(row=stored(STANDARD))
    with patch(
        "eneo.onboarding.onboarding_service.get_settings",
        return_value=SimpleNamespace(is_development=True),
    ):
        state = await service.reset_state()
    assert (state.required, state.level) == (True, None)
    assert repo.writes == [("delete",)]
