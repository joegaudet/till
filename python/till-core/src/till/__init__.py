"""Typed env values from the Till manifest. See https://ember-workbench.dev/till/.

`till gen` writes a module with an `Env` class. Each attribute reads its env var, typed:

    from till_gen import env

    env.web_concurrency  # int
"""

from typing import Final

from ._browser import PUBLIC_CONFIG_ID, public_config, public_config_json, public_config_tag
from ._coerce import CoercionError, coerce
from ._env import Key, TillEnv, keys_of
from ._errors import InvalidKey, InvalidKeys, MissingKey, MissingKeys, Report, TillError
from ._types import Json, Kind, Public, Secret, Server, Url

__all__ = [
    "PUBLIC_CONFIG_ID",
    "SPEC_VERSION",
    "CoercionError",
    "InvalidKey",
    "InvalidKeys",
    "Json",
    "Key",
    "Kind",
    "MissingKey",
    "MissingKeys",
    "Public",
    "Report",
    "Secret",
    "Server",
    "TillEnv",
    "TillError",
    "Url",
    "coerce",
    "keys_of",
    "public_config",
    "public_config_json",
    "public_config_tag",
]

SPEC_VERSION: Final = "0.1.0"
"""The version of spec/VERSION that this package follows. A test checks it against that file."""
