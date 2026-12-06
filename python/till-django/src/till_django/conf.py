"""The settings of the app, and the env of the project."""

import importlib
import os
from typing import Final

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from till import CoercionError, TillEnv, coerce

DEFAULT_ENV_MODULE: Final = "till_gen"
"""The module that `till gen` writes, when the `TILL_ENV_MODULE` setting is not set."""


def env_module_name() -> str:
    name: str = getattr(settings, "TILL_ENV_MODULE", DEFAULT_ENV_MODULE)
    return name


def project_env() -> TillEnv:
    """The `env` of the `TILL_ENV_MODULE` module."""
    name = env_module_name()
    try:
        module = importlib.import_module(name)
    except ModuleNotFoundError as error:
        # Only the module itself (or its package). An import error in it stays as it is.
        if error.name is None or not (name == error.name or name.startswith(f"{error.name}.")):
            raise
        raise ImproperlyConfigured(
            f"Till: cannot import the module {name}. Run `till gen` to write it, "
            "or set TILL_ENV_MODULE to the module that `till gen` writes."
        ) from error
    env = getattr(module, "env", None)
    if not isinstance(env, TillEnv):
        raise ImproperlyConfigured(
            f"Till: the module {name} has no `env`, an instance of TillEnv. "
            "Run `till gen` to write it again."
        )
    return env


def skip_check() -> bool:
    """True if the env var `TILL_SKIP_CHECK` is a true boolean (`1`, `true`, `yes`, `on`)."""
    value = os.environ.get("TILL_SKIP_CHECK", "")
    try:
        return coerce("bool", value) is True
    except CoercionError:
        return False
