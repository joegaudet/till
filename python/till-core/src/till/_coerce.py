"""Coercion of a string to a typed value (SPEC section 6)."""

import json
import math
import re
from collections.abc import Sequence
from typing import Final, NoReturn

from ._errors import TillError

TYPE_NAMES: Final = ("string", "int", "number", "bool", "url", "json", "enum")

# White space, as the TypeScript core removes it (the JavaScript `trim` set), so that each
# language accepts the same strings.
_WHITE_SPACE_CODES: Final = (
    *range(0x09, 0x0E),
    0x20,
    0xA0,
    0x1680,
    *range(0x2000, 0x200B),
    0x2028,
    0x2029,
    0x202F,
    0x205F,
    0x3000,
    0xFEFF,
)
_WHITE_SPACE: Final = "".join(chr(code) for code in _WHITE_SPACE_CODES)
_NOT_WHITE_SPACE: Final = "[^" + "".join(f"\\u{code:04x}" for code in _WHITE_SPACE_CODES) + "]"

_INT: Final = re.compile(r"[+-]?[0-9]+")
_NUMBER: Final = re.compile(r"[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?")
_URL: Final = re.compile(r"[a-zA-Z][a-zA-Z0-9+.-]*:" + _NOT_WHITE_SPACE + "+")
_TRUE: Final = frozenset({"true", "1", "yes", "on"})
_FALSE: Final = frozenset({"false", "0", "no", "off"})

MAX_SAFE_INTEGER: Final = 2**53 - 1

MESSAGES: Final = {
    "int": "the value is not an integer",
    "number": "the value is not a number",
    "bool": "the value is not a boolean (true, false, 1, 0, yes, no, on, off)",
    "url": "the value is not an absolute URL",
    "json": "the value is not valid JSON",
}


class CoercionError(TillError):
    """The value does not coerce to the type. The message is a fixed message of the spec, so it
    never contains the value."""


def enum_message(values: Sequence[str]) -> str:
    return f"the value is not one of: {', '.join(values)}"


def _reject_constant(name: str) -> NoReturn:
    raise ValueError(name)


def coerce(type_name: str, raw: str, values: Sequence[str] | None = None) -> object:
    """The typed value of `raw` for a type of the manifest, or a `CoercionError`.

    `values` are the values of an `enum`, in manifest order.
    """
    if type_name == "string":
        return raw
    if type_name == "json":
        try:
            # RFC 8259 has no NaN and no Infinity. Python accepts them unless we stop it.
            return json.loads(raw, parse_constant=_reject_constant)
        except (ValueError, RecursionError):
            raise CoercionError(MESSAGES["json"]) from None
    text = raw.strip(_WHITE_SPACE)
    if type_name == "int":
        # Count the digits before int(), which has a limit of digits.
        digits = text.lstrip("+-").lstrip("0")
        if not _INT.fullmatch(text) or len(digits) > 16 or abs(int(text)) > MAX_SAFE_INTEGER:
            raise CoercionError(MESSAGES["int"])
        return int(text)
    if type_name == "number":
        value = float(text) if _NUMBER.fullmatch(text) else math.nan
        if not math.isfinite(value):
            raise CoercionError(MESSAGES["number"])
        return value
    if type_name == "bool":
        word = text.lower()
        if word in _TRUE:
            return True
        if word in _FALSE:
            return False
        raise CoercionError(MESSAGES["bool"])
    if type_name == "url":
        if not _URL.fullmatch(text):
            raise CoercionError(MESSAGES["url"])
        return text
    if type_name == "enum":
        if values is None:
            raise ValueError("Till: an enum needs its values")
        if text in values:
            return text
        raise CoercionError(enum_message(values))
    raise ValueError(f"Till: unknown type {type_name!r}. The types are: {', '.join(TYPE_NAMES)}")
