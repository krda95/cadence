import pytest
from pydantic import ValidationError

from app.models.enums import GoalPeriod, GoalQuickActionType, GoalTargetType
from app.schemas.goal import GoalFromTemplateCreate, GoalTemplateResponse
from app.services.goal_templates import (
    GOAL_TEMPLATES,
    GoalTemplateKey,
    build_goal_create,
)

MIN = GoalTargetType.MIN
MAX = GoalTargetType.MAX
INCREMENT = GoalQuickActionType.INCREMENT
CHECK = GoalQuickActionType.CHECK


def test_templates_cover_all_keys_in_order() -> None:
    assert list(GOAL_TEMPLATES) == list(GoalTemplateKey)


@pytest.mark.parametrize(
    ("key", "period", "target_type", "target_value", "qa_type", "qa_step"),
    [
        (GoalTemplateKey.STEPS, GoalPeriod.DAILY, MIN, 7000, INCREMENT, 1000),
        (GoalTemplateKey.WATER, GoalPeriod.DAILY, MIN, 2, INCREMENT, 0.25),
        (GoalTemplateKey.WORKOUTS, GoalPeriod.WEEKLY, MIN, 3, INCREMENT, 1),
        (GoalTemplateKey.READING, GoalPeriod.DAILY, MIN, 15, CHECK, None),
        (GoalTemplateKey.MEDITATION, GoalPeriod.DAILY, MIN, 1, CHECK, None),
        (GoalTemplateKey.SCREEN_TIME, GoalPeriod.DAILY, MAX, 120, INCREMENT, 15),
    ],
)
def test_template_defaults_build_valid_goal(
    key: GoalTemplateKey,
    period: GoalPeriod,
    target_type: GoalTargetType,
    target_value: float,
    qa_type: GoalQuickActionType,
    qa_step: float | None,
) -> None:
    template = GOAL_TEMPLATES[key]

    goal = build_goal_create(key, template.target_type, template.target_value)

    assert goal.name == template.name
    assert goal.icon == template.icon
    assert goal.color == template.color
    assert goal.unit == template.unit
    assert goal.period == period
    assert goal.target_type == target_type
    assert goal.target_value == target_value
    assert goal.quick_action_type == qa_type
    assert goal.quick_action_step == qa_step


def test_overrides_target_type_and_value() -> None:
    goal = build_goal_create(GoalTemplateKey.WATER, MAX, 3.5)

    assert goal.target_type == MAX
    assert goal.target_value == 3.5
    assert goal.quick_action_type == INCREMENT
    assert goal.quick_action_step == 0.25


def test_meditation_at_most_falls_back_to_increment_one() -> None:
    goal = build_goal_create(GoalTemplateKey.MEDITATION, MAX, 1)

    assert goal.quick_action_type == INCREMENT
    assert goal.quick_action_step == 1


def test_meditation_at_least_keeps_completion_toggle() -> None:
    goal = build_goal_create(GoalTemplateKey.MEDITATION, MIN, 2)

    assert goal.quick_action_type == CHECK
    assert goal.quick_action_step is None


def test_min_target_zero_is_rejected() -> None:
    with pytest.raises(ValidationError):
        build_goal_create(GoalTemplateKey.STEPS, MIN, 0)


def test_max_target_zero_is_allowed() -> None:
    goal = build_goal_create(GoalTemplateKey.SCREEN_TIME, MAX, 0)

    assert goal.target_value == 0


@pytest.mark.parametrize(
    ("template_key", "target_type", "target_value"),
    [
        ("steps", "min", 7000),
        ("water", "max", 3.5),
        ("screen_time", "max", 0),
    ],
)
def test_from_template_payload_accepts_valid_input(
    template_key: str, target_type: str, target_value: float
) -> None:
    payload = GoalFromTemplateCreate(
        template_key=template_key,
        target_type=target_type,
        target_value=target_value,
    )

    assert payload.template_key is GoalTemplateKey(template_key)
    assert payload.target_type is GoalTargetType(target_type)
    assert payload.target_value == target_value


@pytest.mark.parametrize(
    ("template_key", "target_type", "target_value"),
    [
        ("pizza", "min", 7000),
        ("water", "foo", 2),
        ("steps", "min", -1),
        ("steps", "min", 0),
    ],
)
def test_from_template_payload_rejects_invalid_input(
    template_key: str, target_type: str, target_value: float
) -> None:
    with pytest.raises(ValidationError):
        GoalFromTemplateCreate(
            template_key=template_key,
            target_type=target_type,
            target_value=target_value,
        )


def test_template_response_serializes_every_template() -> None:
    responses = [
        GoalTemplateResponse.model_validate(template)
        for template in GOAL_TEMPLATES.values()
    ]

    assert [response.key for response in responses] == list(GoalTemplateKey)
    assert responses[0].target_value == 7000
