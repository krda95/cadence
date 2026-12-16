from fastapi import APIRouter, Depends

from app.dependencies.auth import get_current_user
from app.schemas.goal import GoalTemplateResponse
from app.services.goal_templates import GOAL_TEMPLATES, GoalTemplate

router = APIRouter(
    prefix="/goal-templates",
    tags=["Goal templates"],
    dependencies=[Depends(get_current_user)],
)


@router.get("", response_model=list[GoalTemplateResponse])
async def list_goal_templates() -> list[GoalTemplate]:
    return list(GOAL_TEMPLATES.values())
