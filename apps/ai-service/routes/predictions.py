import asyncio
from datetime import date, timedelta
from fastapi import APIRouter, Depends

from config import get_settings
from dependencies import verify_internal_key
from models.schemas import DailyPredictionOut, MetricScores, PredictionRequest
from services.clinical_rules import evaluate_clinical_risk
from services.gemini_client import generate_prediction_narrative
from services.personal_lstm import (
    aggregate_daily_series,
    load_baseline_stats,
    predict_with_personal_model,
    train_personal_model,
)

router = APIRouter(dependencies=[Depends(verify_internal_key)])


@router.post("/daily", response_model=DailyPredictionOut)
async def predict_daily_risk(req: PredictionRequest) -> DailyPredictionOut:
    """Predict next-day health risk using 14-day personal LSTM (if ready) + clinical rules + Gemini."""
    settings = get_settings()
    target_date = req.predicted_for or (date.today() + timedelta(days=1)).isoformat()

    days, _, _, computed_baseline = await asyncio.to_thread(
        aggregate_daily_series,
        req.user,
        req.readings,
        req.sleep_sessions,
        req.food_logs,
    )
    days_count = len(days)

    # Auto-train personal LSTM on first check once >=14 days exist and no artifact is saved yet
    lstm_result = await asyncio.to_thread(
        predict_with_personal_model,
        req.user,
        req.readings,
        req.sleep_sessions,
        req.food_logs,
    )
    if lstm_result is None and days_count >= settings.min_training_days:
        train_res = await asyncio.to_thread(
            train_personal_model,
            req.user,
            req.readings,
            req.sleep_sessions,
            req.food_logs,
        )
        if train_res.get("trained"):
            lstm_result = await asyncio.to_thread(
                predict_with_personal_model,
                req.user,
                req.readings,
                req.sleep_sessions,
                req.food_logs,
            )

    baseline = await asyncio.to_thread(load_baseline_stats, req.user.user_id) or computed_baseline
    clinical = await asyncio.to_thread(
        evaluate_clinical_risk,
        req.user,
        req.readings,
        req.sleep_sessions,
        req.food_logs,
        baseline_stats=baseline,
    )

    if lstm_result is not None and days_count >= settings.min_training_days:
        phase = "personalized_lstm"
        # Blend personal LSTM temporal trajectory with real-time clinical safety rules
        overall = min(1.0, max(0.0, 0.55 * lstm_result["overall_risk"] + 0.45 * clinical.overall_risk))
        if clinical.critical_flag:
            overall = max(overall, 0.85)

        metric_scores = MetricScores(
            blood_pressure=round(
                0.5 * lstm_result["bp_risk"] + 0.5 * (clinical.metric_scores.blood_pressure or lstm_result["bp_risk"]),
                3,
            ),
            glucose=round(
                0.5 * lstm_result["glucose_risk"] + 0.5 * (clinical.metric_scores.glucose or lstm_result["glucose_risk"]),
                3,
            ),
            heart_rate=round(
                0.5 * lstm_result["heart_risk"] + 0.5 * (clinical.metric_scores.heart_rate or lstm_result["heart_risk"]),
                3,
            ),
            sleep=clinical.metric_scores.sleep,
            movement=clinical.metric_scores.movement,
        )
    else:
        phase = "baseline_gemini"
        overall = clinical.overall_risk
        metric_scores = clinical.metric_scores

    overall = round(float(overall), 3)
    health_score = max(0, min(100, int(round((1.0 - overall) * 100))))

    if overall >= 0.80 or clinical.critical_flag:
        risk_level = "critical"
    elif overall >= 0.60:
        risk_level = "high"
    elif overall >= 0.35:
        risk_level = "moderate"
    else:
        risk_level = "low"

    narrative_en, narrative_ar, actions_en, actions_ar = await asyncio.to_thread(
        generate_prediction_narrative,
        req.user,
        overall,
        clinical.anomalies,
        phase,
        req.readings,
        clinical.anomalies_ar,
    )

    return DailyPredictionOut(
        user_id=req.user.user_id,
        predicted_for=target_date,
        phase=phase,
        training_days_count=days_count,
        overall_risk_score=overall,
        health_score=health_score,
        risk_level=risk_level,
        metric_scores=metric_scores,
        anomalies=clinical.anomalies,
        anomalies_ar=clinical.anomalies_ar,
        gemini_narrative=narrative_en,
        gemini_narrative_ar=narrative_ar,
        recommended_actions=actions_en,
        recommended_actions_ar=actions_ar,
        should_notify_hospital=overall >= 0.60 or clinical.critical_flag,
        should_trigger_checkin=overall >= 0.75 or clinical.critical_flag,
        should_notify_family=overall >= 0.80 or clinical.critical_flag,
    )
