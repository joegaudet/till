from pathlib import Path

import pytest
from fastapi.templating import Jinja2Templates
from jinja2 import Environment
from markupsafe import Markup
from starlette.requests import Request

from till_fastapi.templates import setup_templates, till_public_config

from . import mailgun_gen, till_gen

TAG = '<script type="application/json" id="till-public">'


@pytest.fixture
def templates(tmp_path: Path) -> Jinja2Templates:
    templates = Jinja2Templates(directory=tmp_path)
    setup_templates(templates)
    return templates


def render(templates: Jinja2Templates, text: str, context: dict[str, object] | None = None) -> str:
    # Jinja2Templates escapes the values of a template from a string, as of an .html file.
    return templates.env.from_string(text).render(context or {})


def test_the_global_writes_the_public_config_of_the_project_env(
    templates: Jinja2Templates,
) -> None:
    assert render(templates, "{{ till_public_config() }}") == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script>'
    )


def test_the_global_reads_the_env_vars_at_each_render(
    templates: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CHECKOUT_MODE", "embedded")
    monkeypatch.setenv("SAMPLE_RATE", "1")
    monkeypatch.setenv("SENTRY_DSN", "https://k@o1.ingest.sentry.io/2")
    assert render(templates, "{{ till_public_config() }}") == (
        TAG + '{"CHECKOUT_MODE":"embedded","SAMPLE_RATE":1,"MOTD":"Welcome",'
        '"SENTRY_DSN":"https://k@o1.ingest.sentry.io/2"}</script>'
    )


def test_the_global_never_writes_a_secret(
    templates: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SESSION_SECRET", "s3cr3t-session-value")
    output = render(templates, "{{ till_public_config() }}")
    assert "s3cr3t-session-value" not in output
    assert "SESSION_SECRET" not in output


def test_the_output_is_safe_and_cannot_close_the_script_element(
    templates: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("MOTD", "</script><script>alert(1)</script> & more")
    output = render(templates, "{{ till_public_config() }}")
    assert output == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,'
        '"MOTD":"\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e'
        ' \\u0026 more"}</script>'
    )
    # Jinja2 does not escape the quotes: the global gives Markup.
    assert "&quot;" not in output
    assert render(templates, "{{ motd }}", {"motd": "<b>"}) == "&lt;b&gt;"


def test_the_global_takes_another_env(
    templates: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_1")
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    output = render(templates, "{{ till_public_config(other) }}", {"other": mailgun_gen.env})
    assert output == TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
    assert "sk_live_1" not in output


def test_setup_templates_takes_an_env_or_a_module(tmp_path: Path) -> None:
    with_env = Jinja2Templates(directory=tmp_path)
    setup_templates(with_env, env=mailgun_gen.env)
    assert render(with_env, "{{ till_public_config() }}") == (
        TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
    )
    assert render(with_env, "{{ till_public_config(other) }}", {"other": till_gen.env}) == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script>'
    )
    with_module = Jinja2Templates(directory=tmp_path)
    setup_templates(with_module, module="tests.mailgun_gen")
    assert render(with_module, "{{ till_public_config() }}") == (
        TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
    )


def test_setup_templates_takes_a_jinja2_environment() -> None:
    environment = Environment(autoescape=True)
    setup_templates(environment)
    assert environment.from_string("{{ till_public_config() }}").render() == (
        TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script>'
    )


def test_the_template_response_has_the_tag(templates: Jinja2Templates, tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<head>{{ till_public_config() }}</head>")
    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
    response = templates.TemplateResponse(request, "index.html")
    assert bytes(response.body) == (
        b"<head>"
        + TAG.encode()
        + b'{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script></head>'
    )


def test_the_plain_function_gives_markup() -> None:
    tag = till_public_config()
    assert isinstance(tag, Markup)
    assert tag == TAG + '{"CHECKOUT_MODE":"hosted","SAMPLE_RATE":0.25,"MOTD":"Welcome"}</script>'
    assert till_public_config(mailgun_gen.env) == TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
    assert till_public_config(module="tests.mailgun_gen") == (
        TAG + '{"CHECKOUT_MODE":"hosted"}</script>'
    )
