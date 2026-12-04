"""SPEC section 9.4: the module that `till gen` writes reads each key from env vars, typed."""

from collections.abc import Iterator
from types import ModuleType
from typing import Any

import pytest

from till import InvalidKeys, MissingKeys, TillEnv, keys_of

from .vectors import EXPECTED_MODULE, assert_same, load_expected_module, read

CASES = read("vectors/codegen/env.json")["cases"]


@pytest.fixture(scope="module")
def till_gen() -> ModuleType:
    return load_expected_module()


@pytest.fixture
def env(till_gen: ModuleType, monkeypatch: pytest.MonkeyPatch) -> Iterator[TillEnv]:
    env: TillEnv = till_gen.env
    for key in keys_of(env):
        monkeypatch.delenv(key.name, raising=False)
    monkeypatch.delenv("TILL_ENV", raising=False)
    yield env


def test_the_expected_module_is_the_file_in_spec() -> None:
    assert EXPECTED_MODULE.is_file()


def test_the_keys_are_in_manifest_order(env: TillEnv) -> None:
    assert [key.name for key in keys_of(env)] == [
        "DATABASE_URL",
        "STRIPE_SECRET_KEY",
        "STRIPE_PUBLISHABLE_KEY",
        "CHECKOUT_MODE",
        "WEB_CONCURRENCY",
        "SAMPLE_RATE",
        "MAINTENANCE",
        "FEATURE_LIMITS",
        "SENTRY_DSN",
    ]


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_env_vector(case: dict[str, Any], env: TillEnv, monkeypatch: pytest.MonkeyPatch) -> None:
    for name, value in case["env"].items():
        monkeypatch.setenv(name, value)

    report = env.report()
    assert [key.key for key in report.missing] == case["missing"]
    assert [{"key": key.key, "error": key.error} for key in report.invalid] == case["invalid"]

    keys = keys_of(env)
    for key in keys:
        if key.name in case["values"]:
            assert_same(getattr(env, key.attribute), case["values"][key.name])
        elif key.name in case["missing"]:
            with pytest.raises(MissingKeys):
                getattr(env, key.attribute)
        else:
            assert key.name in [item["key"] for item in case["invalid"]]
            with pytest.raises(MissingKeys if case["missing"] else InvalidKeys):
                getattr(env, key.attribute)

    # The values that have a value, and null for an optional key with none, in manifest order.
    names = [key.name for key in keys]
    assert list(case["values"]) == [name for name in names if name in case["values"]]
    assert report.present == tuple(
        name for name, value in case["values"].items() if value is not None
    )


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_env_vector_check(
    case: dict[str, Any], env: TillEnv, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name, value in case["env"].items():
        monkeypatch.setenv(name, value)
    if not case["missing"] and not case["invalid"]:
        assert env.check().ok
        return
    with pytest.raises(MissingKeys if case["missing"] else InvalidKeys) as info:
        env.check()
    text = str(info.value)
    for name in case["missing"]:
        assert name in text
    for item in case["invalid"]:
        assert f"{item['key']}  " in text
        assert item["error"] in text
    # The report never prints a value.
    for value in case["env"].values():
        if len(value) > 3:
            assert value not in text
