from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional
import numpy as np

from models.schemas import (
    HealthReadingIn,
    SleepSessionIn,
    FoodLogIn,
    MetricScores,
    UserContext,
)

SEVERE_SYMPTOMS = {
    "chest_pain",
    "chest_tightness",
    "chest_pressure",
    "shortness_of_breath",
    "dyspnea",
    "difficulty_breathing",
    "fainting",
    "syncope",
    "confusion",
    "slurred_speech",
    "vision_loss",
}

MODERATE_SYMPTOMS = {
    "dizziness",
    "lightheadedness",
    "vertigo",
    "palpitations",
    "blurred_vision",
    "nausea",
    "vomiting",
    "sweating",
    "tremor",
    "shakiness",
    "severe_headache",
    "headache",
    "fatigue",
    "swelling",
    "edema",
}

_SYMPTOM_AR = {
    "chest_pain": "ألم في الصدر",
    "chest_tightness": "ضيق في الصدر",
    "chest_pressure": "ضغط في الصدر",
    "shortness_of_breath": "ضيق في التنفس",
    "dyspnea": "ضيق في التنفس",
    "difficulty_breathing": "صعوبة في التنفس",
    "fainting": "إغماء",
    "syncope": "إغماء",
    "confusion": "تشوش ذهني",
    "slurred_speech": "ثقل في الكلام",
    "vision_loss": "فقدان الرؤية",
    "dizziness": "دوخة",
    "lightheadedness": "دوار خفيف",
    "vertigo": "دوار",
    "palpitations": "خفقان القلب",
    "blurred_vision": "تشوش الرؤية",
    "nausea": "غثيان",
    "vomiting": "قيء",
    "sweating": "تعرق",
    "tremor": "رعشة",
    "shakiness": "رجفة",
    "severe_headache": "صداع شديد",
    "headache": "صداع",
    "fatigue": "إرهاق",
    "swelling": "تورم",
    "edema": "تورم واحتباس سوائل",
}

_FASTING_STATUS_AR = {
    "fasting": "صائم",
    "ramadan_fasting": "صيام رمضان",
    "not_fasting": "غير صائم",
}


@dataclass
class ClinicalEvaluation:
    """Deterministic clinical guideline + personal Z-score evaluation."""

    overall_risk: float
    metric_scores: MetricScores
    anomalies: list[str]
    critical_flag: bool
    anomalies_ar: list[str] = field(default_factory=list)


def _clamp01(value: float) -> float:
    return float(max(0.0, min(1.0, value)))


def _parse_timestamp(ts: Optional[str]) -> datetime:
    if not ts:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)


def _format_bp_label(
    bp_sys: Optional[int], bp_dia: Optional[int], arabic: bool = False
) -> str:
    sys_str = str(bp_sys) if bp_sys is not None else "--"
    dia_str = str(bp_dia) if bp_dia is not None else "--"
    unit = "مم زئبق" if arabic else "mmHg"
    return f"{sys_str}/{dia_str} {unit}"


def _append_bilingual(
    anomalies_en: list[str],
    anomalies_ar: list[str],
    en_text: str,
    ar_text: str,
) -> None:
    anomalies_en.append(en_text)
    anomalies_ar.append(ar_text)


def _score_blood_pressure(
    bp_sys: Optional[int], bp_dia: Optional[int]
) -> tuple[Optional[float], list[str], list[str], bool]:
    if bp_sys is None and bp_dia is None:
        return None, [], [], False

    bp_en = _format_bp_label(bp_sys, bp_dia, arabic=False)
    bp_ar = _format_bp_label(bp_sys, bp_dia, arabic=True)
    anomalies: list[str] = []
    anomalies_ar: list[str] = []

    if (bp_sys is not None and bp_sys >= 180) or (bp_dia is not None and bp_dia >= 120):
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Hypertensive crisis range BP ({bp_en})",
            f"ضغط الدم في نطاق أزمة ارتفاع الضغط ({bp_ar})",
        )
        return 0.96, anomalies, anomalies_ar, True
    if (bp_sys is not None and bp_sys < 90) or (bp_dia is not None and bp_dia < 60):
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Low blood pressure / hypotension ({bp_en})",
            f"انخفاض ضغط الدم ({bp_ar})",
        )
        is_critical = (bp_sys is not None and bp_sys < 80) or (
            bp_dia is not None and bp_dia < 45
        )
        return 0.78, anomalies, anomalies_ar, is_critical
    if (bp_sys is not None and bp_sys >= 140) or (bp_dia is not None and bp_dia >= 90):
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Stage 2 hypertension reading ({bp_en})",
            f"قراءة ارتفاع ضغط الدم من المرحلة الثانية ({bp_ar})",
        )
        sys_excess = (
            (bp_sys - 140) * 0.006 if (bp_sys is not None and bp_sys >= 140) else 0.0
        )
        dia_excess = (
            (bp_dia - 90) * 0.01 if (bp_dia is not None and bp_dia >= 90) else 0.0
        )
        return _clamp01(0.65 + max(sys_excess, dia_excess)), anomalies, anomalies_ar, False
    if (bp_sys is not None and bp_sys >= 130) or (bp_dia is not None and bp_dia >= 80):
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Elevated Stage 1 BP ({bp_en})",
            f"ارتفاع ضغط الدم من المرحلة الأولى ({bp_ar})",
        )
        return 0.42, anomalies, anomalies_ar, False
    if bp_sys is not None and bp_sys >= 120:
        return 0.25, anomalies, anomalies_ar, False
    return 0.10, anomalies, anomalies_ar, False


