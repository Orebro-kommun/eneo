"""The provider scope round-trips, and a downgrade never deletes a provider
message: it refuses while one exists."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from testcontainers.postgres import PostgresContainer

from alembic import command
from alembic.config import Config

pytestmark = [pytest.mark.integration, pytest.mark.migration_isolation]

_REVISION = "202612150900"
_PREVIOUS_REVISION = "202611301000"


@pytest.fixture(scope="session", autouse=True)
def override_settings_for_session() -> Generator[None, None, None]:
    yield


@pytest.fixture(autouse=True)
def cleanup_database() -> Generator[None, None, None]:
    yield


@pytest.fixture(autouse=True)
def seed_default_models() -> Generator[None, None, None]:
    yield


@pytest.fixture(autouse=True)
def encryption_service() -> Generator[None, None, None]:
    yield


def _alembic_config(database_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parents[3]
    config = Config(str(backend_dir / "alembic.ini"))
    config.set_main_option("script_location", str(backend_dir / "alembic"))
    config.set_main_option("sqlalchemy.url", database_url)
    return config


@pytest.fixture(scope="module")
def migration_database() -> Generator[tuple[str, Config], None, None]:
    postgres = PostgresContainer(
        image="pgvector/pgvector:pg16",
        username="ops_msg_provider",
        password="ops_msg_provider_password",
        dbname="ops_msg_provider",
    )
    with postgres:
        database_url = postgres.get_connection_url()
        yield database_url, _alembic_config(database_url)


def _execute(database_url: str, sql: str, **params: object) -> list[tuple]:
    engine = create_engine(database_url)
    try:
        with engine.begin() as connection:
            result = connection.execute(text(sql), params)
            return list(result.all()) if result.returns_rows else []
    finally:
        engine.dispose()


def _columns(database_url: str) -> set[str]:
    rows = _execute(
        database_url,
        "SELECT column_name FROM information_schema.columns"
        " WHERE table_name = 'operational_messages'",
    )
    return {row[0] for row in rows}


def test_downgrade_refuses_while_provider_messages_exist(
    migration_database: tuple[str, Config],
) -> None:
    database_url, config = migration_database

    command.upgrade(config, _REVISION)
    assert "provider_id" in _columns(database_url)

    [(tenant_id,)] = _execute(
        database_url,
        "INSERT INTO tenants (id, name, quota_limit, state)"
        " VALUES (gen_random_uuid(), 'ops-msg-provider', 1000000, 'active')"
        " RETURNING id",
    )
    [(provider_id,)] = _execute(
        database_url,
        "INSERT INTO model_providers (tenant_id, name, provider_type, credentials)"
        " VALUES (:tenant_id, 'Azure', 'azure', '{}'::jsonb) RETURNING id",
        tenant_id=tenant_id,
    )
    [(message_id,)] = _execute(
        database_url,
        "INSERT INTO operational_messages"
        " (tenant_id, message, severity, starts_at, scope_type, provider_id)"
        " VALUES (:tenant_id, 'Azure is down', 'warning', now(), 'provider',"
        " :provider_id) RETURNING id",
        tenant_id=tenant_id,
        provider_id=provider_id,
    )

    with pytest.raises(RuntimeError, match="1 message\\(s\\) target a model provider"):
        command.downgrade(config, _PREVIOUS_REVISION)

    # Nothing changed: the message and the schema that holds it are intact.
    assert "provider_id" in _columns(database_url)
    assert _execute(
        database_url,
        "SELECT message, severity, scope_type FROM operational_messages WHERE id = :id",
        id=message_id,
    ) == [("Azure is down", "warning", "provider")]

    # Once the operator has dealt with it, the downgrade goes through.
    _execute(
        database_url, "DELETE FROM operational_messages WHERE id = :id", id=message_id
    )
    command.downgrade(config, _PREVIOUS_REVISION)
    assert "provider_id" not in _columns(database_url)
