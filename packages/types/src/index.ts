// ─── Enums ───────────────────────────────────────────────────────────────────

export type HospitalStaffRole = 'super_admin' | 'hospital_admin' | 'physician' | 'care_agent';

export type StaffPermission =
  | 'manage_staff'
  | 'edit_patient_clinical'
  | 'edit_patient_basic'
  | 'manage_alerts'
  | 'generate_reports'
  | 'run_ai_commands';

export type UserRole = 'patient' | HospitalStaffRole | 'health_authority';

export type Condition = 'hypertension' | 'diabetes' | 'heart_disease';

export type DiabetesType = 'type_1' | 'type_2' | 'gestational' | 'prediabetes';

export type DataSource = 'manual' | 'health_connect' | 'device';

export type AlertLevel = 'info' | 'warning' | 'high' | 'critical' | 'emergency';

export type NotificationChannel = 'push' | 'whatsapp' | 'sms' | 'email';

export type SleepStage = 'awake' | 'light' | 'deep' | 'rem';

export type FastingStatus = 'fasting' | 'not_fasting' | 'ramadan_fasting';

export type MealType = 'suhoor' | 'breakfast' | 'lunch' | 'dinner' | 'iftar' | 'snack';

export type ExerciseType = 'walking' | 'running' | 'cycling' | 'strength' | 'swimming' | 'yoga' | 'other';

export type ActivityLevel = 'low' | 'moderate' | 'high';

export type NationalIdType = 'national_id' | 'iqama';

export interface ExerciseSession {
  id?: string;
  type: ExerciseType;
  customLabel?: string;
  intensity?: ActivityLevel;
  title: string;
  startTime: string;
  durationMinutes: number;
  caloriesBurned?: number;
  distanceKm?: number;
  steps?: number;
  avgBpm?: number;
  source?: DataSource;
}

// ─── User & Auth ──────────────────────────────────────────────────────────────

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  nameAr?: string;
  phone?: string;
  whatsapp?: string;
  mrn?: string;
  nationalId?: string;
  idType?: NationalIdType;
  gender?: 'male' | 'female';
  dateOfBirth?: string;
  bloodType?: string;
  city?: string;
  timezone?: string;
  timezoneOffsetMinutes?: number;
  age: number;
  weight: number; // kg
  height: number; // cm
  activityLevel?: ActivityLevel;
  conditions: Condition[];
  diabetesType?: DiabetesType;
  allergies?: string[];
  insuranceProvider?: string;
  medications: Medication[];
  emergencyContacts: EmergencyContact[];
  language: 'en' | 'ar';
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface Medication {
  id: string;
  name: string;
  dosage: string;
  frequency: 'once_daily' | 'twice_daily' | 'three_times_daily' | 'as_needed';
  timings: string[]; // e.g. ["08:00", "20:00"]
}

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone?: string; // international format
  whatsapp?: string;
  email?: string;
  notifyOn: AlertLevel[];
}

// ─── Health Readings ──────────────────────────────────────────────────────────

export interface HealthReading {
  id: string;
  userId: string;
  timestamp: string; // ISO 8601
  bpSystolic?: number;
  bpDiastolic?: number;
  bpm?: number;
  restingBpm?: number;
  glucoseMgDl?: number;
  spo2?: number;
  weight?: number;
  steps?: number; // daily movement tracking
  activeMinutes?: number;
  activityLevel?: ActivityLevel;
  activeCaloriesKcal?: number;
  totalCaloriesKcal?: number;
  distanceKm?: number;
  exerciseSessions?: ExerciseSession[];
  moodScore?: 1 | 2 | 3 | 4 | 5;
  symptoms?: string[];
  medicationTaken?: boolean;
  source: DataSource;
  notes?: string;
  fastingStatus: FastingStatus;
}

// ─── Google Health Connect ────────────────────────────────────────────────────

