import asyncio
from fastapi import APIRouter, Depends

from dependencies import verify_internal_key
from models.schemas import RamadanAssessmentRequest, RamadanRecommendationOut
from services.gemini_client import assess_ramadan_fasting

router = APIRouter(dependencies=[Depends(verify_internal_key)])


@router.post("/assess", response_model=RamadanRecommendationOut)
async def assess_ramadan(req: RamadanAssessmentRequest) -> RamadanRecommendationOut:
    """Evaluate whether Ramadan fasting is safe for this patient and return precautions."""
    return await asyncio.to_thread(assess_ramadan_fasting, req)
