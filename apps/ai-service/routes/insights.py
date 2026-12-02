import asyncio
from fastapi import APIRouter, Depends

from dependencies import verify_internal_key
from models.schemas import (
    CareMessageDraftRequest,
    CareMessageDraftResponse,
    ChatRequest,
    ChatResponse,
    HospitalChatRequest,
    HospitalChatResponse,
    WeeklyReportOut,
    WeeklyReportRequest,
)
from services.clinical_rules import evaluate_clinical_risk
from services.gemini_client import (
    chat_with_companion,
    chat_with_hospital_clinician,
    draft_care_message,
    generate_weekly_hospital_report,
)
from services.personal_lstm import load_baseline_stats

router = APIRouter(dependencies=[Depends(verify_internal_key)])


@router.post("/chat", response_model=ChatResponse)
async def ai_companion_chat(req: ChatRequest) -> ChatResponse:
    """Patient-facing Gemini AI Health Companion chat endpoint."""
    return await asyncio.to_thread(chat_with_companion, req)


@router.post("/hospital-chat", response_model=HospitalChatResponse)
async def hospital_clinician_chat(req: HospitalChatRequest) -> HospitalChatResponse:
    """Hospital clinician AI assistant grounded on single-patient or cohort twin telemetry."""
    return await asyncio.to_thread(chat_with_hospital_clinician, req)


@router.post("/care-message-draft", response_model=CareMessageDraftResponse)
async def care_message_draft(req: CareMessageDraftRequest) -> CareMessageDraftResponse:
    """Draft (never send) a clinician reply for the care-team messaging thread."""
    return await asyncio.to_thread(draft_care_message, req)


@router.post("/weekly-report", response_model=WeeklyReportOut)
async def weekly_hospital_report(req: WeeklyReportRequest) -> WeeklyReportOut:
    """Generate a clinical summary report for the hospital dashboard."""
    baseline_stats = await asyncio.to_thread(load_baseline_stats, req.user.user_id)
    ev = await asyncio.to_thread(
        evaluate_clinical_risk,
        req.user,
        req.readings,
        req.sleep_sessions,
        req.food_logs,
        baseline_stats=baseline_stats,
    )
    return await asyncio.to_thread(
        generate_weekly_hospital_report,
        req,
        ev.overall_risk,
        ev.anomalies,
        ev.anomalies_ar,
    )
