"""The check of the env at boot, in the lifespan of the app."""

import logging
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from typing import Any, cast

from starlette.applications import Starlette
from starlette.types import Lifespan
from till import TillEnv

from .conf import TillConfigError, project_env, skip_check

logger = logging.getLogger("till_fastapi")


def check_env(env: TillEnv | None = None, *, module: str | None = None) -> None:
    """Checks each key of `env`, or of the env of the project (see `project_env`).

    If all the keys are good, it logs one line at the `INFO` level. If a key is missing or
    invalid, it raises `TillConfigError`, with each problem in the message.
    """
    if skip_check():
        # For a command that needs no env, for example a build step in a Docker image.
        logger.info("Till: TILL_SKIP_CHECK is set, so the env check did not run")
        return
    report = (project_env(module) if env is None else env).report()
    if not report.ok:
        command = f"till check -e {report.environment}" if report.environment else "till check"
        raise TillConfigError(f"{report.message()}\nRun `{command}`.") from None
    logger.info(report.boot_line())


def setup_till(app: Starlette, *, env: TillEnv | None = None, module: str | None = None) -> None:
    """Adds the check of the env to the start of `app`, before the lifespan of the app.

    If the check fails, the lifespan raises `TillConfigError`, so the server does not start.
    """
    inner = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(app: Any) -> AsyncIterator[Mapping[str, Any] | None]:
        check_env(env, module=module)
        async with inner(app) as state:
            yield state

    # The state of the inner lifespan goes through as it is: a mapping, or None.
    app.router.lifespan_context = cast(Lifespan[Any], lifespan)
