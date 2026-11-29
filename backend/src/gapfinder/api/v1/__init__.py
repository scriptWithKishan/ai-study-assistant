from fastapi import APIRouter, Depends

from gapfinder.api.v1.auth import router as auth_router
from gapfinder.api.v1.chat import router as chat_router
from gapfinder.api.v1.dashboard import router as dashboard_router
from gapfinder.api.v1.diagnostic import router as diagnostic_router
from gapfinder.api.v1.documents import router as documents_router
from gapfinder.api.v1.planner import router as planner_router
from gapfinder.api.v1.quizzes import router as quizzes_router
from gapfinder.api.v1.subjects import router as subjects_router
from gapfinder.api.v1.topics import router as topics_router
from gapfinder.auth.csrf import verify_csrf_origin

api_v1_router = APIRouter(
    prefix="/api/v1",
    dependencies=[Depends(verify_csrf_origin)],
)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(subjects_router)
api_v1_router.include_router(documents_router)
api_v1_router.include_router(topics_router)
api_v1_router.include_router(quizzes_router)
api_v1_router.include_router(diagnostic_router)
api_v1_router.include_router(planner_router)
api_v1_router.include_router(chat_router)
api_v1_router.include_router(dashboard_router)

__all__ = [
    "api_v1_router",
    "quizzes_router",
    "topics_router",
    "diagnostic_router",
    "planner_router",
    "chat_router",
    "dashboard_router",
]
