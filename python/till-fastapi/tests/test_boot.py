import asyncio
import logging
import os
import subprocess
import sys
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from till import TillError

from till_fastapi import TillConfigError, check_env, project_env, setup_till

from . import mailgun_gen, till_gen

ROOT = Path(__file__).resolve().parent.parent


def start(app: FastAPI) -> None:
    """Runs the start and the end of the lifespan of the app, as a server does."""

    async def run() -> None:
        async with app.router.lifespan_context(app):
            pass

    asyncio.run(run())


@pytest.fixture
def mailgun(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TILL_ENV_MODULE", "tests.mailgun_gen")
    monkeypatch.setenv("TILL_ENV", "production")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_1")


def test_the_env_comes_from_the_argument_or_the_till_env_module_env_var(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert project_env() is till_gen.env
    assert project_env("tests.mailgun_gen") is mailgun_gen.env
    monkeypatch.setenv("TILL_ENV_MODULE", "tests.mailgun_gen")
    assert project_env() is mailgun_gen.env


def test_the_error_is_a_till_error() -> None:
    assert issubclass(TillConfigError, TillError)


@pytest.mark.usefixtures("mailgun")
def test_the_check_logs_the_boot_line(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    with caplog.at_level(logging.INFO, logger="till_fastapi"):
        check_env()
    assert caplog.messages == ["Till: 4 keys present, types valid (production)"]


@pytest.mark.usefixtures("mailgun")
def test_a_missing_key_stops_the_boot_with_the_text_of_the_mock_up() -> None:
    with pytest.raises(TillConfigError) as info:
        check_env()
    assert str(info.value) == (
        "Till: 1 key is missing for production\n"
        "  MAILGUN_API_KEY  secret  str\n"
        "Run `till check -e production`."
    )
    assert info.value.__cause__ is None
    assert info.value.__suppress_context__


@pytest.mark.usefixtures("mailgun")
def test_the_report_has_each_missing_and_invalid_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("STRIPE_SECRET_KEY")
    monkeypatch.setenv("WEB_CONCURRENCY", "sk_live_in_the_wrong_var")
    with pytest.raises(TillConfigError) as info:
        check_env()
    assert str(info.value) == (
        "Till: 2 keys are missing, 1 key is not valid for production\n"
        "  STRIPE_SECRET_KEY  secret  str\n"
        "  MAILGUN_API_KEY    secret  str\n"
        "  WEB_CONCURRENCY    server  int  the value is not an integer\n"
        "Run `till check -e production`."
    )
    assert "sk_live" not in str(info.value)


@pytest.mark.usefixtures("mailgun")
def test_with_no_till_env_the_hint_has_no_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TILL_ENV")
    with pytest.raises(TillConfigError) as info:
        check_env()
    assert str(info.value).splitlines()[0] == "Till: 1 key is missing"
    assert str(info.value).splitlines()[-1] == "Run `till check`."


@pytest.mark.usefixtures("mailgun")
@pytest.mark.parametrize("value", ["1", "true", "yes", "on", "TRUE"])
def test_till_skip_check_skips_the_check(
    value: str, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("TILL_SKIP_CHECK", value)
    with caplog.at_level(logging.INFO, logger="till_fastapi"):
        check_env()
    assert caplog.messages == ["Till: TILL_SKIP_CHECK is set, so the env check did not run"]


@pytest.mark.usefixtures("mailgun")
@pytest.mark.parametrize("value", ["0", "", "no", "off", "maybe"])
def test_other_values_of_till_skip_check_do_not_skip(
    value: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TILL_SKIP_CHECK", value)
    with pytest.raises(TillConfigError):
        check_env()


def test_the_default_module_is_till_gen(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TILL_ENV_MODULE")
    with pytest.raises(TillConfigError) as info:
        check_env()
    assert str(info.value) == (
        "Till: cannot import the module till_gen. Run `till gen` to write it, "
        "or set TILL_ENV_MODULE to the module that `till gen` writes."
    )


def test_a_module_with_no_env_is_an_error() -> None:
    with pytest.raises(TillConfigError, match=r"the module tests\.conftest has no `env`"):
        check_env(module="tests.conftest")


def test_an_import_error_in_the_module_is_not_hidden() -> None:
    with pytest.raises(ModuleNotFoundError, match="till_module_that_is_not_there"):
        check_env(module="tests.broken_gen")


@pytest.mark.usefixtures("mailgun")
def test_the_env_argument_comes_before_the_module() -> None:
    # The module env misses MAILGUN_API_KEY. The env of the argument has a default for each key.
    check_env(till_gen.env)
    with pytest.raises(TillConfigError):
        check_env()


@pytest.mark.usefixtures("mailgun")
def test_setup_till_checks_the_env_at_the_start(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    app = FastAPI()
    setup_till(app)
    with pytest.raises(TillConfigError, match="MAILGUN_API_KEY"):
        start(app)
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    with caplog.at_level(logging.INFO, logger="till_fastapi"):
        start(app)
    assert caplog.messages == ["Till: 4 keys present, types valid (production)"]


@pytest.mark.usefixtures("mailgun")
def test_setup_till_runs_the_check_before_the_lifespan_of_the_app(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    events: list[str] = []

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[dict[str, str]]:
        events.append("start")
        yield {"db": "open"}
        events.append("end")

    app = FastAPI(lifespan=lifespan)
    setup_till(app)
    with pytest.raises(TillConfigError):
        start(app)
    assert events == []

    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")

    async def run() -> Mapping[str, Any] | None:
        async with app.router.lifespan_context(app) as state:
            events.append("serve")
            return state

    assert asyncio.run(run()) == {"db": "open"}
    assert events == ["start", "serve", "end"]


def test_setup_till_takes_an_env_or_a_module(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TILL_ENV_MODULE", "tests.mailgun_gen")
    with_env = FastAPI()
    setup_till(with_env, env=till_gen.env)
    start(with_env)
    with_module = FastAPI()
    setup_till(with_module, module="tests.till_gen")
    start(with_module)
    with_neither = FastAPI()
    setup_till(with_neither)
    with pytest.raises(TillConfigError):
        start(with_neither)


@pytest.mark.usefixtures("mailgun")
def test_setup_till_with_till_skip_check(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TILL_SKIP_CHECK", "1")
    app = FastAPI()
    setup_till(app)
    start(app)


def test_uvicorn_does_not_start_when_a_key_is_missing() -> None:
    env = {
        **os.environ,
        "TILL_ENV": "production",
        "STRIPE_SECRET_KEY": "sk_live_do_not_print",
        # Not WEB_CONCURRENCY: uvicorn reads that env var too.
        "CHECKOUT_MODE": "sk_live_in_the_wrong_var",
    }
    for name in ("MAILGUN_API_KEY", "TILL_SKIP_CHECK", "TILL_ENV_MODULE"):
        env.pop(name, None)
    done = subprocess.run(
        [sys.executable, "-m", "uvicorn", "tests.apps:app", "--port", "0"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    output = done.stdout + done.stderr
    assert done.returncode == 3, output
    assert "till_fastapi.conf.TillConfigError: Till: 1 key is missing, 1 key is not valid" in output
    assert "  MAILGUN_API_KEY  secret  str" in output
    assert "Run `till check -e production`." in output
    assert "Application startup failed. Exiting." in output
    assert "sk_live" not in output
