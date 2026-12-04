import logging

from django.apps import AppConfig
from django.core.exceptions import ImproperlyConfigured

from .conf import project_env, skip_check

logger = logging.getLogger("till_django")


class TillConfig(AppConfig):
    """Checks the env of the project at boot. A missing or invalid key stops the boot with
    `ImproperlyConfigured`, with each problem in the message."""

    name = "till_django"
    label = "till"
    verbose_name = "Till"

    def ready(self) -> None:
        if skip_check():
            # For a command that needs no env, for example collectstatic in a Docker build.
            logger.info("Till: TILL_SKIP_CHECK is set, so the env check did not run")
            return
        report = project_env().report()
        if not report.ok:
            command = f"till check -e {report.environment}" if report.environment else "till check"
            raise ImproperlyConfigured(f"{report.message()}\nRun `{command}`.") from None
        logger.info(report.boot_line())