def _score_glucose(
    glucose: Optional[float],
    fasting_status: str,
    ramadan_mode: bool,
) -> tuple[Optional[float], list[str], list[str], bool]:
    if glucose is None:
        return None, [], [], False

    anomalies: list[str] = []
    anomalies_ar: list[str] = []
    is_fasting = fasting_status in ("fasting", "ramadan_fasting")
    fasting_ar = _FASTING_STATUS_AR.get(fasting_status, fasting_status)

    if glucose < 70:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Hypoglycemia detected ({glucose:.0f} mg/dL)",
            f"رصد هبوط في سكر الدم ({glucose:.0f} ملجم/ديسيلتر)",
        )
        return 0.95, anomalies, anomalies_ar, True
    if ramadan_mode and fasting_status == "ramadan_fasting" and glucose < 80:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Ramadan fasting borderline low glucose ({glucose:.0f} mg/dL) — break fast recommended",
            f"انخفاض حدي لسكر الدم أثناء صيام رمضان ({glucose:.0f} ملجم/ديسيلتر) — يُنصح بالإفطار فوراً",
        )
        return 0.85, anomalies, anomalies_ar, True
    if glucose >= 300:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Severe hyperglycemia ({glucose:.0f} mg/dL)",
            f"ارتفاع حاد في سكر الدم ({glucose:.0f} ملجم/ديسيلتر)",
        )
        return 0.94, anomalies, anomalies_ar, True
    if (is_fasting and glucose >= 126) or (not is_fasting and glucose >= 200):
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"High blood glucose ({glucose:.0f} mg/dL, {fasting_status})",
            f"ارتفاع سكر الدم ({glucose:.0f} ملجم/ديسيلتر، {fasting_ar})",
        )
        return _clamp01(0.62 + (glucose - 180) * 0.002), anomalies, anomalies_ar, False
    if is_fasting and glucose >= 100:
        return 0.35, anomalies, anomalies_ar, False
    if not is_fasting and glucose >= 140:
        return 0.35, anomalies, anomalies_ar, False
    return 0.12, anomalies, anomalies_ar, False


def _score_heart_and_spo2(
    bpm: Optional[int],
    resting_bpm: Optional[int],
    spo2: Optional[float],
) -> tuple[Optional[float], list[str], list[str], bool]:
    hr = resting_bpm if resting_bpm is not None else bpm
    if hr is None and spo2 is None:
        return None, [], [], False

    score = 0.10
    anomalies: list[str] = []
    anomalies_ar: list[str] = []
    critical = False

    if hr is not None:
        if hr >= 130 or hr <= 40:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Critical resting/heart rate ({hr} bpm)",
                f"معدل نبض قلب حرج ({hr} نبضة/دقيقة)",
            )
            score = max(score, 0.93)
            critical = True
        elif resting_bpm is not None and resting_bpm > 100:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Elevated resting heart rate ({resting_bpm} bpm)",
                f"ارتفاع معدل نبض القلب أثناء الراحة ({resting_bpm} نبضة/دقيقة)",
            )
            score = max(score, 0.68)
        elif hr < 50:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Low heart rate / bradycardia ({hr} bpm)",
                f"بطء في معدل ضربات القلب ({hr} نبضة/دقيقة)",
            )
            score = max(score, 0.58)
        elif hr > 95:
            score = max(score, 0.38)

    if spo2 is not None:
        if spo2 < 90:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Critically low blood oxygen SpO2 ({spo2:.1f}%)",
                f"انخفاض حرج في تشبع الأكسجين بالدم ({spo2:.1f}%)",
            )
            score = max(score, 0.95)
            critical = True
        elif spo2 < 94:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Low blood oxygen SpO2 ({spo2:.1f}%)",
                f"انخفاض في تشبع الأكسجين بالدم ({spo2:.1f}%)",
            )
            score = max(score, 0.72)

    return _clamp01(score), anomalies, anomalies_ar, critical


