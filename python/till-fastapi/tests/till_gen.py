# The tests use this file as the module that `till gen` writes.
from typing import Literal

from till import Public, Secret, TillEnv, Url


class Env(TillEnv):
    session_secret: Secret[str | None] = None
    checkout_mode: Public[Literal["hosted", "embedded"]] = "hosted"
    sample_rate: Public[float] = 0.25
    motd: Public[str] = "Welcome"
    sentry_dsn: Public[Url | None] = None


env = Env()
