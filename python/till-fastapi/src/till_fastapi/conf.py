"""The settings of the package, and the env of the project.

FastAPI has no settings module, so each setting is an argument or an env var.
"""

import importlib
import os
from typing import Final

from till import CoercionError, TillEnv, TillError, coerce

DEFAULT_ENV_MODULE: Final = "till_gen"
"""The module that `till gen` writes, when the `TILL_ENV_MODULE` env var is not set."""


class TillConfigError(TillError):
    """The Till setup of the app is not valid: the env module is not there, or a key is missing
    or invalid. The message names each problem. It never contains a value."""


def env_module_name(module: str | None = None) -> str:
    """`module`, else the env var `TILL_ENV_MODULE`, else `till_gen`."""
    return module or os.environ.get("TILL_ENV_MODULE") or DEFAULT_ENV_MODULE


def project_env(module: str | None = None) -> TillEnv:
    """The `env` of the env module (see `env_module_name`)."""
    name = env_module_name(module)
    try:
        imported = importlib.import_module(name)
    except ModuleNotFoundError as error:
        # Only the module itself (or its package). An import error in it stays as it is.
        if error.name is None or not (name == error.name or name.startswith(f"{error.name}.")):
            raise
        raise TillConfigError(
            f"Till: cannot import the module {name}. Run `till gen` to write it, "
            "or set TILL_ENV_MODULE to the module that `till gen` writes."
        ) from error
    env = getattr(imported, "env", None)
    if not isinstance(env, TillEnv):
        raise TillConfigError(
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