export interface HealthConnectSyncPayload {
  userId: string;
  syncedAt: string;
  readings: (Omit<HealthReading, 'id' | 'userId'> & { sourceRecordId?: string })[];
  sleepSessions: (Omit<SleepSession, 'id' | 'userId'> & { sourceRecordId?: string })[];
  foodLogs: (Omit<FoodLog, 'id' | 'userId'> & { sourceRecordId?: string })[];
  detectedNutritionApp?: string; // e.g., "MyFitnessPal", "Cronometer", "Samsung Health"
}

export interface HealthConnectStatus {
  connected: boolean;
  lastSyncedAt?: string;
  grantedPermissions: string[];
  hasExternalNutritionApp: boolean;
  externalNutritionAppName?: string;
}

// ─── Sleep ────────────────────────────────────────────────────────────────────

export interface SleepSession {
  id: string;
  userId: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  stages: SleepStageSegment[];
  efficiencyPercent?: number;
  score?: number; // 0-100
  source: DataSource;
}

export interface SleepStageSegment {
  stage: SleepStage;
  startTime: string;
  durationMinutes: number;
}

// ─── Nutrition ────────────────────────────────────────────────────────────────

export interface FoodLog {
  id: string;
  userId: string;
  timestamp: string;
  mealType: MealType;
  customMealLabel?: string;
  items: FoodItem[];
  totalCalories: number;
  totalCarbs: number; // grams
  totalSodium: number; // mg
  totalSugar: number; // grams
  totalSaturatedFat: number; // grams
  source: 'manual' | 'health_connect' | 'gemini_vision';
  sourceApp?: string; // if synced from another Health Connect app
  aiImpactNote?: string;
  aiImpactNoteAr?: string;
  imageUrl?: string;
}

export interface FoodItem {
  name: string;
  servingSize: number; // grams
  calories: number;
  carbs: number;
  sodium: number;
  sugar: number;
  saturatedFat: number;
}

// ─── Ramadan ──────────────────────────────────────────────────────────────────

export interface RamadanSettings {
  userId: string;
  enabled: boolean;
  fastingRecommendation?: RamadanRecommendation;
  suhoorTime: string; // "04:30"
  iftarTime: string; // "18:45"
  hydrationReminderEnabled: boolean;
  medicationRemindersAdjusted: boolean;
}

export interface RamadanRecommendation {
  recommended: boolean;
  riskLevel: 'low' | 'moderate' | 'high';
  reasoning: string;
  reasoningAr?: string;
  precautions: string[];
  precautionsAr?: string[];
  conditions: string[];
  generatedAt: string;
}

// ─── AI & Predictions ─────────────────────────────────────────────────────────

export type PredictionPhase = 'baseline_gemini' | 'personalized_lstm';

export interface DailyPrediction {
  id: string;
  userId: string;
  predictedFor: string; // date YYYY-MM-DD
  phase: PredictionPhase;
  trainingDaysCount: number;
  overallRiskScore: number; // 0-1
  healthScore: number; // 0-100 (inverse wellness score for UI)
  metricScores: {
    bloodPressure?: number;
    glucose?: number;
    heartRate?: number;
    sleep?: number;
    movement?: number;
  };
  geminiNarrative: string;
  geminiNarrativeAr?: string;
  recommendedActions: string[];
  recommendedActionsAr?: string[];
  createdAt: string;
}

export interface UserModelMetadata {
  id: string;
  userId: string;
  modelPath: string;
  trainedAt: string;
  daysOfData: number;
  accuracyScore: number;
  baselineStats: {
    bpSystolicMean?: number;
    bpSystolicStd?: number;
    bpDiastolicMean?: number;
    restingBpmMean?: number;
    restingBpmStd?: number;
    glucoseMean?: number;
    glucoseStd?: number;
    sleepMinutesMean?: number;
    stepsMean?: number;
  };
}

export interface AIInsight {
  id: string;
  userId: string;
  type: 'daily_summary' | 'anomaly' | 'trend' | 'meal_analysis' | 'ramadan_check';
  content: string;
  contentAr?: string;
  confidence: number; // 0-1
  createdAt: string;
}

