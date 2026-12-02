import asyncio
from fastapi import APIRouter, Depends

from dependencies import verify_internal_key
from models.schemas import TrainModelOut, TrainModelRequest
from services.personal_lstm import train_personal_model

router = APIRouter(dependencies=[Depends(verify_internal_key)])


@router.post("/personal-model", response_model=TrainModelOut)
async def train_user_twin(req: TrainModelRequest) -> TrainModelOut:
    """Train or refresh the patient's personalized LSTM model (requires >=14 days of logs)."""
    res = await asyncio.to_thread(
        train_personal_model,
        req.user,
        req.readings,
        req.sleep_sessions,
        req.food_logs,
    )
    return TrainModelOut(user_id=req.user.user_id, **res)
