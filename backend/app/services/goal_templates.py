from dataclasses import dataclass
from enum import Enum

from app.models.enums import GoalPeriod, GoalQuickActionType, GoalTargetType
from app.schemas.goal import GoalCreate, validate_goal_quick_action


class GoalTemplateKey(str, Enum):
    STEPS = "steps"
    WATER = "water"
    WORKOUTS = "workouts"
    READING = "reading"
    MEDITATION = "meditation"
    SCREEN_TIME = "screen_time"


@dataclass(frozen=True)
class GoalTemplate:
    key: GoalTemplateKey
    name: str
    icon: str
    color: str
    unit: str
    period: GoalPeriod
    target_type: GoalTargetType
    target_value: float
    quick_action_type: GoalQuickActionType
    quick_action_step: float | None


_TEMPLATES = [
    GoalTemplate(
        GoalTemplateKey.STEPS,
        "Steps",
        "footprints",
        "#9EDBC6",
        "steps",
        GoalPeriod.DAILY,
        GoalTargetType.MIN,
        7000,
        GoalQuickActionType.INCREMENT,
        1000,
    ),
    GoalTemplate(
        GoalTemplateKey.WATER,
        "Water",
        "droplet",
        "#9EC9DB",
        "L",
        GoalPeriod.DAILY,
        GoalTargetType.MIN,
        2,
        GoalQuickActionType.INCREMENT,
        0.25,
    ),
    GoalTemplate(
        GoalTemplateKey.WORKOUTS,
        "Workouts",
        "dumbbell",
        "#DBB79E",
        "times",
        GoalPeriod.WEEKLY,
        GoalTargetType.MIN,
        3,
        GoalQuickActionType.INCREMENT,
        1,
    ),
    GoalTemplate(
        GoalTemplateKey.READING,
        "Reading",
        "book-open",
        "#B59EDB",
        "min",
        GoalPeriod.DAILY,
        GoalTargetType.MIN,
        15,
        GoalQuickActionType.CHECK,
        None,
    ),
    GoalTemplate(
        GoalTemplateKey.MEDITATION,
        "Meditation",
        "flower-2",
        "#D2DB9E",
        "times",
        GoalPeriod.DAILY,
        GoalTargetType.MIN,
        1,
        GoalQuickActionType.CHECK,
        None,
    ),
    GoalTemplate(
        GoalTemplateKey.SCREEN_TIME,
        "Screen Time",
        "smartphone",
        "#D09EDB",
        "min",
        GoalPeriod.DAILY,
        GoalTargetType.MAX,
        120,
        GoalQuickActionType.INCREMENT,
        15,
    ),
]

GOAL_TEMPLATES: dict[GoalTemplateKey, GoalTemplate] = {t.key: t for t in _TEMPLATES}

FALLBACK_STEP = 1.0


def resolve_quick_action(
    template: GoalTemplate,
    target_type: GoalTargetType,
) -> tuple[GoalQuickActionType, float | None]:
    """Keep the template's Quick Action if it is valid for the chosen target type,
    otherwise fall back to a +/-1 increment (e.g. Meditation switched to "At most")."""
    try:
        validate_goal_quick_action(
            period=template.period,
            target_type=target_type,
            quick_action_type=template.quick_action_type,
            quick_action_step=template.quick_action_step,
        )
    except ValueError:
        return GoalQuickActionType.INCREMENT, FALLBACK_STEP

    return template.quick_action_type, template.quick_action_step


def build_goal_create(
    key: GoalTemplateKey,
    target_type: GoalTargetType,
    target_value: float,
) -> GoalCreate:
    template = GOAL_TEMPLATES[key]
    quick_action_type, quick_action_step = resolve_quick_action(template, target_type)

    # GoalCreate runs the shared validators, so e.g. "At least 0" raises ValidationError.
    return GoalCreate(
        name=template.name,
        icon=template.icon,
        color=template.color,
        unit=template.unit,
        period=template.period,
        target_type=target_type,
        target_value=target_value,
        quick_action_type=quick_action_type,
        quick_action_step=quick_action_step,
    )