export interface AiCapturedNote {
  id?: string;
  summary: string;
  summaryAr?: string;
  category: 'symptom' | 'medication' | 'lifestyle' | 'ramadan' | 'general';
  severity: 'info' | 'warning' | 'high';
  savedToChart?: boolean;
}

export interface AiProposedReadingLog {
  kind: 'reading';
  confidence: 'high' | 'medium' | 'low';
  summary: string;
  summaryAr?: string;
  bpSystolic?: number;
  bpDiastolic?: number;
  restingBpm?: number;
  bpm?: number;
  glucoseMgDl?: number;
  spo2?: number;
  weight?: number;
  steps?: number;
  activeMinutes?: number;
  activeCaloriesKcal?: number;
  distanceKm?: number;
  fastingStatus?: FastingStatus;
  notes?: string;
  confirmed?: boolean;
  confirmedAt?: string;
}

export interface AiProposedFoodLog {
  kind: 'food';
  confidence: 'high' | 'medium' | 'low';
  summary: string;
  summaryAr?: string;
  mealType: MealType;
  customMealLabel?: string;
  description: string;
  totalCalories: number;
  totalCarbs: number;
  totalSodium: number;
  totalSugar: number;
  totalSaturatedFat: number;
  confirmed?: boolean;
  confirmedAt?: string;
}

export type AiProposedLog = AiProposedReadingLog | AiProposedFoodLog;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  liveAi?: boolean;
  suggestedActions?: string[];
  capturedNote?: AiCapturedNote;
  proposedLogs?: AiProposedLog[];
  imagePreviewLabel?: string;
  createdAt: string;
}

// ─── Alerts ───────────────────────────────────────────────────────────────────

export type AlertTriggerSource =
  | 'manual_sos_button'
  | 'auto_missed_checkin'
  | 'clinical_ai'
  | 'manual_hospital_ping';

export interface Alert {
  id: string;
  userId: string;
  level: AlertLevel;
  type: 'reading_anomaly' | 'missed_checkin' | 'prediction' | 'emergency' | 'ramadan_risk';
  triggerSource?: AlertTriggerSource;
  message: string;
  messageAr?: string;
  channels: NotificationChannel[];
  hospitalNotified: boolean;
  familyNotified: boolean;
  familyNotifiedAt?: string;
  familyNotifiedBy?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  createdAt: string;
}

// ─── Emergency Check-In ───────────────────────────────────────────────────────

export interface CheckInConfig {
  userId: string;
  enabled: boolean;
  intervalHours: 1 | 2 | 4 | 8 | 12;
  gracePeriodMinutes: number;
  sleepAware: boolean; // pauses during sleep window or active Health Connect sleep
  sleepStart: string; // "23:00"
  sleepEnd: string;   // "07:00"
  sleepRoutinePreset?: 'standard' | 'early_bird' | 'night_owl' | 'shift_worker' | 'ramadan_split' | 'custom';
  targetSleepHours?: number;
  timezone?: string;
  timezoneOffsetMinutes?: number;
  wakeUpCheckInEnabled: boolean;
  notifyFamilyOnMiss: boolean;
  notifyHospitalOnMiss: boolean;
  whatsappAlertEnabled: boolean;
}

export interface SosRequestPayload {
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  note?: string;
  symptoms?: string[];
}

export interface NotificationDeliveryResult {
  contactId?: string;
  recipientName: string;
  phone?: string;
  email?: string;
  channel: NotificationChannel;
  status:
    | 'accepted'
    | 'queued'
    | 'sending'
    | 'sent'
    | 'delivered'
    | 'read'
    | 'failed'
    | 'undelivered'
    | 'canceled'
    | 'unconfigured_simulated';
  delivered?: boolean;
  providerId?: string;
  error?: string;
  waMeLink?: string;
}

export interface NotificationDeliveryStatusRecord {
  providerId: string;
  userId: string;
  alertId?: string;
  contactId?: string;
  channel: NotificationChannel;
  status: NotificationDeliveryResult['status'];
  errorCode?: string;
  updatedAt: string;
}

