import pytest
from django.template import Context, Template

from . import mailgun_gen

TAG = '<script type="application/json" id="till-public">'


def render(text: str, context: dict[str, object] | None = None) -> str:
    return Template("{% load till %}" + text).render(Context(context or {}))


def test_the_tag_writes_the_public_config_of_the_project_env() -> None:
    assert render("{% till_public_config %}") == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script>'
    )


def test_the_tag_reads_the_env_vars_at_each_render(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CHECKOUT_MODE", "embedded")
    monkeypatch.setenv("SAMPLE_RATE", "1")
    monkeypatch.setenv("SENTRY_DSN", "https://k@o1.ingest.sentry.io/2")
    assert render("{% till_public_config %}") == (
        TAG + '{"CHECKOUT_MODE":"embedded","SAMPLE_RATE":1,"MOTD":"Welcome",'
        '"SENTRY_DSN":"https://k@o1.ingest.sentry.io/2"}</script>'
    )


def test_the_tag_never_writes_a_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SESSION_SECRET", "s3cr3t-session-value")
    output = render("{% till_public_config %}")
    assert "s3cr3t-session-value" not in output
    assert "SESSION_SECRET" not in output


def test_the_output_is_safe_and_cannot_close_the_script_element(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MOTD", "</script><script>alert(1)</script> & more")
    output = render("{% till_public_config %}")
    assert output == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,'
        '"MOTD":"\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e'
        ' \\u0026 more"}</script>'
    )
    # Django does not escape the quotes: the tag marks its output safe.
    assert "&quot;" not in output


def test_the_tag_takes_another_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_1")
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    output = render("{% till_public_config other %}", {"other": mailgun_gen.env})
    assert output == TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
