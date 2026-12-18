from contextvars import ContextVar
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

TIMEZONE_HEADER = "X-Timezone"
DEFAULT_TIMEZONE_NAME = "UTC"

_request_timezone: ContextVar[ZoneInfo] = ContextVar(
    "request_timezone",
    default=ZoneInfo(DEFAULT_TIMEZONE_NAME),
)

# The zone the client actually sent (None when missing or invalid). Unlike _request_timezone
# it has no UTC fallback, so it is safe to store as the user's zone.
_request_timezone_name: ContextVar[str | None] = ContextVar(
    "request_timezone_name",
    default=None,
)


def parse_timezone_name(name: str | None) -> str | None:
    """Return the IANA name (e.g. Europe/Warsaw) if it is a known zone, otherwise None."""
    if not name:
        return None

    try:
        return ZoneInfo(name).key
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return None


def parse_timezone(name: str | None) -> ZoneInfo:
    """Resolve an IANA name (e.g. Europe/Warsaw); fall back to UTC if missing or invalid."""
    return ZoneInfo(parse_timezone_name(name) or DEFAULT_TIMEZONE_NAME)


def set_request_timezone(name: str | None) -> None:
    valid_name = parse_timezone_name(name)
    _request_timezone_name.set(valid_name)
    _request_timezone.set(ZoneInfo(valid_name or DEFAULT_TIMEZONE_NAME))


def get_request_timezone() -> ZoneInfo:
    return _request_timezone.get()


def get_request_timezone_name() -> str | None:
    return _request_timezone_name.get()
