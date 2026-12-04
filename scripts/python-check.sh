#!/bin/sh
# The Python gate. `pnpm python:check` and CI both run this file. For each package it syncs the
# environment with uv, then runs Ruff, mypy (strict) and pytest.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
for package in till-core till-django; do
  echo "== python/$package"
  (
    cd "$root/python/$package"
    uv sync
    uv run ruff check
    uv run ruff format --check
    uv run mypy
    uv run pytest
  )
done
