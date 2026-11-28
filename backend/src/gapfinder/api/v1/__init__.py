from fastapi import APIRouter, Depends

from gapfinder.api.v1.auth import router as auth_router
from gapfinder.api.v1.documents import router as documents_router
from gapfinder.api.v1.subjects import router as subjects_router
from gapfinder.auth.csrf import verify_csrf_origin

api_v1_router = APIRouter(
    prefix="/api/v1",
    dependencies=[Depends(verify_csrf_origin)],
)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(subjects_router)
api_v1_router.include_router(documents_router)

__all__ = ["api_v1_router"]
