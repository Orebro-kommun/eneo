"""A personal space's floor is its owner's level, whoever loads the space."""

from __future__ import annotations

from uuid import uuid4

import pytest
import sqlalchemy as sa

from eneo.database.tables.security_classifications_table import SecurityClassification
from eneo.database.tables.tenant_table import Tenants
from eneo.database.tables.user_groups_table import UserGroups
from eneo.database.tables.users_table import usergroups_users_table
from eneo.main.models import ModelId
from eneo.roles.role import RoleCreate
from eneo.users.user import UserAdd, UserState

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.fixture
async def other_user(db_container, admin_user):
    """A second user without groups, so it works at the default level."""
    async with db_container() as container:
        role = await container.role_repo().create_role(
            RoleCreate(
                name=f"non-admin-{uuid4().hex[:8]}",
                permissions=[],
                tenant_id=admin_user.tenant_id,
            )
        )
        return await container.user_repo().add(
            UserAdd(
                email=f"other-{uuid4().hex[:8]}@example.com",
                username=f"other_{uuid4().hex[:8]}",
                state=UserState.ACTIVE,
                tenant_id=admin_user.tenant_id,
                roles=[ModelId(id=role.id)],
            )
        )


async def test_another_caller_gets_the_owners_floor(
    db_container, admin_user, other_user
):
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
        default_level, owner_level = levels
        group = UserGroups(
            name=f"g-{uuid4().hex[:6]}",
            tenant_id=admin_user.tenant_id,
            security_classification_id=owner_level,
        )
        session.add(group)
        await session.flush()
        await session.execute(
            sa.insert(usergroups_users_table).values(
                user_id=admin_user.id, user_group_id=group.id
            )
        )
        await session.execute(
            sa.update(Tenants)
            .where(Tenants.id == admin_user.tenant_id)
            .values(
                security_enabled=True,
                default_user_security_classification_id=default_level,
            )
        )

    async with db_container(user=admin_user) as container:
        await container.space_service().create_personal_space()
    async with db_container() as container:
        caller = await container.user_repo().get_user_by_id(other_user.id)
    async with db_container(user=caller) as container:
        space = await container.space_repo().get_personal_space(admin_user.id)

    assert space is not None
    assert space.security_classification is not None
    assert space.security_classification.id == owner_level