def _score_sleep(
    sleep_sessions: list[SleepSessionIn],
) -> tuple[Optional[float], list[str], list[str]]:
    if not sleep_sessions:
        return None, [], []
    latest = sleep_sessions[-1]
    hours = latest.duration_minutes / 60.0
    anomalies: list[str] = []
    anomalies_ar: list[str] = []

    if hours < 4.5:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Severe sleep deprivation ({hours:.1f}h) — elevates BP & glucose risk",
            f"حرمان حاد من النوم ({hours:.1f} ساعة) — يرفع خطر اضطراب الضغط والسكر",
        )
        return 0.75, anomalies, anomalies_ar
    if hours < 6.0:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Short sleep duration ({hours:.1f}h)",
            f"قصر مدة النوم ({hours:.1f} ساعة)",
        )
        return 0.48, anomalies, anomalies_ar
    if latest.efficiency_percent is not None and latest.efficiency_percent < 70:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Poor sleep efficiency ({latest.efficiency_percent:.0f}%)",
            f"انخفاض كفاءة النوم ({latest.efficiency_percent:.0f}%)",
        )
        return 0.45, anomalies, anomalies_ar
    return 0.12, anomalies, anomalies_ar


_LOW_ACTIVITY_NOTE_EN = (
    "Low reported activity level — gentle daily movement (such as a short 10–15 minute walk) "
    "is encouraged as tolerated"
)
_LOW_ACTIVITY_NOTE_AR = (
    "مستوى النشاط اليومي منخفض — يُنصح بممارسة حركة لطيفة مثل المشي الخفيف لمدة 10–15 دقيقة حسب القدرة"
)


def _score_movement(
    readings: list[HealthReadingIn],
    user: Optional[UserContext] = None,
) -> tuple[Optional[float], list[str], list[str]]:
    step_values = [r.steps for r in readings if r.steps is not None]
    latest_reading = readings[-1] if readings else None
    latest_activity_level = (
        (latest_reading.activity_level or (user.activity_level if user else None))
        if latest_reading is not None
        else None
    )
    anomalies: list[str] = []
    anomalies_ar: list[str] = []

    if not step_values:
        if latest_activity_level == "low":
            _append_bilingual(
                anomalies,
                anomalies_ar,
                _LOW_ACTIVITY_NOTE_EN,
                _LOW_ACTIVITY_NOTE_AR,
            )
            return 0.38, anomalies, anomalies_ar
        if latest_activity_level == "moderate":
            return 0.15, anomalies, anomalies_ar
        if latest_activity_level == "high":
            return 0.08, anomalies, anomalies_ar
        return None, [], []

    latest_steps = step_values[-1]
    if len(step_values) >= 5:
        baseline = float(np.mean(step_values[:-1]))
        if baseline >= 2000 and latest_steps < baseline * 0.35:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"Sharp drop in daily movement ({latest_steps} steps vs {baseline:.0f} avg)",
                f"انخفاض حاد في النشاط اليومي ({latest_steps} خطوة مقابل متوسط {baseline:.0f})",
            )
            return 0.55, anomalies, anomalies_ar
    if latest_steps < 1000:
        if latest_activity_level == "high":
            return 0.15, anomalies, anomalies_ar
        if latest_activity_level == "moderate":
            return 0.22, anomalies, anomalies_ar
        if latest_activity_level == "low":
            _append_bilingual(
                anomalies,
                anomalies_ar,
                _LOW_ACTIVITY_NOTE_EN,
                _LOW_ACTIVITY_NOTE_AR,
            )
            return 0.40, anomalies, anomalies_ar
        return 0.40, anomalies, anomalies_ar
    if latest_activity_level == "high" and latest_steps >= 5000:
        return 0.08, anomalies, anomalies_ar
    return 0.12, anomalies, anomalies_ar


