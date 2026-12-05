import { randomUUID } from 'node:crypto';
import type { Alert, DailyPrediction, NotificationChannel } from '@dht/types';
import { env } from '../config/env';
import { getStore } from '../store/sqliteStore';
import { scheduleCheckIn, type EmitHospitalAlertFn } from './checkinScheduler';
import { notifyFamilyContacts, sendWhatsAppMessage } from './notifications';

interface AiPredictionResponse {
  user_id: string;
  predicted_for: string;
  phase: 'baseline_gemini' | 'personalized_lstm';
  training_days_count: number;
  overall_risk_score: number;
  health_score: number;
  risk_level: 'low' | 'moderate' | 'high' | 'critical';
  metric_scores: {
    blood_pressure?: number;
    glucose?: number;
    heart_rate?: number;
    sleep?: number;
    movement?: number;
  };
  anomalies: string[];
  anomalies_ar?: string[];
  gemini_narrative: string;
  gemini_narrative_ar?: string;
  recommended_actions: string[];
  recommended_actions_ar?: string[];
  live_ai?: boolean;
  should_notify_hospital: boolean;
  should_trigger_checkin: boolean;
  should_notify_family: boolean;
}

export async function runPredictionAndDispatchAlerts(
  userId: string,
  emitHospitalAlert?: EmitHospitalAlertFn
): Promise<DailyPrediction | null> {
  const store = getStore();
  const features = store.getOrInitFeatures(userId);
  if (!features.aiPredictions) return null;

  const profile = store.getProfile(userId);
  const readings = store.listReadings(userId);
  const sleepSessions = store.listSleepSessions(userId);
  const foodLogs = store.listFoodLogs(userId);
  const ramadan = store.getRamadanSettings(userId);

  if (!profile || readings.length === 0) return null;

  const payload = {
    user: {
      user_id: profile.id,
      name: profile.name,
      age: profile.age,
      weight_kg: profile.weight,
      activity_level: profile.activityLevel,
      conditions: profile.conditions,
      diabetes_type: profile.diabetesType,
      medications: profile.medications.map((m) => `${m.name} ${m.dosage}`),
      language: profile.language,
      ramadan_mode: Boolean(features.ramadanMode && ramadan?.enabled),
    },
    readings: readings.slice(-60).map((r) => ({
      timestamp: r.timestamp,
      bp_systolic: r.bpSystolic,
      bp_diastolic: r.bpDiastolic,
      bpm: r.bpm,
      resting_bpm: r.restingBpm,
      glucose_mg_dl: r.glucoseMgDl,
      spo2: r.spo2,
      weight_kg: r.weight,
      steps: r.steps,
      active_minutes: r.activeMinutes,
      activity_level: r.activityLevel,
      active_calories_kcal: r.activeCaloriesKcal,
      total_calories_kcal: r.totalCaloriesKcal,
      distance_km: r.distanceKm,
      mood_score: r.moodScore,
      symptoms: r.symptoms ?? [],
      medication_taken: r.medicationTaken,
      fasting_status: r.fastingStatus,
    })),
    sleep_sessions: sleepSessions.slice(-30).map((s) => ({
      start_time: s.startTime,
      end_time: s.endTime,
      duration_minutes: s.durationMinutes,
      efficiency_percent: s.efficiencyPercent,
      score: s.score,
    })),
    food_logs: foodLogs.slice(-30).map((f) => ({
      timestamp: f.timestamp,
      meal_type: f.mealType,
      total_calories: f.totalCalories,
      total_carbs: f.totalCarbs,
      total_sodium: f.totalSodium,
      total_sugar: f.totalSugar,
      total_saturated_fat: f.totalSaturatedFat,
    })),
  };

  let aiData: AiPredictionResponse | null = null;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.aiInternalKey) {
      headers['X-Internal-Key'] = env.aiInternalKey;
    }

    const res = await fetch(`${env.aiServiceUrl}/predictions/daily`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      aiData = (await res.json()) as AiPredictionResponse;
    }
  } catch {
    return null;
  }

  if (!aiData || typeof aiData.overall_risk_score !== 'number') return null;

  const prediction: DailyPrediction = {
    id: randomUUID(),
    userId,
    predictedFor: aiData.predicted_for || new Date().toISOString().slice(0, 10),
    phase: aiData.phase || 'baseline_gemini',
    trainingDaysCount: aiData.training_days_count ?? readings.length,
    overallRiskScore: aiData.overall_risk_score,
    healthScore: aiData.health_score ?? Math.round((1 - aiData.overall_risk_score) * 100),
    metricScores: {
      bloodPressure: aiData.metric_scores?.blood_pressure,
      glucose: aiData.metric_scores?.glucose,
      heartRate: aiData.metric_scores?.heart_rate,
      sleep: aiData.metric_scores?.sleep,
      movement: aiData.metric_scores?.movement,
    },
    geminiNarrative: aiData.gemini_narrative || '',
    geminiNarrativeAr: aiData.gemini_narrative_ar,
    recommendedActions: Array.isArray(aiData.recommended_actions)
      ? aiData.recommended_actions
      : [],
    recommendedActionsAr: Array.isArray(aiData.recommended_actions_ar)
      ? aiData.recommended_actions_ar
      : undefined,
    createdAt: new Date().toISOString(),
  };

  store.addPrediction(prediction);

  if (aiData.should_trigger_checkin && features.emergencyCheckin) {
    scheduleCheckIn(userId, 'critical_reading');
  }

  if (aiData.should_notify_hospital || aiData.should_notify_family) {
    const level = aiData.risk_level === 'critical' ? 'critical' : 'high';
    const channels: NotificationChannel[] = ['push'];
    const alert: Alert = {
      id: randomUUID(),
      userId,
      level,
      type: 'prediction',
      triggerSource: 'clinical_ai',
      message: `${profile.name}: ${aiData.gemini_narrative}`,
      messageAr: aiData.gemini_narrative_ar,
      channels,
      hospitalNotified: false,
      familyNotified: false,
      createdAt: new Date().toISOString(),
    };

    if (aiData.should_notify_family) {
      const contacts = store.getContactsForUser(userId);
      const deliveries = await notifyFamilyContacts(contacts, alert, {
        whatsappEnabled: features.familyAlertsWhatsapp,
        emailEnabled: features.familyAlertsEmail,
      });

      const sentChannels = new Set<NotificationChannel>();
      for (const d of deliveries) {
        if (d.delivered) {
          sentChannels.add(d.channel);
        }
      }
      alert.familyNotified = deliveries.some((d) => d.delivered);
      if (alert.familyNotified) {
        alert.familyNotifiedAt = alert.createdAt;
        alert.familyNotifiedBy = 'Clinical AI';
      }
      for (const ch of sentChannels) {
        if (!alert.channels.includes(ch)) alert.channels.push(ch);
      }
    }

    if (aiData.should_notify_hospital && features.hospitalSharing) {
      const links = store.listHospitalLinksForPatient(userId, true);
      for (const link of links) {
        emitHospitalAlert?.(link.hospitalId, alert);
        const hosp = store.getHospital(link.hospitalId);
        if (features.hospitalAlertsWhatsapp && hosp?.contactWhatsapp) {
          await sendWhatsAppMessage(hosp.contactWhatsapp, `🏥 DHT Patient Alert: ${alert.message}`, {
            recipientName: hosp.name,
            userId,
            alertId: alert.id,
          });
        }
      }
      alert.hospitalNotified = links.length > 0;
    }

    store.addAlert(alert);
  }

  return prediction;
}
