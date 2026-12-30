"""When a user's daily reminder is due and what it says.

Pure functions: no database and no clock. The caller passes `now`, so tests can fix the time.
"""

import logging
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.timezone import parse_timezone_name

logger = logging.getLogger(__name__)

# How long after reminder_time a run may still send the reminder; later runs skip that day.
REMINDER_WINDOW = timedelta(hours=2)

# iOS adds its own "from Cadence" line, so the title must not repeat the app name.
REMINDER_BODY = "Take a minute to check in today."


def due_local_date(now: datetime, timezone: str, reminder_time: time) -> date | None:
    """The user's local date if `now` is inside today's reminder window, otherwise None.

    Compared on the local wall clock of the current local date, so the window never crosses
    local midnight and a DST change does not shift it.
    """
    zone_name = parse_timezone_name(timezone)
    if zone_name is None:
        # The zone was validated when stored, so this should not happen. No user data in logs.
        logger.warning("Skipping reminder: stored timezone is invalid")
        return None

    local_now = now.astimezone(ZoneInfo(zone_name))
    wall_clock = local_now.replace(tzinfo=None)
    window_start = datetime.combine(local_now.date(), reminder_time)

    if timedelta(0) <= wall_clock - window_start <= REMINDER_WINDOW:
        return local_now.date()

    return None


def reminder_title(missing: int) -> str:
    noun = "goal" if missing == 1 else "goals"
    return f"{missing} daily {noun} left to log"
