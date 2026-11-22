"""A stored model below the owner's security level is replaced on the personal
default assistant, and refused with the reason on any other personal assistant."""

from __future__ import annotations

from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa

from eneo.database.tables.ai_models_table import EmbeddingModels
from eneo.database.tables.app_table import Apps
from eneo.database.tables.assistant_table import Assistants
from eneo.database.tables.security_classifications_table import SecurityClassification
from eneo.database.tables.tenant_table import Tenants
from eneo.main.exceptions import ErrorCodes


@pytest.fixture
async def admin_headers(db_container, patch_auth_service_jwt, admin_user):
    async with db_container() as container:
        token = container.auth_service().create_access_token_for_user(admin_user)
        return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def models(db_container, admin_user, completion_model_factory):
    """A model at level 1 and one at level 2; the tenant's default level is 2."""
    async with db_container() as container:
        session = container.session()
        levels = []
        for level in (1, 2):
            row = SecurityClassification(
                name=f"level-{level}-{uuid4().hex[:6]}",
                security_level=level,
                tenant_id=admin_user.tenant_id,
            )
            session.add(row)
            await session.flush()
            levels.append(row.id)
        low = await completion_model_factory(
            session, "low", security_classification_id=levels[0]
        )
        high = await completion_model_factory(
            session, "high", security_classification_id=levels[1]
        )
        await session.execute(
            sa.update(Tenants)
            .where(Tenants.id == admin_user.tenant_id)
            .values(
                security_enabled=True,
                default_user_security_classification_id=levels[1],
            )
        )
        return {"low": low.id, "high": high.id}


async def _store_model(db_container, assistant_id: UUID, model_id: UUID) -> None:
    async with db_container() as container:
        await container.session().execute(
            sa.update(Assistants)
            .where(Assistants.id == assistant_id)
            .values(completion_model_id=model_id)
        )


async def _default_assistant_id(db_container) -> UUID:
    async with db_container() as container:
        space = await container.space_init_service().get_personal_space()
        assert space.default_assistant is not None
        return space.default_assistant.id


@pytest.mark.integration
@pytest.mark.asyncio
async def test_the_default_assistant_is_moved_off_a_model_below_the_level(
    db_container, admin_user, models
):
    assistant_id = await _default_assistant_id(db_container)
    await _store_model(db_container, assistant_id, models["low"])

    async with db_container() as container:
        space = await container.space_init_service().get_personal_space()
        assistant = space.default_assistant
        assert assistant is not None
        assert assistant.completion_model is not None
        assert assistant.completion_model.id == models["high"]

        row = await container.session().get(Assistants, assistant_id)
        assert row is not None
        assert row.completion_model_id == models["high"]


@pytest.mark.integration
@pytest.mark.asyncio
async def test_the_default_assistant_keeps_a_model_that_meets_the_level(
    db_container, admin_user, models
):
    assistant_id = await _default_assistant_id(db_container)
    await _store_model(db_container, assistant_id, models["high"])

    async with db_container() as container:
        space = await container.space_init_service().get_personal_space()
        assert space.default_assistant is not None
        assert space.default_assistant.completion_model is not None
        assert space.default_assistant.completion_model.id == models["high"]


@pytest.mark.integration
@pytest.mark.asyncio
async def test_asking_a_personal_assistant_below_the_level_says_why(
    client, admin_headers, db_container, admin_user, models
):
    personal = await client.get("/api/v1/spaces/type/personal/", headers=admin_headers)
    assert personal.status_code == 200, personal.text
    created = await client.post(
        f"/api/v1/spaces/{personal.json()['id']}/applications/assistants/",
        headers=admin_headers,
        json={"name": f"a-{uuid4().hex[:6]}"},
    )
    assert created.status_code == 201, created.text
    assistant_id = UUID(created.json()["id"])
    await _store_model(db_container, assistant_id, models["low"])

    response = await client.post(
        f"/api/v1/assistants/{assistant_id}/sessions/",
        headers=admin_headers,
        json={"question": "hello"},
    )

    assert response.status_code == 400, response.text
    assert (
        response.json()["eneo_error_code"]
        == ErrorCodes.SECURITY_CLASSIFICATION_MISMATCH
    )
    assert response.json()["code"] == "model_below_user_security_level"


@pytest.mark.integration
@pytest.mark.asyncio
async def test_a_new_personal_app_does_not_fall_back_to_a_model_below_the_level(
    client, admin_headers, db_container, models, transcription_model_factory
):
    # No transcription model meets the level, so the organisation's default is
    # the only one left to fall back to.
    async with db_container() as container:
        await transcription_model_factory(container.session(), "transcribe")
    personal = await client.get("/api/v1/spaces/type/personal/", headers=admin_headers)
    space_id = personal.json()["id"]

    response = await client.post(
        f"/api/v1/spaces/{space_id}/applications/apps/",
        headers=admin_headers,
        json={"name": "app"},
    )

    assert response.status_code == 400, response.text
    assert (
        response.json()["eneo_error_code"]
        == ErrorCodes.SECURITY_CLASSIFICATION_MISMATCH
    )
    async with db_container() as container:
        stored = await container.session().scalar(
            sa.select(sa.func.count())
            .select_from(Apps)
            .where(Apps.space_id == UUID(space_id))
        )
    assert stored == 0


async def _level(db_container, admin_user) -> UUID:
    async with db_container() as container:
        return await container.session().scalar(
            sa.select(Tenants.default_user_security_classification_id).where(
                Tenants.id == admin_user.tenant_id
            )
        )


async def _create_collection(client, admin_headers):
    personal = await client.get("/api/v1/spaces/type/personal/", headers=admin_headers)
    return await client.post(
        f"/api/v1/spaces/{personal.json()['id']}/knowledge/groups/",
        headers=admin_headers,
        json={"name": "documents"},
    )


async def _usable_embedding_model(
    db_container, admin_user, embedding_model_factory, name, level=None
):
    """The id of an embedding model the organisation can use."""
    async with db_container() as container:
        session = container.session()
        provider_id = await session.scalar(
            sa.select(EmbeddingModels.provider_id).where(
                EmbeddingModels.tenant_id == admin_user.tenant_id,
                EmbeddingModels.provider_id.is_not(None),
            )
        )
        model = await embedding_model_factory(
            session,
            name,
            tenant_id=admin_user.tenant_id,
            provider_id=provider_id,
            is_enabled=True,
            security_classification_id=level,
        )
        return model.id


@pytest.mark.integration
@pytest.mark.asyncio
async def test_a_new_personal_collection_gets_an_embedding_model_that_meets_the_level(
    client, admin_headers, db_container, admin_user, models, embedding_model_factory
):
    meets = await _usable_embedding_model(
        db_container,
        admin_user,
        embedding_model_factory,
        "meets",
        await _level(db_container, admin_user),
    )
    # The organisation's newest embedding model has no classification.
    await _usable_embedding_model(
        db_container, admin_user, embedding_model_factory, "newest"
    )

    response = await _create_collection(client, admin_headers)

    assert response.status_code == 201, response.text
    assert response.json()["embedding_model"]["id"] == str(meets)


@pytest.mark.integration
@pytest.mark.asyncio
async def test_a_new_personal_collection_is_refused_when_no_embedding_model_meets_the_level(
    client, admin_headers, models
):
    # The tenant fixture's embedding model has no classification.
    response = await _create_collection(client, admin_headers)

    assert response.status_code == 400, response.text
    assert (
        response.json()["eneo_error_code"]
        == ErrorCodes.SECURITY_CLASSIFICATION_MISMATCH
    )
