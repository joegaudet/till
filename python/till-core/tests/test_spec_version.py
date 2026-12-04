import till

from .vectors import SPEC


def test_spec_version_matches_spec_version_file() -> None:
    assert (SPEC / "VERSION").read_text().strip() == till.SPEC_VERSION
