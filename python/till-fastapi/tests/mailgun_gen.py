# The module of the typed-access mock-up of the one-pager, as `till gen` writes it.
from typing import Literal

from till import Public, Secret, Server, TillEnv


class Env(TillEnv):
    stripe_secret_key: Secret[str]
    mailgun_api_key: Secret[str]
    checkout_mode: Public[Literal["hosted", "embedded"]] = "hosted"
    web_concurrency: Server[int] = 2


env = Env()
