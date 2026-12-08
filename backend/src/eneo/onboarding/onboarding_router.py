from typing import Annotated

from fastapi import APIRouter, Depends

from eneo.authentication.endpoint_access import (
    Authentication,
    Authorization,
    endpoint_access,
)
from eneo.main.container.container import Container
from eneo.onboarding.onboarding_models import (
    OnboardingAnswers,
    OnboardingLevelUpdate,
    OnboardingStatePublic,
)
from eneo.server.dependencies.container import get_container
from eneo.server.protocol import responses

router = APIRouter()

_REASON = "A user session may read or change only its own onboarding level."


@router.get(
    "/state/",
    response_model=OnboardingStatePublic,
    description=(
        "Whether the current user should be asked the onboarding questions, "
        "and which level (standard or advanced) applies."
    ),
    responses=responses.get_responses([403]),
)
@endpoint_access(
    authentication=Authentication.SESSION,
    authorization=Authorization.AUTHENTICATED,
    reason=_REASON,
)
async def get_onboarding_state(
    container: Annotated[Container, Depends(get_container(with_user=True))],
):
    return await container.onboarding_service().get_state()


@router.post(
    "/answers/",
    response_model=OnboardingStatePublic,
    description=(
        "Submit the two onboarding answers. The level is computed by the "
        "backend; admins always keep the advanced level and nothing is stored."
    ),
    responses=responses.get_responses([403, 404]),
)
@endpoint_access(
    authentication=Authentication.SESSION,
    authorization=Authorization.AUTHENTICATED,
    reason=_REASON,
)
async def submit_onboarding_answers(
    data: OnboardingAnswers,
    container: Annotated[Container, Depends(get_container(with_user=True))],
):
    return await container.onboarding_service().submit_answers(data)


@router.post(
    "/skip/",
    response_model=OnboardingStatePublic,
    description="Leave the onboarding questions: the standard level applies and onboarding counts as done.",
    responses=responses.get_responses([403, 404]),
)
@endpoint_access(
    authentication=Authentication.SESSION,
    authorization=Authorization.AUTHENTICATED,
    reason=_REASON,
)
async def skip_onboarding(
    container: Annotated[Container, Depends(get_container(with_user=True))],
):
    return await container.onboarding_service().skip()


@router.put(
    "/level/",
    response_model=OnboardingStatePublic,
    description=(
        "Change the current user's level from settings. Before the questions "
        "have been answered, this counts as completing onboarding."
    ),
    responses=responses.get_responses([403, 404]),
)
@endpoint_access(
    authentication=Authentication.SESSION,
    authorization=Authorization.AUTHENTICATED,
    reason=_REASON,
)
async def change_onboarding_level(
    data: OnboardingLevelUpdate,
    container: Annotated[Container, Depends(get_container(with_user=True))],
):
    return await container.onboarding_service().change_level(data.level)


@router.delete(
    "/state/",
    response_model=OnboardingStatePublic,
    description="Development only: forget the current user's onboarding so the questions return.",
    responses=responses.get_responses([403, 404]),
)
@endpoint_access(
    authentication=Authentication.SESSION,
    authorization=Authorization.AUTHENTICATED,
    reason=_REASON,
)
async def reset_onboarding_state(
    container: Annotated[Container, Depends(get_container(with_user=True))],
):
    return await container.onboarding_service().reset_state()
