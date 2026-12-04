"""The `till` command. It runs the standalone Till binary that the wheel carries.

The release puts the binary in `till/_bin/`. A wheel built from the repo has no binary.
"""

import os
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Final

INSTALL_HELP: Final = """\
till: This package does not contain the Till binary for this computer.
Install the Till CLI with npm, then do the command again:

  npm install -g @till-ts/cli
"""

NOT_FOUND: Final = 127
"""The exit status of a shell when it cannot find a command."""


def binary_path() -> Path:
    """The path of the standalone binary in the package."""
    return Path(__file__).parent / "_bin" / ("till.exe" if os.name == "nt" else "till")


def main(argv: Sequence[str] | None = None) -> int:
    """Runs the binary with the arguments. On POSIX the binary replaces this process, so it
    gets the signals and gives the exit status."""
    args = list(sys.argv[1:] if argv is None else argv)
    binary = binary_path()
    if not binary.is_file():
        sys.stderr.write(INSTALL_HELP)
        return NOT_FOUND
    if os.name == "nt":
        return subprocess.call([str(binary), *args])
    os.execv(binary, ["till", *args])
