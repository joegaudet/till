"""The shared vectors in spec/vectors/, read from the repo."""

import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
SPEC = ROOT / "spec"
EXPECTED_MODULE = SPEC / "vectors" / "codegen" / "expected" / "till_gen.py"


def read(path: str) -> Any:
    return json.loads((SPEC / path).read_text(encoding="utf-8"))


def load_expected_module() -> ModuleType:
    """The module that `till gen` writes for spec/vectors/codegen/till.yml, from its real path."""
    spec = importlib.util.spec_from_file_location("till_gen", EXPECTED_MODULE)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def assert_same(actual: object, expected: object) -> None:
    """Equal, and of the same JSON kind: `True` is not `1`, and `3` from the JSON is the float
    `3.0` of a `number` key."""
    assert actual == expected
    if isinstance(expected, bool) or expected is None:
        assert actual is expected
    elif isinstance(expected, int | float):
        assert isinstance(actual, int | float)
        assert not isinstance(actual, bool)
    else:
        assert type(actual) is type(expected)
    if isinstance(expected, dict):
        assert isinstance(actual, dict)
        assert list(actual) == list(expected)
        for key, value in expected.items():
            assert_same(actual[key], value)
    if isinstance(expected, list):
        assert isinstance(actual, list)
        for got, want in zip(actual, expected, strict=True):
            assert_same(got, want)