def _zscore_anomalies(
    latest: HealthReadingIn,
    baseline_stats: Optional[dict[str, float]],
) -> tuple[float, list[str], list[str]]:
    """Compute personal Z-score deviations if user baseline stats exist."""
    if not baseline_stats:
        return 0.0, [], []

    checks = [
        ("bp_systolic", latest.bp_systolic, "Systolic BP", "ضغط الدم الانقباضي"),
        ("resting_bpm", latest.resting_bpm or latest.bpm, "Heart rate", "معدل ضربات القلب"),
        ("glucose_mg_dl", latest.glucose_mg_dl, "Blood glucose", "سكر الدم"),
    ]
    z_boost = 0.0
    notes_en: list[str] = []
    notes_ar: list[str] = []

    for key, val, label_en, label_ar in checks:
        if val is None:
            continue
        mean = baseline_stats.get(f"{key}_mean")
        std = baseline_stats.get(f"{key}_std")
        if mean is None or std is None or std < 1e-3:
            continue
        z = abs(float(val) - mean) / std
        if z >= 2.2:
            _append_bilingual(
                notes_en,
                notes_ar,
                f"{label_en} deviates {z:.1f}σ from your personal baseline ({mean:.0f})",
                f"{label_ar} ينحرف بمقدار {z:.1f} انحراف معياري عن خطك الأساسي الشخصي ({mean:.0f})",
            )
            z_boost = max(z_boost, min(0.30, (z - 1.5) * 0.12))

    return z_boost, notes_en, notes_ar


def _score_symptoms(
    symptoms: list[str], fasting_status: str
) -> tuple[float, list[str], list[str], bool]:
    if not symptoms:
        return 0.0, [], [], False

    severe: list[str] = []
    moderate: list[str] = []
    other: list[str] = []

    for raw in symptoms:
        norm = raw.strip().lower().replace("-", "_").replace(" ", "_")
        if not norm or norm in {"none", "no_symptoms"}:
            continue
        if norm in SEVERE_SYMPTOMS:
            severe.append(norm)
        elif norm in MODERATE_SYMPTOMS:
            moderate.append(norm)
        else:
            other.append(raw.strip())

    anomalies: list[str] = []
    anomalies_ar: list[str] = []
    boost = 0.0
    critical = False

    if severe:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Critical symptom(s) reported: {', '.join(severe)}",
            f"أعراض حرجة مُبلّغ عنها: {'، '.join(_SYMPTOM_AR.get(s, s) for s in severe)}",
        )
        boost = max(boost, 0.45)
        critical = True
    if moderate:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Reported symptom(s): {', '.join(moderate)}",
            f"أعراض مُبلّغ عنها: {'، '.join(_SYMPTOM_AR.get(s, s) for s in moderate)}",
        )
        mod_boost = min(0.28, 0.15 + 0.04 * (len(moderate) - 1))
        if fasting_status in ("fasting", "ramadan_fasting") and (
            "dizziness" in moderate or "lightheadedness" in moderate
        ):
            mod_boost += 0.05
        boost = max(boost, mod_boost)
    if other:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            f"Reported symptom(s): {', '.join(other)}",
            f"أعراض مُبلّغ عنها: {'، '.join(other)}",
        )
        boost = max(boost, min(0.14, 0.07 + 0.03 * (len(other) - 1)))

    return boost, anomalies, anomalies_ar, critical


