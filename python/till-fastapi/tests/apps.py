"""The apps of the uvicorn tests: `uvicorn tests.apps:app`."""

from fastapi import FastAPI

from till_fastapi import setup_till

app = FastAPI()
setup_till(app, module="tests.mailgun_gen")
