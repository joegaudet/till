"""The kind markers and the Till types (SPEC sections 5 and 9.3).

Each one is a `typing.Annotated` alias. A type checker sees the plain type (`Secret[str]` is
`str`, `Url` is `str`, `Json` is `Any`). At run time, `TillEnv` reads the markers in the
metadata to know the kind and the coercion of each key.
"""

from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated, Any, TypeAlias, TypeVar


class Kind(StrEnum):
    """Where the value of a key can go (SPEC section 5)."""

    SECRET = "secret"
    SERVER = "server"
    PUBLIC = "public"


@dataclass(frozen=True)
class TypeMarker:
    """The marker of a Till type that has no Python type of its own: `url` or `json`."""

    name: str


URL = TypeMarker("url")
JSON = TypeMarker("json")

_T = TypeVar("_T")

Secret: TypeAlias = Annotated[_T, Kind.SECRET]
"""A key for server processes only. Till never prints its value."""

Server: TypeAlias = Annotated[_T, Kind.SERVER]
"""A key for server processes only, that is not a secret (for example `WEB_CONCURRENCY`)."""

Public: TypeAlias = Annotated[_T, Kind.PUBLIC]
"""A key for server processes and the browser. Only these keys go into the browser config."""

Url: TypeAlias = Annotated[str, URL]
"""An absolute URL. The value is a `str`."""

Json: TypeAlias = Annotated[Any, JSON]
"""A parsed JSON value: a dict, a list, a str, an int, a float, a bool or None."""
