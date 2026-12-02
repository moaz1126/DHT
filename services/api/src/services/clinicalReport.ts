import type { ClinicalReport, UserProfile } from '@dht/types';
import { env } from '../config/env';
import type { SqliteStore } from '../store/sqliteStore';
import {
  type AiWeeklyReportPayload,
  buildBilingualClinicalReport,
  buildClinicalReportAiPayload,
} from './hospitalAi';

export interface GenerateClinicalReportParams {
  store: SqliteStore;
  hospitalId: string;
  patientId: string;
  profile: UserProfile;
  author: string;
  scope: ClinicalReport['scope'];
  locale: 'en' | 'ar';
}

/**
 * Single implementation of clinical report generation shared by the hospital
 * report route and the AI `generate_report` command.
 */
export async function generateClinicalReport(
  params: GenerateClinicalReportParams
): Promise<{ report: ClinicalReport; liveAi: boolean }> {
  const { store, hospitalId, patientId, profile, author, scope, locale } = params;

  const hospital = store.getHospital(hospitalId);
  const readings = store.listReadings(patientId);
  const sleeps = store.listSleepSessions(patientId);
  const foods = store.listFoodLogs(patientId);
  const preds = store.listPredictions(patientId);
  const lastPred = preds[preds.length - 1];
  const ramadan = store.getRamadanSettings(patientId);
  const notes = store.listPhysicianNotes(hospitalId, patientId);

  const aiPayload = buildClinicalReportAiPayload({
    locale,
    profile,
    readings,
    sleeps,
    foods,
    ramadan,
  });

  let aiReport: AiWeeklyReportPayload | null = null;
  let liveAi = false;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.aiInternalKey) {
      headers['X-Internal-Key'] = env.aiInternalKey;
    }

    const aiRes = await fetch(`${env.aiServiceUrl}/insights/weekly-report`, {
      method: 'POST',
      headers,
      body: JSON.stringify(aiPayload),
    });
    if (aiRes.ok) {
      aiReport = (await aiRes.json()) as AiWeeklyReportPayload;
      liveAi = true;
    }
  } catch {
    liveAi = false;
  }

  const report = buildBilingualClinicalReport({
    locale,
    scope,
    author,
    hospital,
    profile,
    readings,
    sleeps,
    foods,
    lastPred,
    ramadan,
    notes,
    aiReport,
  });

  return { report, liveAi };
}
