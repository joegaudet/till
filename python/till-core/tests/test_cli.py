import os
import subprocess
import sys
from pathlib import Path

import pytest

from till import _cli


def test_the_binary_is_in_the_package() -> None:
    name = "till.exe" if os.name == "nt" else "till"
    assert _cli.binary_path() == Path(_cli.__file__).parent / "_bin" / name


def test_with_no_binary_it_says_how_to_install_the_cli(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(_cli, "binary_path", lambda: tmp_path / "till")
    assert _cli.main(["run", "--", "gunicorn"]) == 127
    out, err = capsys.readouterr()
    assert out == ""
    assert "npm install -g @till-ts/cli" in err
    assert err.startswith("till: ")


@pytest.mark.skipif(os.name == "nt", reason="The fake binary is a POSIX shell script.")
def test_it_runs_the_binary_with_the_arguments(tmp_path: Path) -> None:
    binary = tmp_path / "till"
    binary.write_text('#!/bin/sh\necho "args: $*"\nexit 3\n')
    binary.chmod(0o755)
    # The CLI replaces the process with the binary, so run it in a new Python process.
    code = (
        "import sys; from pathlib import Path; from till import _cli; "
        f"_cli.binary_path = lambda: Path({str(binary)!r}); "
        "sys.exit(_cli.main())"
    )
    result = subprocess.run(
        [sys.executable, "-c", code, "run", "-e", "production", "--", "gunicorn"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.stdout == "args: run -e production -- gunicorn\n"
    assert result.returncode == 3


@pytest.mark.skipif(_cli.binary_path().exists(), reason="The release put the binary in place.")
def test_python_m_till_exits_with_127_when_there_is_no_binary() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "till", "--version"], capture_output=True, text=True, check=False
    )
    assert result.returncode == 127
    assert "npm install -g @till-ts/cli" in result.stderr
