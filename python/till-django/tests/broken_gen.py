# A module that imports a module that is not there. The app must not hide that error.
import till_module_that_is_not_there  # type: ignore[import-not-found]  # noqa: F401
