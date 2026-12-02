from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator

Condition = Literal["hypertension", "diabetes", "heart_disease"]
DiabetesType = Literal["type_1", "type_2", "gestational", "prediabetes"]
FastingStatus = Literal["fasting", "not_fasting", "ramadan_fasting"]
MealType = Literal["suhoor", "breakfast", "lunch", "dinner", "iftar", "snack"]
RiskLevel = Literal["low", "moderate", "high", "critical"]
ActivityLevel = Literal["low", "moderate", "high"]


class HealthReadingIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    timestamp: str
    bp_systolic: Optional[int] = Field(default=None, ge=40, le=300)
    bp_diastolic: Optional[int] = Field(default=None, ge=20, le=200)
    bpm: Optional[int] = Field(default=None, ge=25, le=240)
    resting_bpm: Optional[int] = Field(default=None, ge=25, le=240)
    glucose_mg_dl: Optional[float] = Field(default=None, ge=20.0, le=900.0)
    spo2: Optional[float] = Field(default=None, ge=50.0, le=100.0)
    weight_kg: Optional[float] = Field(default=None, gt=0.0)
    steps: Optional[int] = Field(default=None, ge=0)
    active_minutes: Optional[int] = Field(default=None, ge=0)
    activity_level: Optional[ActivityLevel] = None
    active_calories_kcal: Optional[float] = Field(default=None, ge=0)
    total_calories_kcal: Optional[float] = Field(default=None, ge=0)
    distance_km: Optional[float] = Field(default=None, ge=0)
    mood_score: Optional[int] = Field(default=None, ge=1, le=5)
    symptoms: list[str] = Field(default_factory=list)
    medication_taken: Optional[bool] = None
    fasting_status: FastingStatus = "not_fasting"


class SleepSessionIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    start_time: Optional[str] = None
    end_time: Optional[str] = None
    duration_minutes: int = Field(ge=0)
    efficiency_percent: Optional[float] = Field(default=None, ge=0, le=100)
    score: Optional[int] = Field(default=None, ge=0, le=100)


class FoodLogIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    timestamp: str
    meal_type: MealType
    total_calories: float = 0
    total_carbs: float = 0
    total_sodium: float = 0
    total_sugar: float = 0
    total_saturated_fat: float = 0


class UserContext(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    user_id: str = Field(min_length=1)
    name: str
    age: int = Field(ge=1, le=129)
    weight_kg: Optional[float] = None
    activity_level: Optional[ActivityLevel] = None
    conditions: list[Condition] = Field(default_factory=list)
    diabetes_type: Optional[DiabetesType] = None
    medications: list[str] = Field(default_factory=list)
    language: Literal["en", "ar"] = "en"
    ramadan_mode: bool = False


class MetricScores(BaseModel):
    blood_pressure: Optional[float] = None
    glucose: Optional[float] = None
    heart_rate: Optional[float] = None
    sleep: Optional[float] = None
    movement: Optional[float] = None


class PredictionRequest(BaseModel):
    user: UserContext
    readings: list[HealthReadingIn]
    sleep_sessions: list[SleepSessionIn] = Field(default_factory=list)
    food_logs: list[FoodLogIn] = Field(default_factory=list)
    predicted_for: Optional[str] = None


class DailyPredictionOut(BaseModel):
    user_id: str
    predicted_for: str
    phase: Literal["baseline_gemini", "personalized_lstm"]
    training_days_count: int
    overall_risk_score: float = Field(ge=0.0, le=1.0)
    health_score: int = Field(ge=0, le=100)
    risk_level: RiskLevel
    metric_scores: MetricScores
    anomalies: list[str] = Field(default_factory=list)
    anomalies_ar: list[str] = Field(default_factory=list)
    gemini_narrative: str
    gemini_narrative_ar: Optional[str] = None
    recommended_actions: list[str] = Field(default_factory=list)
    recommended_actions_ar: list[str] = Field(default_factory=list)
    should_notify_hospital: bool
    should_trigger_checkin: bool
    should_notify_family: bool


class TrainModelRequest(BaseModel):
    user: UserContext
    readings: list[HealthReadingIn]
    sleep_sessions: list[SleepSessionIn] = Field(default_factory=list)
    food_logs: list[FoodLogIn] = Field(default_factory=list)


class TrainModelOut(BaseModel):
    user_id: str
    trained: bool
    days_of_data: int
    min_required_days: int
    model_path: Optional[str] = None
    accuracy_score: Optional[float] = None
    holdout_mae: Optional[float] = None
    target_source: str = "baseline_clinical_risk_heuristics"
    baseline_stats: dict[str, float] = Field(default_factory=dict)
    message: str


class RamadanAssessmentRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    user: UserContext
    recent_readings: list[HealthReadingIn] = Field(default_factory=list)
    hba1c: Optional[float] = None


class RamadanRecommendationOut(BaseModel):
    recommended: bool
    risk_level: Literal["low", "moderate", "high"]
    reasoning: str
    reasoning_ar: Optional[str] = None
    precautions: list[str]
    precautions_ar: list[str] = Field(default_factory=list)
    conditions: list[str]


class MealAnalysisRequest(BaseModel):
    user: UserContext
    meal_type: MealType
    description: Optional[str] = None
    image_base64: Optional[str] = None
    image_mime_type: str = "image/jpeg"
    locale: Optional[Literal["en", "ar"]] = None

    @model_validator(mode="before")
    @classmethod
    def _coerce_flat_user_payload(cls, data: Any) -> Any:
        """Accept either nested `user` or legacy flat `user_id`/`conditions` payloads."""
        if isinstance(data, dict) and data.get("user") is None and data.get("user_id"):
            payload = dict(data)
            locale = payload.get("locale")
            payload["user"] = {
                "user_id": payload["user_id"],
                "name": payload.get("name") or "Patient",
                "age": payload.get("age") or 45,
                "activity_level": payload.get("activity_level"),
                "conditions": payload.get("conditions") or [],
                "diabetes_type": payload.get("diabetes_type"),
                "medications": payload.get("medications") or [],
                "language": locale if locale in ("en", "ar") else "en",
                "ramadan_mode": bool(payload.get("ramadan_mode", False)),
            }
            return payload
        return data


class MealFoodItemOut(BaseModel):
    name: str
    serving_size_g: float
    calories: float
    carbs_g: float
    sodium_mg: float
    sugar_g: float
    saturated_fat_g: float


class MealAnalysisOut(BaseModel):
    items: list[MealFoodItemOut]
    total_calories: float
    total_carbs: float
    total_sodium: float
    total_sugar: float
    total_saturated_fat: float
    ai_impact_note: str
    ai_impact_note_ar: Optional[str] = None
    risk_flag: Literal["safe", "caution", "avoid"]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


ChatHistoryItem = ChatMessage


class ChatRequest(BaseModel):
    user: UserContext
    message: str
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=40)
    recent_readings: list[HealthReadingIn] = Field(default_factory=list)
    recent_sleep: list[SleepSessionIn] = Field(default_factory=list)
    locale: Optional[Literal["en", "ar"]] = None
    image_base64: Optional[str] = None
    image_mime_type: str = "image/jpeg"


