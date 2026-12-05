import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { ExerciseSession, FoodLog, HealthReading, SleepSession } from '@dht/types';
import { requireAuth, requirePatientOrLinkedDoctor } from '../middleware/auth';
import { runPredictionAndDispatchAlerts } from '../services/aiBridge';
import type { EmitHospitalAlertFn } from '../services/checkinScheduler';
import type { EmitPatientUpdatedFn } from '../index';
import {
  ExerciseSessionSchema,
  FoodSchema,
  HealthConnectSyncSchema,
  ReadingSchema,
  SleepSchema,
} from '../services/healthSchemas';
import { getStore } from '../store/sqliteStore';

export function createHealthDataRouter(
  emitHospitalAlert?: EmitHospitalAlertFn,
  emitPatientUpdated?: EmitPatientUpdatedFn
): Router {
  const router = Router();

  router.use(requireAuth);

  function normalizeExerciseSessions(
    sessions: z.infer<typeof ExerciseSessionSchema>[] | undefined,
    fallbackSource: 'manual' | 'health_connect' | 'device'
  ): ExerciseSession[] | undefined {
    return sessions?.map((s) => ({
      ...s,
      id: s.id || randomUUID(),
      customLabel: s.customLabel?.trim() || undefined,
      source: s.source || fallbackSource,
    }));
  }

  router.post('/:userId/readings', requirePatientOrLinkedDoctor, async (req, res) => {
    const { userId } = req.params;
    const parsed = ReadingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { activityLevel, exerciseSessions, ...restReading } = parsed.data;
    const reading: HealthReading = {
      id: randomUUID(),
      userId,
      timestamp: parsed.data.timestamp || new Date().toISOString(),
      ...restReading,
      ...(activityLevel ? { activityLevel } : {}),
      exerciseSessions: normalizeExerciseSessions(exerciseSessions, parsed.data.source),
    };

    getStore().addReading(reading);

    const prediction = await runPredictionAndDispatchAlerts(userId, emitHospitalAlert);
    emitPatientUpdated?.(userId, 'reading');
    res.status(201).json({ reading, prediction });
  });

  router.post('/:userId/sleep', requirePatientOrLinkedDoctor, (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    const features = store.getOrInitFeatures(userId);
    if (!features.sleepTracking) {
      res.status(403).json({ error: 'Sleep tracking is turned off by user' });
      return;
    }

    const parsed = SleepSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const session: SleepSession = { id: randomUUID(), userId, ...parsed.data };
    store.addSleepSession(session);
    emitPatientUpdated?.(userId, 'sleep');
    res.status(201).json({ session });
  });

  router.post('/:userId/food', requirePatientOrLinkedDoctor, (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    const features = store.getOrInitFeatures(userId);
    if (!features.nutritionTracking) {
      res.status(403).json({ error: 'Nutrition tracking is turned off by user' });
      return;
    }

    const parsed = FoodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const log: FoodLog = {
      id: randomUUID(),
      userId,
      timestamp: parsed.data.timestamp || new Date().toISOString(),
      ...parsed.data,
    };
    store.addFoodLog(log);
    emitPatientUpdated?.(userId, 'food');
    res.status(201).json({ log });
  });

  router.post('/:userId/sync-health-connect', requirePatientOrLinkedDoctor, async (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    const features = store.getOrInitFeatures(userId);
    if (!features.healthConnectSync) {
      res.status(403).json({ error: 'Health Connect sync is turned off by user' });
      return;
    }

    const parsed = HealthConnectSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { detectedNutritionApp, readings, sleepSessions, foodLogs } = parsed.data;
    const existingRecordIds = new Set([
      ...store.listReadings(userId).map((record) => record.id),
      ...store.listSleepSessions(userId).map((record) => record.id),
      ...store.listFoodLogs(userId).map((record) => record.id),
    ]);
    let hasNewRecords = false;
    const trackNewRecord = (recordId: string) => {
      if (existingRecordIds.has(recordId)) return;
      existingRecordIds.add(recordId);
      hasNewRecords = true;
    };

    store.runInTransaction(() => {
      if (detectedNutritionApp) {
        store.setExternalNutritionApp(userId, detectedNutritionApp);
      }

      for (const r of readings) {
        const { activityLevel, exerciseSessions, sourceRecordId, ...restReading } = r;
        const id = sourceRecordId
          ? `health-connect:${userId}:${sourceRecordId}`
          : randomUUID();
        trackNewRecord(id);
        store.addReading({
          id,
          userId,
          timestamp: r.timestamp || new Date().toISOString(),
          ...restReading,
          ...(activityLevel ? { activityLevel } : {}),
          exerciseSessions: normalizeExerciseSessions(exerciseSessions, 'health_connect'),
          source: 'health_connect',
        });
      }

      if (features.sleepTracking) {
        for (const s of sleepSessions) {
          const { sourceRecordId, ...session } = s;
          const id = sourceRecordId
            ? `health-connect:${userId}:${sourceRecordId}`
            : randomUUID();
          trackNewRecord(id);
          store.addSleepSession({
            id,
            userId,
            ...session,
            source: 'health_connect',
          });
        }
      }

      if (features.nutritionTracking) {
        for (const f of foodLogs) {
          const { sourceRecordId, ...foodLog } = f;
          const id = sourceRecordId
            ? `health-connect:${userId}:${sourceRecordId}`
            : randomUUID();
          trackNewRecord(id);
          store.addFoodLog({
            id,
            userId,
            timestamp: foodLog.timestamp || new Date().toISOString(),
            ...foodLog,
            source: 'health_connect',
            sourceApp: f.sourceApp || detectedNutritionApp,
          });
        }
      }
    });

    const prediction = hasNewRecords
      ? await runPredictionAndDispatchAlerts(userId, emitHospitalAlert)
      : null;
    emitPatientUpdated?.(userId, 'health_connect');
    const savedApp = detectedNutritionApp || store.getExternalNutritionApp(userId);
    res.json({
      synced: {
        readings: readings.length,
        sleepSessions: features.sleepTracking ? sleepSessions.length : 0,
        foodLogs: features.nutritionTracking ? foodLogs.length : 0,
      },
      hasExternalNutritionApp: Boolean(savedApp),
      externalNutritionAppName: savedApp,
      prediction,
    });
  });

  router.get('/:userId/overview', requirePatientOrLinkedDoctor, (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    res.json({
      readings: store.listReadings(userId),
      sleepSessions: store.listSleepSessions(userId),
      foodLogs: store.listFoodLogs(userId),
      predictions: store.listPredictions(userId),
      alerts: store.listAlerts(userId),
      externalNutritionApp: store.getExternalNutritionApp(userId) ?? null,
    });
  });

  return router;
}
