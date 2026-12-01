"""A personal service below its owner's level is refused with the reason."""

from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest

from eneo.main.exceptions import SecurityClassificationMismatchException
from eneo.services.service_service import ServiceService


async def test_the_refusal_names_the_security_level():
    space = MagicMock()
    space.can_use_service.return_value = False
    space.check_personal_level.side_effect = SecurityClassificationMismatchException()
    service = ServiceService(
        repo=AsyncMock(),
        space_repo=AsyncMock(),
        question_repo=AsyncMock(),
        group_service=AsyncMock(),
        user=MagicMock(),
        completion_model_crud_service=AsyncMock(),
        space_service=AsyncMock(),
        actor_manager=MagicMock(),
    )
    service.space_repo.get_space_by_service.return_value = space

    with pytest.raises(SecurityClassificationMismatchException):
        await service.get_runnable_service(uuid4())

    space.check_personal_level.assert_called_once_with(
        space.get_service.return_value.completion_model
    )


def _service_service(space: MagicMock) -> ServiceService:
    service = ServiceService(
        repo=AsyncMock(),
        space_repo=AsyncMock(),
        question_repo=AsyncMock(),
        group_service=AsyncMock(),
        user=MagicMock(),
        completion_model_crud_service=AsyncMock(),
        space_service=AsyncMock(),
        actor_manager=MagicMock(),
    )
    service.space_repo.get_space_by_service.return_value = space
    return service


async def test_knowledge_below_the_owners_level_is_refused_before_the_service_runs():
    space = MagicMock()
    space.is_personal.return_value = True
    space.can_use_knowledge.return_value = False

    with pytest.raises(SecurityClassificationMismatchException, match="knowledge"):
        await _service_service(space).get_runnable_service(uuid4())

    space.can_use_knowledge.assert_called_once_with(
        space.get_service.return_value.groups
    )


async def test_without_a_level_the_services_knowledge_is_not_checked():
    space = MagicMock(security_classification=None)
    space.is_personal.return_value = True

    await _service_service(space).get_runnable_service(uuid4())

    space.can_use_knowledge.assert_not_called()