class ChatResponse(BaseModel):
    reply: str
    suggested_actions: list[str] = Field(default_factory=list)
    live_ai: bool = False
    captured_note: Optional[dict[str, Any]] = None
    proposed_logs: list[dict[str, Any]] = Field(default_factory=list)


class WeeklyReportRequest(BaseModel):
    user: UserContext
    readings: list[HealthReadingIn]
    sleep_sessions: list[SleepSessionIn] = Field(default_factory=list)
    food_logs: list[FoodLogIn] = Field(default_factory=list)
    locale: Optional[Literal["en", "ar"]] = None


class WeeklyReportOut(BaseModel):
    user_id: str
    summary_title: str
    clinical_narrative: str
    key_trends: list[str]
    risk_level: RiskLevel
    recommended_actions: list[str] = Field(default_factory=list)
    sleep_summary: str = ""
    nutrition_summary: str = ""
    ramadan_summary: str = ""
    source_model: str = "DHT Clinical Engine"


class HospitalChatRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    mode: Literal["global", "patient"]
    hospital_name: str = "DHT Partner Hospital"
    locale: Literal["en", "ar"] = "en"
    message: str
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=40)
    patient: Optional[dict[str, Any]] = None
    cohort: list[dict[str, Any]] = Field(default_factory=list)
    staff_role: str = "physician"
    staff_permissions: list[str] = Field(default_factory=list)


class HospitalChatResponse(BaseModel):
    reply: str
    live_ai: bool
    model_used: str
    suggested_follow_ups: list[str] = Field(default_factory=list)
    proposed_commands: list[dict[str, Any]] = Field(default_factory=list)


class CareMessageDraftItem(BaseModel):
    sender_role: Literal["patient", "clinician"]
    sender_name: str = ""
    content: str
    created_at: Optional[str] = None


class CareMessageDraftRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    hospital_name: str = "DHT Partner Hospital"
    clinician_name: str = "Care Team"
    staff_role: str = "physician"
    locale: Literal["en", "ar"] = "en"
    patient: dict[str, Any] = Field(default_factory=dict)
    messages: list[CareMessageDraftItem] = Field(default_factory=list)
    instruction: Optional[str] = None


class CareMessageDraftResponse(BaseModel):
    suggestion: str
    live_ai: bool = False
    model_used: str = "DHT Local Clinical Engine"