export interface SosDispatchResponse {
  sosId: string;
  alert: Alert;
  hospitalNotified: boolean;
  wsRecipientsCount: number;
  deliveries: NotificationDeliveryResult[];
  createdAt: string;
}

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  hospitalId?: string;
  permissions?: StaffPermission[];
  email: string;
  exp: number;
}

export interface CheckInEvent {
  id: string;
  userId: string;
  triggerReason: 'scheduled' | 'critical_reading' | 'wake_up';
  scheduledAt: string;
  respondedAt?: string;
  pausedForSleep: boolean;
  missed: boolean;
  alertSent: boolean;
}

// ─── Feature Toggles ─────────────────────────────────────────────────────────

export interface FeatureToggles {
  userId: string;
  healthConnectSync: boolean;
  aiPredictions: boolean;
  hospitalSharing: boolean;
  emergencyCheckin: boolean;
  familyAlertsWhatsapp: boolean;
  familyAlertsEmail: boolean;
  hospitalAlertsWhatsapp: boolean;
  dailyReminders: boolean;
  sleepTracking: boolean;
  nutritionTracking: boolean;
  ramadanMode: boolean;
  geminiChat: boolean;
}

// ─── Hospital ─────────────────────────────────────────────────────────────────

export interface Hospital {
  id: string;
  name: string;
  nameAr?: string;
  type: 'hospital' | 'clinic' | 'health_authority';
  country: string;
  city: string;
  contactEmail: string;
  contactWhatsapp?: string;
}

export interface HospitalPatientLink {
  hospitalId: string;
  patientId: string;
  physicianId?: string;
  assignedAt: string;
  active: boolean;
}

export interface PhysicianNote {
  id: string;
  hospitalId: string;
  patientId: string;
  authorId: string;
  authorName: string;
  note: string;
  source?: 'clinician' | 'ai_patient_chat';
  category?: 'symptom' | 'medication' | 'lifestyle' | 'ramadan' | 'general';
  createdAt: string;
}

export interface TimelinePoint {
  day: string;
  timestamp?: string;
  bpSystolic: number;
  bpDiastolic: number;
  glucose: number;
  restingBpm: number;
  sleepHours: number;
  steps: number;
  activeCaloriesKcal?: number;
  distanceKm?: number;
  riskPercent: number;
}

export interface PatientRiskSummary {
  userId: string;
  mrn?: string;
  nationalId?: string;
  idType?: NationalIdType;
  email?: string;
  phone?: string;
  whatsapp?: string;
  name: string;
  nameAr?: string;
  age: number;
  gender?: 'male' | 'female';
  dateOfBirth?: string;
  bloodType?: string;
  city?: string;
  weight?: number;
  height?: number;
  insuranceProvider?: string;
  primaryPhysician?: string;
  activityLevel?: ActivityLevel;
  allergies?: string[];
  medications?: Medication[];
  emergencyContacts?: EmergencyContact[];
  conditions: Condition[];
  diabetesType?: DiabetesType;
  currentRiskScore: number;
  healthScore: number;
  lastReading?: HealthReading;
  lastSleep?: SleepSession;
  lastPrediction?: DailyPrediction;
  foodLogs?: FoodLog[];
  sleepSessions?: SleepSession[];
  activeAlerts: Alert[];
  ramadanMode: boolean;
  fastingRecommended?: boolean;
  ramadanReasoning?: string;
  ramadanReasoningAr?: string;
  ramadanPrecautions?: string[];
  ramadanPrecautionsAr?: string[];
  externalNutritionApp?: string;
  checkInStatus?: {
    enabled?: boolean;
    emergencyCheckinFeatureEnabled?: boolean;
    intervalHours?: 1 | 2 | 4 | 8 | 12;
    gracePeriodMinutes?: number;
    sleepAwareEnabled: boolean;
    sleepWindow: string;
    lastRespondedAt?: string;
    status: 'responded' | 'paused_sleeping' | 'missed';
    pendingEventId?: string;
  };
  timeline?: TimelinePoint[];
  notes?: {
    id: string;
    author: string;
    text: string;
    source?: 'clinician' | 'ai_patient_chat';
    category?: 'symptom' | 'medication' | 'lifestyle' | 'ramadan' | 'general';
    createdAt: string;
  }[];
}

