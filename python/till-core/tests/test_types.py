"""The types that mypy gives the module that `till gen` writes.

mypy reads `till_gen` from spec/vectors/codegen/expected/ (see `mypy_path` in pyproject.toml),
so `uv run mypy` checks the expected file in strict mode and each `assert_type` below. The test
also runs, on the same file loaded from its real path.
"""

from typing import TYPE_CHECKING, Any, Literal, assert_type, cast

import pytest

import till

from .vectors import load_expected_module

if TYPE_CHECKING:
    import till_gen


def test_the_attributes_have_the_types_of_the_manifest(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgres://db.internal/acme")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_1")
    monkeypatch.setenv("STRIPE_PUBLISHABLE_KEY", "pk_test_1")
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    env = cast("till_gen.Env", load_expected_module().env)

    assert_type(env.database_url, str)
    assert_type(env.database_url, till.Url)
    assert_type(env.stripe_secret_key, str)
    assert_type(env.stripe_publishable_key, str)
    assert_type(env.checkout_mode, Literal["hosted", "embedded"])
    assert_type(env.web_concurrency, int)
    assert_type(env.sample_rate, float)
    assert_type(env.maintenance, bool)
    assert_type(env.feature_limits, Any)
    assert_type(env.sentry_dsn, str | None)

    assert env.database_url.startswith("postgres:")
    assert env.web_concurrency + 1 == 3
    assert env.sentry_dsn is None
