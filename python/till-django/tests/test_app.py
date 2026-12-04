import logging

import pytest
from django.apps import apps
from django.core.exceptions import ImproperlyConfigured
from pytest_django import Settings

from till_django.apps import TillConfig
from till_django.conf import project_env

from . import mailgun_gen, till_gen


def ready() -> None:
    apps.get_app_config("till").ready()


@pytest.fixture
def mailgun(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    settings.TILL_ENV_MODULE = "tests.mailgun_gen"
    monkeypatch.setenv("TILL_ENV", "production")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_1")


def test_the_app_config() -> None:
    config = apps.get_app_config("till")
    assert isinstance(config, TillConfig)
    assert config.name == "till_django"
    assert config.verbose_name == "Till"


def test_the_env_comes_from_the_till_env_module_setting(settings: Settings) -> None:
    assert project_env() is till_gen.env
    settings.TILL_ENV_MODULE = "tests.mailgun_gen"
    assert project_env() is mailgun_gen.env


@pytest.mark.usefixtures("mailgun")
def test_ready_logs_the_boot_line(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    with caplog.at_level(logging.INFO, logger="till_django"):
        ready()
    assert caplog.messages == ["Till: 4 keys present, types valid (production)"]


@pytest.mark.usefixtures("mailgun")
def test_a_missing_key_stops_the_boot_with_the_text_of_the_mock_up() -> None:
    with pytest.raises(ImproperlyConfigured) as info:
        ready()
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
    with pytest.raises(ImproperlyConfigured) as info:
        ready()
    assert str(info.value) == (
        "Till: 2 keys are missing, 1 key is not valid for production\n"
        "  STRIPE_SECRET_KEY  secret  str\n"
        "  MAILGUN_API_KEY    secret  str\n"
        "  WEB_CONCURRENCY    server  int  the value is not an integer\n"
        "Run `till check -e production`."
    )


@pytest.mark.usefixtures("mailgun")
def test_with_no_till_env_the_hint_has_no_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TILL_ENV")
    with pytest.raises(ImproperlyConfigured) as info:
        ready()
    assert str(info.value).splitlines()[0] == "Till: 1 key is missing"
    assert str(info.value).splitlines()[-1] == "Run `till check`."


@pytest.mark.usefixtures("mailgun")
@pytest.mark.parametrize("value", ["1", "true", "yes"])
def test_till_skip_check_skips_the_check(
    value: str, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("TILL_SKIP_CHECK", value)
    with caplog.at_level(logging.INFO, logger="till_django"):
        ready()
    assert caplog.messages == ["Till: TILL_SKIP_CHECK is set, so the env check did not run"]


@pytest.mark.usefixtures("mailgun")
@pytest.mark.parametrize("value", ["0", "", "no", "maybe"])
def test_other_values_of_till_skip_check_do_not_skip(
    value: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TILL_SKIP_CHECK", value)
    with pytest.raises(ImproperlyConfigured):
        ready()


def test_the_default_module_is_till_gen(settings: Settings) -> None:
    del settings.TILL_ENV_MODULE
    with pytest.raises(ImproperlyConfigured) as info:
        ready()
    assert str(info.value) == (
        "Till: cannot import the module till_gen. Run `till gen` to write it, "
        "or set TILL_ENV_MODULE to the module that `till gen` writes."
    )


def test_a_module_with_no_env_is_an_error(settings: Settings) -> None:
    settings.TILL_ENV_MODULE = "tests.settings"
    with pytest.raises(ImproperlyConfigured, match=r"tests\.settings has no `env`"):
        ready()


def test_an_import_error_in_the_module_is_not_hidden(settings: Settings) -> None:
    settings.TILL_ENV_MODULE = "tests.broken_gen"
    with pytest.raises(ModuleNotFoundError, match="till_module_that_is_not_there"):
        ready()
