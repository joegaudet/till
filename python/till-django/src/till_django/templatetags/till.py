"""`{% load till %}` and `{% till_public_config %}`."""

from django import template
from django.utils.safestring import SafeString, mark_safe
from till import TillEnv, public_config_tag

from ..conf import project_env

register = template.Library()


@register.simple_tag
def till_public_config(env: TillEnv | None = None) -> SafeString:
    """The `<script type="application/json" id="till-public">` element with the public values of
    the project env (SPEC section 10), or of `env`. It has no `secret` or `server` value.

    The JSON escapes `<`, `>` and `&`, so a value cannot close the element. That makes the
    output safe to mark safe.
    """
    return mark_safe(public_config_tag(project_env() if env is None else env))
