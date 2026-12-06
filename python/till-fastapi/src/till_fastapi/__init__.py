"""Till for FastAPI. See https://joegaudet.com/till/.

    from till_fastapi import setup_till

    app = FastAPI()
    setup_till(app)  # the check of the env at boot

`till_fastapi.templates` has the browser config for Jinja2 templates, and `till_fastapi.feed`
has the live update tables for SQLAlchemy and Alembic.
"""

from .boot import check_env, setup_till
from .conf import TillConfigError, env_module_name, project_env, skip_check

__all__ = [
    "TillConfigError",
    "check_env",
    "env_module_name",
    "project_env",
    "setup_till",
    "skip_check",
]
