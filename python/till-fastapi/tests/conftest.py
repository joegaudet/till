import pytest

NAMES = [
    "SESSION_SECRET",
    "CHECKOUT_MODE",
    "SAMPLE_RATE",
    "MOTD",
    "SENTRY_DSN",
    "STRIPE_SECRET_KEY",
    "MAILGUN_API_KEY",
    "WEB_CONCURRENCY",
    "TILL_ENV",
    "TILL_SKIP_CHECK",
]


@pytest.fixture(autouse=True)
def clean_environ(monkeypatch: pytest.MonkeyPatch) -> None:
    """Each test starts with none of the env vars of the test envs. The env module is
    `tests.till_gen`: each key of its env has a default."""
    for name in NAMES:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("TILL_ENV_MODULE", "tests.till_gen")
