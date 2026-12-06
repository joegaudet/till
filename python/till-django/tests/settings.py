"""Django settings for the tests."""

SECRET_KEY = "till-django-tests"
USE_TZ = True
INSTALLED_APPS = ["till_django"]
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates"}]

# Each key of this env has a default, so the check at `django.setup()` passes.
TILL_ENV_MODULE = "tests.till_gen"
