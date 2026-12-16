import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import GoalQuickActionType
from app.models.goal import Goal
from app.schemas.goal import GoalCreate


async def create_goal_for_owner(
    session: AsyncSession,
    owner_id: uuid.UUID,
    payload: GoalCreate,
) -> Goal:
    max_position = await session.scalar(
        select(func.max(Goal.position)).where(
            Goal.owner_id == owner_id,
            Goal.period == payload.period,
        )
    )

    next_position = (max_position if max_position is not None else -1) + 1
    goal = Goal(
        owner_id=owner_id,
        name=payload.name,
        icon=payload.icon,
        color=payload.color,
        unit=payload.unit,
        period=payload.period,
        target_type=payload.target_type,
        target_value=payload.target_value,
        quick_action_type=payload.quick_action_type,
        quick_action_step=(
            payload.quick_action_step
            if payload.quick_action_type == GoalQuickActionType.INCREMENT
            else None
        ),
        is_active=payload.is_active,
        position=next_position,
    )

    session.add(goal)
    await session.commit()
    await session.refresh(goal)

    return goal