export interface HospitalStaffSession {
  id: string;
  email: string;
  name: string;
  title: string;
  department: string;
  hospitalId: string;
  hospitalName: string;
  role: HospitalStaffRole;
  permissions?: StaffPermission[];
  active?: boolean;
  createdAt?: string;
}

export interface ClinicalReport {
  id: string;
  locale?: 'en' | 'ar';
  patientId: string;
  patientName: string;
  mrn?: string;
  generatedAt: string;
  generatedBy: string;
  hospitalName: string;
  scope: 'full' | 'executive' | 'ramadan_nutrition';
  summaryTitle: string;
  riskLevel: 'low' | 'moderate' | 'high' | 'critical';
  overallRiskScore: number;
  healthScore: number;
  executiveSummary: string;
  vitalsSnapshot: {
    bp?: string;
    restingBpm?: number;
    glucoseMgDl?: number;
    spo2?: number;
    sleepHours?: string;
    sleepScore?: number;
    steps?: number;
  };
  keyTrends: string[];
  sleepAnalysis: string;
  nutritionAnalysis: string;
  ramadanAssessment: string;
  recommendations: string[];
  physicianNotesSummary: string;
  sourceModel: string;
}

export interface HospitalAiChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface HospitalAiChatRequest {
  message: string;
  history?: HospitalAiChatMessageInput[];
  locale?: 'en' | 'ar';
}

export type HospitalAiCommandType =
  | 'open_patient_tab'
  | 'open_report_tab'
  | 'open_alerts_view'
  | 'select_patient_spotlight'
  | 'set_chart_mode'
  | 'acknowledge_alert'
  | 'notify_family'
  | 'add_physician_note'
  | 'update_patient_fields'
  | 'generate_report'
  | 'create_staff_member';

export interface HospitalAiCommandProposal {
  id: string;
  type: HospitalAiCommandType;
  title: string;
  titleAr?: string;
  description: string;
  descriptionAr?: string;
  kind: 'navigation' | 'mutation';
  requiredPermission?: StaffPermission;
  allowedForCurrentUser?: boolean;
  executed?: boolean;
  executedAt?: string;
  executionResult?: string;
  params: Record<string, unknown>;
}

export interface HospitalAiChatResponse {
  id: string;
  role: 'assistant';
  content: string;
  reply: string;
  liveAi: boolean;
  mode: 'global' | 'patient';
  patientId?: string;
  referencedPatients?: {
    userId: string;
    name: string;
    nameAr?: string;
    mrn?: string;
    riskScore: number;
  }[];
  suggestedFollowUps?: string[];
  proposedCommands?: HospitalAiCommandProposal[];
  modelUsed?: string;
  createdAt: string;
}

export interface PersistedHospitalChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  liveAi?: boolean;
  modelUsed?: string;
  referencedPatients?: HospitalAiChatResponse['referencedPatients'];
  suggestedFollowUps?: string[];
  proposedCommands?: HospitalAiCommandProposal[];
  createdAt: string;
}

export interface HospitalAiChatHistoryResponse {
  sessionKey: string;
  mode: 'global' | 'patient';
  patientId?: string;
  messages: PersistedHospitalChatMessage[];
}

// ─── Care Team Messaging (patient ↔ clinician) ───────────────────────────────

export type CareMessageSenderRole = 'patient' | 'clinician';

export interface CareMessage {
  id: string;
  hospitalId: string;
  patientId: string;
  senderId: string;
  senderRole: CareMessageSenderRole;
  senderName: string;
  content: string;
  createdAt: string;
  readAt?: string;
}

export interface CareThreadSummary {
  hospitalId: string;
  hospitalName: string;
  patientId: string;
  patientName: string;
  patientNameAr?: string;
  lastMessage?: CareMessage;
  unreadCount: number;
}
