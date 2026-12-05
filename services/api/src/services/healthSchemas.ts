import { z } from 'zod';
import { ActivityLevelPatchSchema } from './profileHelpers';

/**
 * Shared health-data validation contracts used by both the patient health-data
 * routes and the AI "confirm & log" flow so a proposed reading/meal is validated
 * against exactly the same rules as a manually logged one.
 */

export const ExerciseSessionSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['walking', 'running', 'cycling', 'strength', 'swimming', 'yoga', 'other']),
  customLabel: z.string().trim().max(80).optional(),
  intensity: z.enum(['low', 'moderate', 'high']).optional(),
  title: z.string().trim().min(1).max(160),
  startTime: z.string().min(1),
  durationMinutes: z.number().min(0).max(1440),
  caloriesBurned: z.number().nonnegative().max(15000).optional(),
  distanceKm: z.number().nonnegative().max(1000).optional(),
  steps: z.number().int().nonnegative().max(300000).optional(),
  avgBpm: z.number().int().min(25).max(250).optional(),
  source: z.enum(['manual', 'health_connect', 'device']).optional(),
});

export const ReadingSchema = z.object({
  sourceRecordId: z.string().max(200).optional(),
  timestamp: z.string().optional(),
  bpSystolic: z.number().int().min(40).max(300).optional(),
  bpDiastolic: z.number().int().min(20).max(200).optional(),
  bpm: z.number().int().min(25).max(250).optional(),
  restingBpm: z.number().int().min(25).max(220).optional(),
  glucoseMgDl: z.number().min(20).max(900).optional(),
  spo2: z.number().min(50).max(100).optional(),
  weight: z.number().positive().optional(),
  steps: z.number().int().min(0).optional(),
  activeMinutes: z.number().int().min(0).optional(),
  activityLevel: ActivityLevelPatchSchema,
  activeCaloriesKcal: z.number().nonnegative().max(25000).optional(),
  totalCaloriesKcal: z.number().nonnegative().max(35000).optional(),
  distanceKm: z.number().nonnegative().max(1000).optional(),
  exerciseSessions: z.array(ExerciseSessionSchema).optional(),
  moodScore: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
    .optional(),
  symptoms: z.array(z.string()).optional(),
  medicationTaken: z.boolean().optional(),
  source: z.enum(['manual', 'health_connect', 'device']).default('manual'),
  notes: z.string().optional(),
  fastingStatus: z.enum(['fasting', 'not_fasting', 'ramadan_fasting']).default('not_fasting'),
});

export const SleepSchema = z.object({
  sourceRecordId: z.string().max(200).optional(),
  startTime: z.string(),
  endTime: z.string(),
  durationMinutes: z.number().int().min(0),
  efficiencyPercent: z.number().min(0).max(100).optional(),
  score: z.number().int().min(0).max(100).optional(),
  source: z.enum(['manual', 'health_connect', 'device']).default('manual'),
  stages: z
    .array(
      z.object({
        stage: z.enum(['awake', 'light', 'deep', 'rem']),
        startTime: z.string(),
        durationMinutes: z.number().int().min(0),
      })
    )
    .default([]),
});

export const FoodSchema = z.object({
  sourceRecordId: z.string().max(200).optional(),
  timestamp: z.string().optional(),
  mealType: z.enum(['suhoor', 'breakfast', 'lunch', 'dinner', 'iftar', 'snack']).default('snack'),
  customMealLabel: z.string().trim().min(1).max(80).optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        servingSize: z.number().nonnegative(),
        calories: z.number().nonnegative(),
        carbs: z.number().nonnegative(),
        sodium: z.number().nonnegative(),
        sugar: z.number().nonnegative(),
        saturatedFat: z.number().nonnegative(),
      })
    )
    .default([]),
  totalCalories: z.number().nonnegative(),
  totalCarbs: z.number().nonnegative(),
  totalSodium: z.number().nonnegative(),
  totalSugar: z.number().nonnegative(),
  totalSaturatedFat: z.number().nonnegative(),
  source: z.enum(['manual', 'health_connect', 'gemini_vision']).default('manual'),
  sourceApp: z.string().optional(),
  aiImpactNote: z.string().optional(),
  aiImpactNoteAr: z.string().optional(),
});

export const HealthConnectSyncSchema = z.object({
  detectedNutritionApp: z.string().optional(),
  readings: z.array(ReadingSchema).default([]),
  sleepSessions: z.array(SleepSchema).default([]),
  foodLogs: z.array(FoodSchema).default([]),
});

export type ReadingInput = z.infer<typeof ReadingSchema>;
export type FoodInput = z.infer<typeof FoodSchema>;