def evaluate_clinical_risk(
    user: UserContext,
    readings: list[HealthReadingIn],
    sleep_sessions: list[SleepSessionIn],
    food_logs: list[FoodLogIn],
    baseline_stats: Optional[dict[str, float]] = None,
) -> ClinicalEvaluation:
    """Evaluate current & short-term risk using clinical rules, sleep/food modifiers, and Z-scores."""
    if not readings:
        return ClinicalEvaluation(
            overall_risk=0.2,
            metric_scores=MetricScores(),
            anomalies=["No recent health readings available"],
            critical_flag=False,
            anomalies_ar=["لا توجد قراءات صحية حديثة متاحة"],
        )

    sorted_readings = sorted(readings, key=lambda r: _parse_timestamp(r.timestamp))
    sorted_sleep = sorted(
        sleep_sessions, key=lambda s: _parse_timestamp(s.end_time or s.start_time)
    )
    sorted_food = sorted(food_logs, key=lambda f: _parse_timestamp(f.timestamp))

    latest = sorted_readings[-1]
    anomalies: list[str] = []
    anomalies_ar: list[str] = []

    bp_score, bp_notes, bp_notes_ar, bp_crit = _score_blood_pressure(
        latest.bp_systolic, latest.bp_diastolic
    )
    gl_score, gl_notes, gl_notes_ar, gl_crit = _score_glucose(
        latest.glucose_mg_dl, latest.fasting_status, user.ramadan_mode
    )
    hr_score, hr_notes, hr_notes_ar, hr_crit = _score_heart_and_spo2(
        latest.bpm, latest.resting_bpm, latest.spo2
    )
    sl_score, sl_notes, sl_notes_ar = _score_sleep(sorted_sleep)
    mv_score, mv_notes, mv_notes_ar = _score_movement(sorted_readings, user=user)

    anomalies.extend(bp_notes + gl_notes + hr_notes + sl_notes + mv_notes)
    anomalies_ar.extend(bp_notes_ar + gl_notes_ar + hr_notes_ar + sl_notes_ar + mv_notes_ar)
    critical = bp_crit or gl_crit or hr_crit

    # Condition-weighted aggregation
    weighted: list[tuple[float, float]] = []
    if bp_score is not None:
        w = 1.6 if "hypertension" in user.conditions else 1.0
        weighted.append((bp_score, w))
    if gl_score is not None:
        w = 1.6 if "diabetes" in user.conditions else 1.0
        weighted.append((gl_score, w))
    if hr_score is not None:
        w = 1.6 if "heart_disease" in user.conditions else 1.0
        weighted.append((hr_score, w))
    if sl_score is not None:
        weighted.append((sl_score, 0.7))
    if mv_score is not None:
        weighted.append((mv_score, 0.5))

    if weighted:
        avg_risk = sum(s * w for s, w in weighted) / sum(w for _, w in weighted)
        max_risk = max(s for s, _ in weighted)
        base_risk = 0.45 * avg_risk + 0.55 * max_risk
    else:
        base_risk = 0.15

    # Age caution weight (>=65)
    if user.age >= 75:
        base_risk += 0.06
    elif user.age >= 65:
        base_risk += 0.04

    # Logged symptoms modifier
    sym_boost, sym_notes, sym_notes_ar, sym_crit = _score_symptoms(
        latest.symptoms, latest.fasting_status
    )
    if sym_notes:
        anomalies.extend(sym_notes)
        anomalies_ar.extend(sym_notes_ar)
    base_risk += sym_boost
    if sym_crit:
        critical = True

    # Nutrition risk modifier (high sodium for hypertension, high sugar for diabetes)
    if sorted_food:
        recent_food = sorted_food[-1]
        if "hypertension" in user.conditions and recent_food.total_sodium > 1500:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"High-sodium meal ({recent_food.total_sodium:.0f} mg) may raise tomorrow's BP",
                f"وجبة عالية الصوديوم ({recent_food.total_sodium:.0f} ملجم) قد ترفع ضغط الدم غداً",
            )
            base_risk += 0.08
        if "diabetes" in user.conditions and recent_food.total_sugar > 40:
            _append_bilingual(
                anomalies,
                anomalies_ar,
                f"High-sugar meal ({recent_food.total_sugar:.0f} g) may spike glucose",
                f"وجبة عالية السكر ({recent_food.total_sugar:.0f} جم) قد ترفع سكر الدم",
            )
            base_risk += 0.08

    # Medication missed penalty
    if latest.medication_taken is False:
        _append_bilingual(
            anomalies,
            anomalies_ar,
            "Scheduled medication marked as not taken",
            "تم تحديد الجرعة الدوائية المجدولة كغير مأخوذة",
        )
        base_risk += 0.10

    # Personal baseline Z-score deviation
    z_boost, z_notes, z_notes_ar = _zscore_anomalies(latest, baseline_stats)
    anomalies.extend(z_notes)
    anomalies_ar.extend(z_notes_ar)

    overall = _clamp01(base_risk + z_boost)
    if critical:
        overall = max(overall, 0.85)

    return ClinicalEvaluation(
        overall_risk=overall,
        metric_scores=MetricScores(
            blood_pressure=bp_score,
            glucose=gl_score,
            heart_rate=hr_score,
            sleep=sl_score,
            movement=mv_score,
        ),
        anomalies=anomalies,
        critical_flag=critical,
        anomalies_ar=anomalies_ar,
    )
