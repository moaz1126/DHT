import asyncio
from fastapi import APIRouter, Depends

from dependencies import verify_internal_key
from models.schemas import MealAnalysisOut, MealAnalysisRequest
from services.gemini_client import analyze_meal_with_gemini

router = APIRouter(dependencies=[Depends(verify_internal_key)])


@router.post("/analyze-meal", response_model=MealAnalysisOut)
async def analyze_meal(req: MealAnalysisRequest) -> MealAnalysisOut:
    """Analyze a meal photo or text description with Gemini Vision for chronic care macros."""
    return await asyncio.to_thread(analyze_meal_with_gemini, req)
