"""The browser config in Jinja2 templates, for `fastapi.templating.Jinja2Templates`.

    templates = Jinja2Templates(directory="templates")
    setup_templates(templates)

    <head>
      {{ till_public_config() }}
    </head>

Install the `jinja2` extra: `pip install "till-fastapi[jinja2]"`.
"""

from collections.abc import Callable

from fastapi.templating import Jinja2Templates
from jinja2 import Environment
from markupsafe import Markup
from till import TillEnv, public_config_tag

from .conf import project_env


def till_public_config(env: TillEnv | None = None, *, module: str | None = None) -> Markup:
    """The `<script type="application/json" id="till-public">` element with the public values of
    the project env (SPEC section 10), or of `env`. It has no `secret` or `server` value.

    The JSON escapes `<`, `>` and `&`, so a value cannot close the element. That makes the
    output safe to mark safe. The text is the same as the text of the till-django tag.
    """
    return Markup(public_config_tag(project_env(module) if env is None else env))


def setup_templates(
    templates: Jinja2Templates | Environment,
    *,
    env: TillEnv | None = None,
    module: str | None = None,
) -> None:
    """Adds the global `till_public_config` to the templates.

    `{{ till_public_config() }}` writes the config of `env`, or of the env of the project.
    `{{ till_public_config(other_env) }}` writes the config of `other_env`.
    """
    environment = templates if isinstance(templates, Environment) else templates.env
    environment.globals["till_public_config"] = _tag(env, module)


def _tag(env: TillEnv | None, module: str | None) -> Callable[[TillEnv | None], Markup]:
    def tag(other: TillEnv | None = None) -> Markup:
        return till_public_config(env if other is None else other, module=module)

    return tag
