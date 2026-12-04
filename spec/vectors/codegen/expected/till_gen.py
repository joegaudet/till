# Do not edit. Source: till.yml. Written by `till gen`.
from typing import Literal

from till import Json, Public, Secret, Server, TillEnv, Url


class Env(TillEnv):
    database_url: Secret[Url]
    """The primary PostgreSQL database."""
    stripe_secret_key: Secret[str]
    stripe_publishable_key: Public[str]
    checkout_mode: Public[Literal["hosted", "embedded"]] = "hosted"
    web_concurrency: Server[int] = 2
    sample_rate: Public[float] = 0.25
    maintenance: Server[bool] = False
    feature_limits: Server[Json] = {"uploads": 10}
    sentry_dsn: Public[Url | None] = None


env = Env()
