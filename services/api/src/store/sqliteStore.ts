import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type {
  ActivityLevel,
  AiCapturedNote,
  AiProposedLog,
  Alert,
  AlertTriggerSource,
  CareMessage,
  CheckInConfig,
  CheckInEvent,
  Condition,
  DailyPrediction,
  EmergencyContact,
  ExerciseSession,
  FeatureToggles,
  FoodLog,
  HealthReading,
  Hospital,
  HospitalAiChatResponse,
  HospitalAiCommandProposal,
  HospitalPatientLink,
  HospitalStaffRole,
  HospitalStaffSession,
  Medication,
  NationalIdType,
  NotificationChannel,
  NotificationDeliveryResult,
  NotificationDeliveryStatusRecord,
  PhysicianNote,
  RamadanRecommendation,
  RamadanSettings,
  SleepSession,
  SleepStageSegment,
  StaffPermission,
  UserProfile,
  UserRole,
} from '@dht/types';
import { env } from '../config/env';
import { normalizePhoneE164 } from '../services/phoneNumbers';
import { isHospitalStaffRole, resolveStaffPermissions } from '../services/permissions';
import { mirrorToSupabase } from './supabaseClient';

export interface StaffAccountRecord extends HospitalStaffSession {
  passwordHash: string;
  createdAt: string;
  createdBy?: string;
}

export interface CreateStaffAccountInput {
  id?: string;
  email: string;
  passwordHash: string;
  name: string;
  title: string;
  department: string;
  hospitalId: string;
  hospitalName: string;
  role: HospitalStaffRole;
  permissions?: StaffPermission[];
  active?: boolean;
  createdBy?: string;
  createdAt?: string;
}

export function toStaffSession(record: StaffAccountRecord): HospitalStaffSession {
  const role: HospitalStaffRole = isHospitalStaffRole(record.role) ? record.role : 'physician';
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    title: record.title,
    department: record.department,
    hospitalId: record.hospitalId,
    hospitalName: record.hospitalName,
    role,
    permissions: resolveStaffPermissions(role, record.permissions),
    active: record.active !== false,
    createdAt: record.createdAt,
  };
}

export interface PendingPhotoUploadRecord {
  uploadTicket: string;
  uploadCode: string;
  userId: string;
  status: 'pending' | 'ready' | 'expired' | 'consumed';
  imageBase64?: string;
  imageMimeType?: string;
  caption?: string;
  fileName?: string;
  createdAt: string;
  expiresAt: string;
  uploadedAt?: string;
  consumedAt?: string;
}

export interface HospitalRecord extends Hospital {
  pairCode?: string;
  createdAt?: string;
}

export interface ProfileAuthRecord {
  profile: UserProfile;
  passwordHash?: string;
}

export interface SaveProfileOptions {
  passwordHash?: string | null;
  fallbackWhatsappToPhone?: boolean;
}

export interface SosEventRecord {
  id: string;
  userId: string;
  alertId: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  note?: string;
  symptoms?: string[];
  hospitalNotified: boolean;
  wsRecipientsCount: number;
  deliveries: NotificationDeliveryResult[];
  createdAt: string;
}

export interface PushDeviceRecord {
  userId: string;
  token: string;
  platform: 'android';
  createdAt: string;
  updatedAt: string;
}

export interface SaveNotificationDeliveryInput {
  providerId: string;
  userId?: string;
  alertId?: string;
  contactId?: string;
  channel: NotificationChannel;
  status: NotificationDeliveryResult['status'];
  errorCode?: string;
  familyContact?: boolean;
}

export interface StoredAiChatMessage {
  id: string;
  sessionKey: string;
  role: 'user' | 'assistant';
  content: string;
  liveAi?: boolean;
  modelUsed?: string;
  referencedPatients?: HospitalAiChatResponse['referencedPatients'];
  suggestedFollowUps?: string[];
  suggestedActions?: string[];
  capturedNote?: AiCapturedNote;
  proposedLogs?: AiProposedLog[];
  proposedCommands?: HospitalAiCommandProposal[];
  imagePreviewLabel?: string;
  createdAt: string;
}

export interface AppendChatMessageInput {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  liveAi?: boolean;
  modelUsed?: string;
  referencedPatients?: HospitalAiChatResponse['referencedPatients'];
  suggestedFollowUps?: string[];
  suggestedActions?: string[];
  capturedNote?: AiCapturedNote;
  proposedLogs?: AiProposedLog[];
  proposedCommands?: HospitalAiCommandProposal[];
  imagePreviewLabel?: string;
  createdAt?: string;
}

export function defaultFeatureToggles(userId: string): FeatureToggles {
  return {
    userId,
    healthConnectSync: true,
    aiPredictions: true,
    hospitalSharing: true,
    emergencyCheckin: true,
    familyAlertsWhatsapp: true,
    familyAlertsEmail: true,
    hospitalAlertsWhatsapp: false,
    dailyReminders: true,
    sleepTracking: true,
    nutritionTracking: true,
    ramadanMode: false,
    geminiChat: true,
  };
}

export function defaultCheckInConfig(userId: string): CheckInConfig {
  return {
    userId,
    enabled: true,
    intervalHours: 4,
    gracePeriodMinutes: 15,
    sleepAware: true,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    sleepRoutinePreset: 'standard',
    targetSleepHours: 8,
    timezone: 'Asia/Riyadh',
    timezoneOffsetMinutes: 180,
    wakeUpCheckInEnabled: true,
    notifyFamilyOnMiss: true,
    notifyHospitalOnMiss: true,
    whatsappAlertEnabled: true,
  };
}

type Row = Record<string, SQLOutputValue>;

function asString(val: SQLOutputValue): string {
  return typeof val === 'string' ? val : String(val ?? '');
}

function asOptString(val: SQLOutputValue): string | undefined {
  return typeof val === 'string' ? val : undefined;
}

function asNumber(val: SQLOutputValue): number {
  return typeof val === 'number' ? val : Number(val ?? 0);
}

function asOptNumber(val: SQLOutputValue): number | undefined {
  return typeof val === 'number' ? val : undefined;
}

function asBool(val: SQLOutputValue): boolean {
  return Number(val) === 1;
}

function asOptBool(val: SQLOutputValue): boolean | undefined {
  return val === null || val === undefined ? undefined : Number(val) === 1;
}

function parseJson<T>(val: SQLOutputValue, fallback: T): T {
  if (typeof val !== 'string' || !val) return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function parseOptJson<T>(val: SQLOutputValue): T | undefined {
  if (typeof val !== 'string' || !val) return undefined;
  try {
    return JSON.parse(val) as T;
  } catch {
    return undefined;
  }
}

function asOptActivityLevel(val: SQLOutputValue): ActivityLevel | undefined {
  return val === 'low' || val === 'moderate' || val === 'high' ? val : undefined;
}

function asOptNationalIdType(val: SQLOutputValue): NationalIdType | undefined {
  return val === 'national_id' || val === 'iqama' ? val : undefined;
}

function asOptAlertTriggerSource(val: SQLOutputValue): AlertTriggerSource | undefined {
  return val === 'manual_sos_button' ||
    val === 'auto_missed_checkin' ||
    val === 'clinical_ai' ||
    val === 'manual_hospital_ping'
    ? val
    : undefined;
}

export class SqliteStore {
  public readonly dbPath: string;
  private db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string = process.env.DHT_DB_PATH?.trim() || env.dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:' && !dbPath.startsWith('file::memory:')) {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    if (this.dbPath !== ':memory:' && !this.dbPath.startsWith('file::memory:')) {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hospitals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_ar TEXT,
        type TEXT NOT NULL,
        country TEXT NOT NULL,
        city TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        contact_whatsapp TEXT,
        pair_code TEXT UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_accounts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        department TEXT NOT NULL,
        hospital_id TEXT NOT NULL,
        hospital_name TEXT NOT NULL,
        role TEXT NOT NULL,
        permissions_json TEXT,
        active INTEGER DEFAULT 1,
        created_by TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        name_ar TEXT,
        phone TEXT,
        whatsapp TEXT,
        mrn TEXT,
        national_id TEXT,
        id_type TEXT,
        gender TEXT,
        date_of_birth TEXT,
        blood_type TEXT,
        city TEXT,
        timezone TEXT,
        timezone_offset_minutes INTEGER,
        age INTEGER NOT NULL,
        weight REAL NOT NULL,
        height REAL NOT NULL,
        activity_level TEXT,
        conditions_json TEXT NOT NULL,
        diabetes_type TEXT,
        allergies_json TEXT NOT NULL,
        insurance_provider TEXT,
        medications_json TEXT NOT NULL,
        emergency_contacts_json TEXT NOT NULL,
        language TEXT NOT NULL,
        onboarding_completed INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone);
      CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);

      CREATE TABLE IF NOT EXISTS hospital_links (
        hospital_id TEXT NOT NULL,
        patient_id TEXT NOT NULL,
        physician_id TEXT,
        assigned_at TEXT NOT NULL,
        active INTEGER NOT NULL,
        PRIMARY KEY (hospital_id, patient_id)
      );
      CREATE INDEX IF NOT EXISTS idx_hospital_links_patient ON hospital_links(patient_id);

      CREATE TABLE IF NOT EXISTS health_readings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        bp_systolic INTEGER,
        bp_diastolic INTEGER,
        bpm INTEGER,
        resting_bpm INTEGER,
        glucose_mg_dl REAL,
        spo2 REAL,
        weight REAL,
        steps INTEGER,
        active_minutes INTEGER,
        activity_level TEXT,
        active_calories_kcal REAL,
        total_calories_kcal REAL,
        distance_km REAL,
        exercise_sessions_json TEXT,
        mood_score INTEGER,
        symptoms_json TEXT,
        medication_taken INTEGER,
        source TEXT NOT NULL,
        notes TEXT,
        fasting_status TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_health_readings_user_ts ON health_readings(user_id, timestamp);

      CREATE TABLE IF NOT EXISTS sleep_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        stages_json TEXT NOT NULL,
        efficiency_percent REAL,
        score INTEGER,
        source TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sleep_sessions_user_end ON sleep_sessions(user_id, end_time);

      CREATE TABLE IF NOT EXISTS food_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        meal_type TEXT NOT NULL,
        custom_meal_label TEXT,
        items_json TEXT NOT NULL,
        total_calories REAL NOT NULL,
        total_carbs REAL NOT NULL,
        total_sodium REAL NOT NULL,
        total_sugar REAL NOT NULL,
        total_saturated_fat REAL NOT NULL,
        source TEXT NOT NULL,
        source_app TEXT,
        ai_impact_note TEXT,
        ai_impact_note_ar TEXT,
        image_url TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_food_logs_user_ts ON food_logs(user_id, timestamp);

      CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        predicted_for TEXT NOT NULL,
        phase TEXT NOT NULL,
        training_days_count INTEGER NOT NULL,
        overall_risk_score REAL NOT NULL,
        health_score INTEGER NOT NULL,
        metric_scores_json TEXT NOT NULL,
        gemini_narrative TEXT NOT NULL,
        gemini_narrative_ar TEXT,
        recommended_actions_json TEXT NOT NULL,
        recommended_actions_ar_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_predictions_user_created ON predictions(user_id, created_at);

      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        level TEXT NOT NULL,
        type TEXT NOT NULL,
        trigger_source TEXT,
        message TEXT NOT NULL,
        message_ar TEXT,
        channels_json TEXT NOT NULL,
        hospital_notified INTEGER NOT NULL,
        family_notified INTEGER NOT NULL,
        family_notified_at TEXT,
        family_notified_by TEXT,
        acknowledged_at TEXT,
        acknowledged_by TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_alerts_user_created ON alerts(user_id, created_at);

      CREATE TABLE IF NOT EXISTS feature_toggles (
        user_id TEXT PRIMARY KEY,
        health_connect_sync INTEGER NOT NULL,
        ai_predictions INTEGER NOT NULL,
        hospital_sharing INTEGER NOT NULL,
        emergency_checkin INTEGER NOT NULL,
        family_alerts_whatsapp INTEGER NOT NULL,
        family_alerts_sms INTEGER NOT NULL,
        family_alerts_email INTEGER NOT NULL DEFAULT 1,
        hospital_alerts_whatsapp INTEGER NOT NULL,
        daily_reminders INTEGER NOT NULL,
        sleep_tracking INTEGER NOT NULL,
        nutrition_tracking INTEGER NOT NULL,
        ramadan_mode INTEGER NOT NULL,
        gemini_chat INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS checkin_configs (
        user_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL,
        interval_hours INTEGER NOT NULL,
        grace_period_minutes INTEGER NOT NULL,
        sleep_aware INTEGER NOT NULL,
        sleep_start TEXT NOT NULL,
        sleep_end TEXT NOT NULL,
        sleep_routine_preset TEXT,
        target_sleep_hours REAL,
        timezone TEXT,
        timezone_offset_minutes INTEGER,
        wake_up_checkin_enabled INTEGER NOT NULL,
        notify_family_on_miss INTEGER NOT NULL,
        notify_hospital_on_miss INTEGER NOT NULL,
        whatsapp_alert_enabled INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS checkin_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        trigger_reason TEXT NOT NULL,
        scheduled_at TEXT NOT NULL,
        responded_at TEXT,
        paused_for_sleep INTEGER NOT NULL,
        missed INTEGER NOT NULL,
        alert_sent INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_checkin_events_user_sched ON checkin_events(user_id, scheduled_at);

      CREATE TABLE IF NOT EXISTS ramadan_settings (
        user_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL,
        fasting_recommendation_json TEXT,
        suhoor_time TEXT NOT NULL,
        iftar_time TEXT NOT NULL,
        hydration_reminder_enabled INTEGER NOT NULL,
        medication_reminders_adjusted INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS physician_notes (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        patient_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        note TEXT NOT NULL,
        source TEXT DEFAULT 'clinician',
        category TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_physician_notes_hp ON physician_notes(hospital_id, patient_id, created_at);

      CREATE TABLE IF NOT EXISTS sos_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        alert_id TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        accuracy_meters REAL,
        note TEXT,
        symptoms_json TEXT,
        hospital_notified INTEGER NOT NULL,
        ws_recipients_count INTEGER NOT NULL,
        deliveries_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sos_events_user_created ON sos_events(user_id, created_at);

      CREATE TABLE IF NOT EXISTS notification_deliveries (
        provider_id TEXT PRIMARY KEY,
        user_id TEXT,
        alert_id TEXT,
        contact_id TEXT,
        channel TEXT,
        status TEXT NOT NULL,
        error_code TEXT,
        family_contact INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_user_updated
        ON notification_deliveries(user_id, updated_at);

      CREATE TABLE IF NOT EXISTS push_devices (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_push_devices_user ON push_devices(user_id);

      CREATE TABLE IF NOT EXISTS external_nutrition_apps (
        user_id TEXT PRIMARY KEY,
        app_name TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_chat_messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT UNIQUE NOT NULL,
        session_key TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        live_ai INTEGER DEFAULT 0,
        model_used TEXT,
        referenced_patients_json TEXT,
        suggested_follow_ups_json TEXT,
        suggested_actions_json TEXT,
        captured_note_json TEXT,
        proposed_logs_json TEXT,
        proposed_commands_json TEXT,
        image_preview_label TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_session_seq ON ai_chat_messages(session_key, seq);

      CREATE TABLE IF NOT EXISTS pending_photo_uploads (
        upload_ticket TEXT PRIMARY KEY,
        upload_code TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL,
        image_base64 TEXT,
        image_mime_type TEXT,
        caption TEXT,
        file_name TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        uploaded_at TEXT,
        consumed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pending_photo_uploads_code ON pending_photo_uploads(upload_code);
      CREATE INDEX IF NOT EXISTS idx_pending_photo_uploads_user ON pending_photo_uploads(user_id);

      CREATE TABLE IF NOT EXISTS care_messages (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        patient_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_care_messages_patient ON care_messages(patient_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_care_messages_hospital ON care_messages(hospital_id, patient_id, created_at);
    `);

    // Non-destructive column migrations for existing SQLite databases.
    this.ensureColumns('staff_accounts', [
      { name: 'permissions_json', definition: 'TEXT' },
      { name: 'active', definition: 'INTEGER DEFAULT 1' },
      { name: 'created_by', definition: 'TEXT' },
    ]);
    this.ensureColumns('profiles', [
      { name: 'id_type', definition: 'TEXT' },
      { name: 'activity_level', definition: 'TEXT' },
    ]);
    this.ensureColumns('alerts', [
      { name: 'trigger_source', definition: 'TEXT' },
      { name: 'family_notified_at', definition: 'TEXT' },
      { name: 'family_notified_by', definition: 'TEXT' },
    ]);
    this.ensureColumns('health_readings', [
      { name: 'active_calories_kcal', definition: 'REAL' },
      { name: 'total_calories_kcal', definition: 'REAL' },
      { name: 'distance_km', definition: 'REAL' },
      { name: 'exercise_sessions_json', definition: 'TEXT' },
      { name: 'activity_level', definition: 'TEXT' },
    ]);
    this.ensureColumns('food_logs', [
      { name: 'custom_meal_label', definition: 'TEXT' },
      { name: 'ai_impact_note_ar', definition: 'TEXT' },
    ]);
    this.ensureColumns('predictions', [
      { name: 'recommended_actions_ar_json', definition: 'TEXT' },
    ]);
    this.ensureColumns('checkin_configs', [
      { name: 'sleep_routine_preset', definition: 'TEXT' },
      { name: 'target_sleep_hours', definition: 'REAL' },
    ]);
    this.ensureColumns('physician_notes', [
      { name: 'source', definition: "TEXT DEFAULT 'clinician'" },
      { name: 'category', definition: 'TEXT' },
    ]);
    this.ensureColumns('ai_chat_messages', [
      { name: 'captured_note_json', definition: 'TEXT' },
      { name: 'proposed_logs_json', definition: 'TEXT' },
      { name: 'proposed_commands_json', definition: 'TEXT' },
      { name: 'image_preview_label', definition: 'TEXT' },
    ]);
    this.ensureColumns('feature_toggles', [
      { name: 'family_alerts_sms', definition: 'INTEGER NOT NULL DEFAULT 0' },
      { name: 'family_alerts_email', definition: 'INTEGER NOT NULL DEFAULT 1' },
    ]);
    this.db.prepare('UPDATE feature_toggles SET family_alerts_sms = 0').run();
  }

  private ensureColumns(
    table: string,
    additions: Array<{ name: string; definition: string }>
  ): void {
    const existingCols = new Set(
      this.db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((col) => asString(col.name))
    );
    for (const col of additions) {
      if (!existingCols.has(col.name)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col.name} ${col.definition};`);
      }
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }

  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = fn();
      this.db.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if transaction was already closed
      }
      throw err;
    }
  }

  clearAllTables(): void {
    this.db.exec(`
      DELETE FROM staff_accounts;
      DELETE FROM hospitals;
      DELETE FROM profiles;
      DELETE FROM hospital_links;
      DELETE FROM health_readings;
      DELETE FROM sleep_sessions;
      DELETE FROM food_logs;
      DELETE FROM predictions;
      DELETE FROM alerts;
      DELETE FROM feature_toggles;
      DELETE FROM checkin_configs;
      DELETE FROM checkin_events;
      DELETE FROM ramadan_settings;
      DELETE FROM physician_notes;
      DELETE FROM sos_events;
      DELETE FROM notification_deliveries;
      DELETE FROM external_nutrition_apps;
      DELETE FROM ai_chat_messages;
      DELETE FROM pending_photo_uploads;
      DELETE FROM care_messages;
    `);
  }

  // ─── Hospitals ──────────────────────────────────────────────────────────────

  private rowToHospital(row: Row): HospitalRecord {
    return {
      id: asString(row.id),
      name: asString(row.name),
      nameAr: asOptString(row.name_ar),
      type: asString(row.type) as Hospital['type'],
      country: asString(row.country),
      city: asString(row.city),
      contactEmail: asString(row.contact_email),
      contactWhatsapp: asOptString(row.contact_whatsapp),
      pairCode: asOptString(row.pair_code),
      createdAt: asOptString(row.created_at),
    };
  }

  saveHospital(hospital: HospitalRecord): HospitalRecord {
    const createdAt = hospital.createdAt || new Date().toISOString();
    const pairCode = hospital.pairCode ? hospital.pairCode.trim().toUpperCase() : null;
    this.db
      .prepare(
        `INSERT OR REPLACE INTO hospitals
          (id, name, name_ar, type, country, city, contact_email, contact_whatsapp, pair_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        hospital.id,
        hospital.name,
        hospital.nameAr ?? null,
        hospital.type,
        hospital.country,
        hospital.city,
        hospital.contactEmail,
        hospital.contactWhatsapp ?? null,
        pairCode,
        createdAt
      );
    mirrorToSupabase('hospitals', {
      id: hospital.id,
      name: hospital.name,
      name_ar: hospital.nameAr ?? null,
      type: hospital.type,
      country: hospital.country,
      city: hospital.city,
      contact_email: hospital.contactEmail,
      contact_whatsapp: hospital.contactWhatsapp ?? null,
      pair_code: pairCode,
      created_at: createdAt,
    });
    return { ...hospital, pairCode: pairCode ?? undefined, createdAt };
  }

  getHospital(hospitalId: string): HospitalRecord | undefined {
    const row = this.db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hospitalId);
    return row ? this.rowToHospital(row) : undefined;
  }

  getHospitalByPairCode(pairCode: string): HospitalRecord | undefined {
    const normalized = pairCode.trim().toUpperCase();
    if (!normalized) return undefined;
    const row = this.db
      .prepare('SELECT * FROM hospitals WHERE UPPER(pair_code) = ?')
      .get(normalized);
    return row ? this.rowToHospital(row) : undefined;
  }

  listHospitals(): HospitalRecord[] {
    return this.db
      .prepare('SELECT * FROM hospitals ORDER BY created_at ASC')
      .all()
      .map((r) => this.rowToHospital(r));
  }

  deleteHospital(hospitalId: string): boolean {
    const res = this.db.prepare('DELETE FROM hospitals WHERE id = ?').run(hospitalId);
    return Number(res.changes) > 0;
  }

  clearHospitals(): void {
    this.db.exec('DELETE FROM hospitals;');
  }

  countHospitals(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM hospitals').get();
    return row ? asNumber(row.cnt) : 0;
  }

  // ─── Staff Accounts ─────────────────────────────────────────────────────────

  private rowToStaff(row: Row): StaffAccountRecord {
    const rawRole = asString(row.role);
    const role: HospitalStaffRole = isHospitalStaffRole(rawRole) ? rawRole : 'physician';
    const rawPermissions = parseOptJson<StaffPermission[]>(row.permissions_json);
    const active =
      row.active === null || row.active === undefined ? true : Number(row.active) !== 0;

    return {
      id: asString(row.id),
      email: asString(row.email),
      passwordHash: asString(row.password_hash),
      name: asString(row.name),
      title: asString(row.title),
      department: asString(row.department),
      hospitalId: asString(row.hospital_id),
      hospitalName: asString(row.hospital_name),
      role,
      permissions: resolveStaffPermissions(role, rawPermissions),
      active,
      createdBy: asOptString(row.created_by),
      createdAt: asString(row.created_at),
    };
  }

  saveStaffAccount(staff: StaffAccountRecord): StaffAccountRecord {
    const email = staff.email.trim().toLowerCase();
    const createdAt = staff.createdAt || new Date().toISOString();
    const role: HospitalStaffRole = isHospitalStaffRole(staff.role) ? staff.role : 'physician';
    const permissions = resolveStaffPermissions(role, staff.permissions);
    const active = staff.active !== false;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO staff_accounts
          (id, email, password_hash, name, title, department, hospital_id, hospital_name, role,
           permissions_json, active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        staff.id,
        email,
        staff.passwordHash,
        staff.name,
        staff.title,
        staff.department,
        staff.hospitalId,
        staff.hospitalName,
        role,
        JSON.stringify(permissions),
        active ? 1 : 0,
        staff.createdBy ?? null,
        createdAt
      );
    return { ...staff, email, role, permissions, active, createdAt };
  }

  createStaffAccount(input: CreateStaffAccountInput): StaffAccountRecord {
    const id = input.id?.trim() || `staff-${randomUUID().slice(0, 8)}`;
    const permissions = resolveStaffPermissions(input.role, input.permissions);
    return this.saveStaffAccount({
      id,
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      name: input.name.trim(),
      title: input.title.trim(),
      department: input.department.trim(),
      hospitalId: input.hospitalId,
      hospitalName: input.hospitalName,
      role: input.role,
      permissions,
      active: input.active ?? true,
      createdBy: input.createdBy,
      createdAt: input.createdAt || new Date().toISOString(),
    });
  }

  getStaffById(id: string): StaffAccountRecord | undefined {
    const row = this.db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(id);
    return row ? this.rowToStaff(row) : undefined;
  }

  getStaffByEmail(email: string): StaffAccountRecord | undefined {
    const row = this.db
      .prepare('SELECT * FROM staff_accounts WHERE LOWER(email) = ?')
      .get(email.trim().toLowerCase());
    return row ? this.rowToStaff(row) : undefined;
  }

  updateStaffAccount(
    id: string,
    patch: {
      name?: string;
      title?: string;
      department?: string;
      email?: string;
      role?: HospitalStaffRole;
      permissions?: StaffPermission[];
      active?: boolean;
    }
  ): StaffAccountRecord | undefined {
    const existing = this.getStaffById(id);
    if (!existing) return undefined;

    const email = patch.email !== undefined ? patch.email.trim().toLowerCase() : existing.email;
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    const department =
      patch.department !== undefined ? patch.department.trim() : existing.department;
    const nextRole: HospitalStaffRole =
      patch.role !== undefined && isHospitalStaffRole(patch.role) ? patch.role : existing.role;
    const nextPermissions =
      patch.permissions !== undefined
        ? resolveStaffPermissions(nextRole, patch.permissions)
        : patch.role !== undefined && patch.role !== existing.role
          ? resolveStaffPermissions(nextRole)
          : resolveStaffPermissions(nextRole, existing.permissions);
    const nextActive = patch.active !== undefined ? patch.active : existing.active !== false;

    this.db
      .prepare(
        `UPDATE staff_accounts
            SET email = ?, name = ?, title = ?, department = ?, role = ?, permissions_json = ?, active = ?
          WHERE id = ?`
      )
      .run(
        email,
        name,
        title,
        department,
        nextRole,
        JSON.stringify(nextPermissions),
        nextActive ? 1 : 0,
        id
      );

    return this.getStaffById(id);
  }

  updateStaffPassword(id: string, passwordHash: string): boolean {
    const res = this.db
      .prepare('UPDATE staff_accounts SET password_hash = ? WHERE id = ?')
      .run(passwordHash, id);
    return Number(res.changes) > 0;
  }

  listStaffAccounts(): StaffAccountRecord[] {
    return this.db
      .prepare('SELECT * FROM staff_accounts ORDER BY created_at ASC')
      .all()
      .map((r) => this.rowToStaff(r));
  }

  listStaffAccountsForHospital(hospitalId: string): StaffAccountRecord[] {
    return this.db
      .prepare('SELECT * FROM staff_accounts WHERE hospital_id = ? ORDER BY created_at ASC')
      .all(hospitalId)
      .map((r) => this.rowToStaff(r));
  }

  countStaffAccounts(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM staff_accounts').get();
    return row ? asNumber(row.cnt) : 0;
  }

  /**
   * Number of active super admins in a hospital. Used to prevent demoting or
   * deactivating the last administrator who can manage staff.
   */
  countActiveSuperAdmins(hospitalId: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM staff_accounts
          WHERE hospital_id = ? AND role = 'super_admin' AND COALESCE(active, 1) = 1`
      )
      .get(hospitalId);
    return row ? asNumber(row.cnt) : 0;
  }

  // ─── Profiles ───────────────────────────────────────────────────────────────

  private rowToProfile(row: Row): UserProfile {
    return {
      id: asString(row.id),
      email: asString(row.email),
      role: asString(row.role) as UserRole,
      name: asString(row.name),
      nameAr: asOptString(row.name_ar),
      phone: asOptString(row.phone),
      whatsapp: asOptString(row.whatsapp),
      mrn: asOptString(row.mrn),
      nationalId: asOptString(row.national_id),
      idType: asOptNationalIdType(row.id_type),
      gender: asOptString(row.gender) as UserProfile['gender'],
      dateOfBirth: asOptString(row.date_of_birth),
      bloodType: asOptString(row.blood_type),
      city: asOptString(row.city),
      timezone: asOptString(row.timezone),
      timezoneOffsetMinutes: asOptNumber(row.timezone_offset_minutes),
      age: asNumber(row.age),
      weight: asNumber(row.weight),
      height: asNumber(row.height),
      activityLevel: asOptActivityLevel(row.activity_level),
      conditions: parseJson<Condition[]>(row.conditions_json, []),
      diabetesType: asOptString(row.diabetes_type) as UserProfile['diabetesType'],
      allergies: parseJson<string[]>(row.allergies_json, []),
      insuranceProvider: asOptString(row.insurance_provider),
      medications: parseJson<Medication[]>(row.medications_json, []),
      emergencyContacts: parseJson<EmergencyContact[]>(row.emergency_contacts_json, []),
      language: asString(row.language) as UserProfile['language'],
      onboardingCompleted: asBool(row.onboarding_completed),
      createdAt: asString(row.created_at),
    };
  }

  saveProfile(
    profile: UserProfile,
    passwordHashOrOptions?: string | null | SaveProfileOptions
  ): UserProfile {
    const passwordHashArg =
      typeof passwordHashOrOptions === 'object' && passwordHashOrOptions !== null
        ? passwordHashOrOptions.passwordHash
        : passwordHashOrOptions;
    const fallbackWhatsappToPhone =
      typeof passwordHashOrOptions === 'object' && passwordHashOrOptions !== null
        ? (passwordHashOrOptions.fallbackWhatsappToPhone ?? true)
        : true;

    const normalizedEmail = profile.email.trim().toLowerCase();
    const existingRow = this.db
      .prepare('SELECT password_hash FROM profiles WHERE id = ?')
      .get(profile.id);
    const effectiveHash =
      passwordHashArg === undefined
        ? (asOptString(existingRow?.password_hash ?? null) ?? null)
        : passwordHashArg;

    const cleanPhone = profile.phone?.trim()
      ? normalizePhoneE164(profile.phone) || profile.phone.trim()
      : null;
    const cleanWhatsapp = profile.whatsapp?.trim()
      ? normalizePhoneE164(profile.whatsapp) || profile.whatsapp.trim()
      : fallbackWhatsappToPhone
        ? cleanPhone
        : null;

    const cleanNationalId = profile.nationalId?.trim() || undefined;
    const stored: UserProfile = {
      ...profile,
      email: normalizedEmail,
      phone: cleanPhone ?? undefined,
      whatsapp: cleanWhatsapp ?? undefined,
      nationalId: cleanNationalId,
      idType: profile.idType,
    };

    this.db
      .prepare(
        `INSERT OR REPLACE INTO profiles
          (id, email, password_hash, role, name, name_ar, phone, whatsapp, mrn, national_id, id_type, gender,
           date_of_birth, blood_type, city, timezone, timezone_offset_minutes, age, weight, height,
           activity_level, conditions_json, diabetes_type, allergies_json, insurance_provider,
           medications_json, emergency_contacts_json, language, onboarding_completed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        stored.id,
        stored.email,
        effectiveHash,
        stored.role,
        stored.name,
        stored.nameAr ?? null,
        stored.phone ?? null,
        stored.whatsapp ?? null,
        stored.mrn ?? null,
        stored.nationalId ?? null,
        stored.idType ?? null,
        stored.gender ?? null,
        stored.dateOfBirth ?? null,
        stored.bloodType ?? null,
        stored.city ?? null,
        stored.timezone ?? null,
        stored.timezoneOffsetMinutes ?? null,
        stored.age,
        stored.weight,
        stored.height,
        stored.activityLevel ?? null,
        JSON.stringify(stored.conditions ?? []),
        stored.diabetesType ?? null,
        JSON.stringify(stored.allergies ?? []),
        stored.insuranceProvider ?? null,
        JSON.stringify(stored.medications ?? []),
        JSON.stringify(stored.emergencyContacts ?? []),
        stored.language,
        stored.onboardingCompleted ? 1 : 0,
        stored.createdAt
      );

    mirrorToSupabase('profiles', {
      id: stored.id,
      email: stored.email,
      role: stored.role,
      name: stored.name,
      name_ar: stored.nameAr ?? null,
      phone: stored.phone ?? null,
      whatsapp: stored.whatsapp ?? null,
      mrn: stored.mrn ?? null,
      national_id: stored.nationalId ?? null,
      id_type: stored.idType ?? null,
      gender: stored.gender ?? null,
      date_of_birth: stored.dateOfBirth ?? null,
      blood_type: stored.bloodType ?? null,
      city: stored.city ?? null,
      age: stored.age,
      weight: stored.weight,
      height: stored.height,
      activity_level: stored.activityLevel ?? null,
      conditions: stored.conditions,
      diabetes_type: stored.diabetesType ?? null,
      allergies: stored.allergies ?? [],
      insurance_provider: stored.insuranceProvider ?? null,
      medications: stored.medications,
      emergency_contacts: stored.emergencyContacts,
      language: stored.language,
      onboarding_completed: stored.onboardingCompleted,
      created_at: stored.createdAt,
    });

    return stored;
  }

  updateProfilePassword(userId: string, passwordHash: string): boolean {
    const res = this.db
      .prepare('UPDATE profiles SET password_hash = ? WHERE id = ?')
      .run(passwordHash, userId);
    return Number(res.changes) > 0;
  }

  getProfile(userId: string): UserProfile | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(userId);
    return row ? this.rowToProfile(row) : undefined;
  }

  getProfileWithAuth(userId: string): ProfileAuthRecord | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(userId);
    if (!row) return undefined;
    return {
      profile: this.rowToProfile(row),
      passwordHash: asOptString(row.password_hash),
    };
  }

  getProfileByEmail(email: string): ProfileAuthRecord | undefined {
    const row = this.db
      .prepare('SELECT * FROM profiles WHERE LOWER(email) = ?')
      .get(email.trim().toLowerCase());
    if (!row) return undefined;
    return {
      profile: this.rowToProfile(row),
      passwordHash: asOptString(row.password_hash),
    };
  }

  getProfileByPhone(phone: string): ProfileAuthRecord | undefined {
    const normalized = normalizePhoneE164(phone) || phone.trim();
    if (!normalized) return undefined;
    const row = this.db
      .prepare('SELECT * FROM profiles WHERE phone = ? OR whatsapp = ?')
      .get(normalized, normalized);
    if (!row) return undefined;
    return {
      profile: this.rowToProfile(row),
      passwordHash: asOptString(row.password_hash),
    };
  }

  listProfiles(): UserProfile[] {
    return this.db
      .prepare('SELECT * FROM profiles ORDER BY created_at ASC')
      .all()
      .map((r) => this.rowToProfile(r));
  }

  listProfilesByRole(role: UserRole): UserProfile[] {
    return this.db
      .prepare('SELECT * FROM profiles WHERE role = ? ORDER BY created_at ASC')
      .all(role)
      .map((r) => this.rowToProfile(r));
  }

  deleteProfile(userId: string): boolean {
    const res = this.db.prepare('DELETE FROM profiles WHERE id = ?').run(userId);
    return Number(res.changes) > 0;
  }

  clearProfiles(): void {
    this.db.exec('DELETE FROM profiles;');
  }

  countProfiles(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get();
    return row ? asNumber(row.cnt) : 0;
  }

  // ─── Hospital Links ─────────────────────────────────────────────────────────

  private rowToLink(row: Row): HospitalPatientLink {
    return {
      hospitalId: asString(row.hospital_id),
      patientId: asString(row.patient_id),
      physicianId: asOptString(row.physician_id),
      assignedAt: asString(row.assigned_at),
      active: asBool(row.active),
    };
  }

  linkHospitalPatient(link: HospitalPatientLink): HospitalPatientLink {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO hospital_links
          (hospital_id, patient_id, physician_id, assigned_at, active)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        link.hospitalId,
        link.patientId,
        link.physicianId ?? null,
        link.assignedAt,
        link.active ? 1 : 0
      );
    mirrorToSupabase('hospital_links', {
      hospital_id: link.hospitalId,
      patient_id: link.patientId,
      physician_id: link.physicianId ?? null,
      assigned_at: link.assignedAt,
      active: link.active,
    });
    return link;
  }

  setHospitalLinks(links: HospitalPatientLink[]): void {
    this.runInTransaction(() => {
      this.db.exec('DELETE FROM hospital_links;');
      for (const link of links) {
        this.linkHospitalPatient(link);
      }
    });
  }

  getHospitalLink(hospitalId: string, patientId: string): HospitalPatientLink | undefined {
    const row = this.db
      .prepare('SELECT * FROM hospital_links WHERE hospital_id = ? AND patient_id = ?')
      .get(hospitalId, patientId);
    return row ? this.rowToLink(row) : undefined;
  }

  isHospitalLinkedToPatient(hospitalId: string, patientId: string): boolean {
    const row = this.db
      .prepare(
        'SELECT 1 FROM hospital_links WHERE hospital_id = ? AND patient_id = ? AND active = 1'
      )
      .get(hospitalId, patientId);
    return Boolean(row);
  }

  listHospitalLinksForHospital(hospitalId: string, activeOnly = true): HospitalPatientLink[] {
    const sql = activeOnly
      ? 'SELECT * FROM hospital_links WHERE hospital_id = ? AND active = 1 ORDER BY assigned_at ASC'
      : 'SELECT * FROM hospital_links WHERE hospital_id = ? ORDER BY assigned_at ASC';
    return this.db
      .prepare(sql)
      .all(hospitalId)
      .map((r) => this.rowToLink(r));
  }

  listHospitalLinksForPatient(patientId: string, activeOnly = true): HospitalPatientLink[] {
    const sql = activeOnly
      ? 'SELECT * FROM hospital_links WHERE patient_id = ? AND active = 1 ORDER BY assigned_at ASC'
      : 'SELECT * FROM hospital_links WHERE patient_id = ? ORDER BY assigned_at ASC';
    return this.db
      .prepare(sql)
      .all(patientId)
      .map((r) => this.rowToLink(r));
  }

  listAllHospitalLinks(): HospitalPatientLink[] {
    return this.db
      .prepare('SELECT * FROM hospital_links ORDER BY assigned_at ASC')
      .all()
      .map((r) => this.rowToLink(r));
  }

  clearHospitalLinks(): void {
    this.db.exec('DELETE FROM hospital_links;');
  }

  // ─── Health Readings ────────────────────────────────────────────────────────

  private rowToReading(row: Row): HealthReading {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      timestamp: asString(row.timestamp),
      bpSystolic: asOptNumber(row.bp_systolic),
      bpDiastolic: asOptNumber(row.bp_diastolic),
      bpm: asOptNumber(row.bpm),
      restingBpm: asOptNumber(row.resting_bpm),
      glucoseMgDl: asOptNumber(row.glucose_mg_dl),
      spo2: asOptNumber(row.spo2),
      weight: asOptNumber(row.weight),
      steps: asOptNumber(row.steps),
      activeMinutes: asOptNumber(row.active_minutes),
      activityLevel: asOptActivityLevel(row.activity_level),
      activeCaloriesKcal: asOptNumber(row.active_calories_kcal),
      totalCaloriesKcal: asOptNumber(row.total_calories_kcal),
      distanceKm: asOptNumber(row.distance_km),
      exerciseSessions: parseOptJson<ExerciseSession[]>(row.exercise_sessions_json),
      moodScore: asOptNumber(row.mood_score) as HealthReading['moodScore'],
      symptoms: parseOptJson<string[]>(row.symptoms_json),
      medicationTaken: asOptBool(row.medication_taken),
      source: asString(row.source) as HealthReading['source'],
      notes: asOptString(row.notes),
      fastingStatus: asString(row.fasting_status) as HealthReading['fastingStatus'],
    };
  }

  addReading(reading: HealthReading): HealthReading {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO health_readings
          (id, user_id, timestamp, bp_systolic, bp_diastolic, bpm, resting_bpm, glucose_mg_dl,
           spo2, weight, steps, active_minutes, activity_level, active_calories_kcal, total_calories_kcal,
           distance_km, exercise_sessions_json, mood_score, symptoms_json, medication_taken,
           source, notes, fasting_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        reading.id,
        reading.userId,
        reading.timestamp,
        reading.bpSystolic ?? null,
        reading.bpDiastolic ?? null,
        reading.bpm ?? null,
        reading.restingBpm ?? null,
        reading.glucoseMgDl ?? null,
        reading.spo2 ?? null,
        reading.weight ?? null,
        reading.steps ?? null,
        reading.activeMinutes ?? null,
        reading.activityLevel ?? null,
        reading.activeCaloriesKcal ?? null,
        reading.totalCaloriesKcal ?? null,
        reading.distanceKm ?? null,
        reading.exerciseSessions ? JSON.stringify(reading.exerciseSessions) : null,
        reading.moodScore ?? null,
        reading.symptoms ? JSON.stringify(reading.symptoms) : null,
        reading.medicationTaken === undefined ? null : reading.medicationTaken ? 1 : 0,
        reading.source,
        reading.notes ?? null,
        reading.fastingStatus
      );
    mirrorToSupabase('health_readings', {
      id: reading.id,
      user_id: reading.userId,
      timestamp: reading.timestamp,
      bp_systolic: reading.bpSystolic ?? null,
      bp_diastolic: reading.bpDiastolic ?? null,
      bpm: reading.bpm ?? null,
      resting_bpm: reading.restingBpm ?? null,
      glucose_mg_dl: reading.glucoseMgDl ?? null,
      spo2: reading.spo2 ?? null,
      weight: reading.weight ?? null,
      steps: reading.steps ?? null,
      active_minutes: reading.activeMinutes ?? null,
      activity_level: reading.activityLevel ?? null,
      active_calories_kcal: reading.activeCaloriesKcal ?? null,
      total_calories_kcal: reading.totalCaloriesKcal ?? null,
      distance_km: reading.distanceKm ?? null,
      exercise_sessions: reading.exerciseSessions ?? null,
      mood_score: reading.moodScore ?? null,
      symptoms: reading.symptoms ?? null,
      medication_taken: reading.medicationTaken ?? null,
      source: reading.source,
      notes: reading.notes ?? null,
      fasting_status: reading.fastingStatus,
    });
    return reading;
  }

  replaceReadingsForUser(userId: string, readings: HealthReading[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM health_readings WHERE user_id = ?').run(userId);
      for (const r of readings) {
        this.addReading({ ...r, userId });
      }
    });
  }

  listReadings(userId: string): HealthReading[] {
    return this.db
      .prepare('SELECT * FROM health_readings WHERE user_id = ? ORDER BY timestamp ASC')
      .all(userId)
      .map((r) => this.rowToReading(r));
  }

  clearReadings(): void {
    this.db.exec('DELETE FROM health_readings;');
  }

  // ─── Sleep Sessions ─────────────────────────────────────────────────────────

  private rowToSleep(row: Row): SleepSession {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      startTime: asString(row.start_time),
      endTime: asString(row.end_time),
      durationMinutes: asNumber(row.duration_minutes),
      stages: parseJson<SleepStageSegment[]>(row.stages_json, []),
      efficiencyPercent: asOptNumber(row.efficiency_percent),
      score: asOptNumber(row.score),
      source: asString(row.source) as SleepSession['source'],
    };
  }

  addSleepSession(session: SleepSession): SleepSession {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO sleep_sessions
          (id, user_id, start_time, end_time, duration_minutes, stages_json, efficiency_percent, score, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        session.id,
        session.userId,
        session.startTime,
        session.endTime,
        session.durationMinutes,
        JSON.stringify(session.stages ?? []),
        session.efficiencyPercent ?? null,
        session.score ?? null,
        session.source
      );
    mirrorToSupabase('sleep_sessions', {
      id: session.id,
      user_id: session.userId,
      start_time: session.startTime,
      end_time: session.endTime,
      duration_minutes: session.durationMinutes,
      stages: session.stages,
      efficiency_percent: session.efficiencyPercent ?? null,
      score: session.score ?? null,
      source: session.source,
    });
    return session;
  }

  replaceSleepSessionsForUser(userId: string, sessions: SleepSession[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM sleep_sessions WHERE user_id = ?').run(userId);
      for (const s of sessions) {
        this.addSleepSession({ ...s, userId });
      }
    });
  }

  listSleepSessions(userId: string): SleepSession[] {
    return this.db
      .prepare('SELECT * FROM sleep_sessions WHERE user_id = ? ORDER BY end_time ASC')
      .all(userId)
      .map((r) => this.rowToSleep(r));
  }

  clearSleepSessions(): void {
    this.db.exec('DELETE FROM sleep_sessions;');
  }

  // ─── Food Logs ──────────────────────────────────────────────────────────────

  private rowToFoodLog(row: Row): FoodLog {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      timestamp: asString(row.timestamp),
      mealType: asString(row.meal_type) as FoodLog['mealType'],
      customMealLabel: asOptString(row.custom_meal_label),
      items: parseJson<FoodLog['items']>(row.items_json, []),
      totalCalories: asNumber(row.total_calories),
      totalCarbs: asNumber(row.total_carbs),
      totalSodium: asNumber(row.total_sodium),
      totalSugar: asNumber(row.total_sugar),
      totalSaturatedFat: asNumber(row.total_saturated_fat),
      source: asString(row.source) as FoodLog['source'],
      sourceApp: asOptString(row.source_app),
      aiImpactNote: asOptString(row.ai_impact_note),
      aiImpactNoteAr: asOptString(row.ai_impact_note_ar),
      imageUrl: asOptString(row.image_url),
    };
  }

  addFoodLog(log: FoodLog): FoodLog {
    const customMealLabel = log.customMealLabel?.trim() || undefined;
    const storedLog: FoodLog = {
      ...log,
      ...(customMealLabel ? { customMealLabel } : { customMealLabel: undefined }),
    };
    this.db
      .prepare(
        `INSERT OR REPLACE INTO food_logs
          (id, user_id, timestamp, meal_type, custom_meal_label, items_json, total_calories, total_carbs,
           total_sodium, total_sugar, total_saturated_fat, source, source_app, ai_impact_note, ai_impact_note_ar, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storedLog.id,
        storedLog.userId,
        storedLog.timestamp,
        storedLog.mealType,
        customMealLabel ?? null,
        JSON.stringify(storedLog.items ?? []),
        storedLog.totalCalories,
        storedLog.totalCarbs,
        storedLog.totalSodium,
        storedLog.totalSugar,
        storedLog.totalSaturatedFat,
        storedLog.source,
        storedLog.sourceApp ?? null,
        storedLog.aiImpactNote ?? null,
        storedLog.aiImpactNoteAr ?? null,
        storedLog.imageUrl ?? null
      );
    mirrorToSupabase('food_logs', {
      id: storedLog.id,
      user_id: storedLog.userId,
      timestamp: storedLog.timestamp,
      meal_type: storedLog.mealType,
      ...(customMealLabel ? { custom_meal_label: customMealLabel } : {}),
      items: storedLog.items,
      total_calories: storedLog.totalCalories,
      total_carbs: storedLog.totalCarbs,
      total_sodium: storedLog.totalSodium,
      total_sugar: storedLog.totalSugar,
      total_saturated_fat: storedLog.totalSaturatedFat,
      source: storedLog.source,
      source_app: storedLog.sourceApp ?? null,
      ai_impact_note: storedLog.aiImpactNote ?? null,
      ai_impact_note_ar: storedLog.aiImpactNoteAr ?? null,
      image_url: storedLog.imageUrl ?? null,
    });
    return storedLog;
  }

  replaceFoodLogsForUser(userId: string, logs: FoodLog[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM food_logs WHERE user_id = ?').run(userId);
      for (const f of logs) {
        this.addFoodLog({ ...f, userId });
      }
    });
  }

  listFoodLogs(userId: string): FoodLog[] {
    return this.db
      .prepare('SELECT * FROM food_logs WHERE user_id = ? ORDER BY timestamp ASC')
      .all(userId)
      .map((r) => this.rowToFoodLog(r));
  }

  clearFoodLogs(): void {
    this.db.exec('DELETE FROM food_logs;');
  }

  // ─── Predictions ────────────────────────────────────────────────────────────

  private rowToPrediction(row: Row): DailyPrediction {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      predictedFor: asString(row.predicted_for),
      phase: asString(row.phase) as DailyPrediction['phase'],
      trainingDaysCount: asNumber(row.training_days_count),
      overallRiskScore: asNumber(row.overall_risk_score),
      healthScore: asNumber(row.health_score),
      metricScores: parseJson<DailyPrediction['metricScores']>(row.metric_scores_json, {}),
      geminiNarrative: asString(row.gemini_narrative),
      geminiNarrativeAr: asOptString(row.gemini_narrative_ar),
      recommendedActions: parseJson<string[]>(row.recommended_actions_json, []),
      recommendedActionsAr: parseOptJson<string[]>(row.recommended_actions_ar_json),
      createdAt: asString(row.created_at),
    };
  }

  addPrediction(prediction: DailyPrediction): DailyPrediction {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO predictions
          (id, user_id, predicted_for, phase, training_days_count, overall_risk_score, health_score,
           metric_scores_json, gemini_narrative, gemini_narrative_ar, recommended_actions_json,
           recommended_actions_ar_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        prediction.id,
        prediction.userId,
        prediction.predictedFor,
        prediction.phase,
        prediction.trainingDaysCount,
        prediction.overallRiskScore,
        prediction.healthScore,
        JSON.stringify(prediction.metricScores ?? {}),
        prediction.geminiNarrative,
        prediction.geminiNarrativeAr ?? null,
        JSON.stringify(prediction.recommendedActions ?? []),
        prediction.recommendedActionsAr ? JSON.stringify(prediction.recommendedActionsAr) : null,
        prediction.createdAt
      );
    mirrorToSupabase('predictions', {
      id: prediction.id,
      user_id: prediction.userId,
      predicted_for: prediction.predictedFor,
      phase: prediction.phase,
      training_days_count: prediction.trainingDaysCount,
      overall_risk_score: prediction.overallRiskScore,
      health_score: prediction.healthScore,
      metric_scores: prediction.metricScores,
      gemini_narrative: prediction.geminiNarrative,
      gemini_narrative_ar: prediction.geminiNarrativeAr ?? null,
      recommended_actions: prediction.recommendedActions,
      recommended_actions_ar: prediction.recommendedActionsAr ?? null,
      created_at: prediction.createdAt,
    });
    return prediction;
  }

  replacePredictionsForUser(userId: string, predictions: DailyPrediction[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM predictions WHERE user_id = ?').run(userId);
      for (const p of predictions) {
        this.addPrediction({ ...p, userId });
      }
    });
  }

  listPredictions(userId: string): DailyPrediction[] {
    return this.db
      .prepare('SELECT * FROM predictions WHERE user_id = ? ORDER BY created_at ASC')
      .all(userId)
      .map((r) => this.rowToPrediction(r));
  }

  clearPredictions(): void {
    this.db.exec('DELETE FROM predictions;');
  }

  // ─── Alerts ─────────────────────────────────────────────────────────────────

  private rowToAlert(row: Row): Alert {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      level: asString(row.level) as Alert['level'],
      type: asString(row.type) as Alert['type'],
      triggerSource: asOptAlertTriggerSource(row.trigger_source),
      message: asString(row.message),
      messageAr: asOptString(row.message_ar),
      channels: parseJson<NotificationChannel[]>(row.channels_json, ['push']),
      hospitalNotified: asBool(row.hospital_notified),
      familyNotified: asBool(row.family_notified),
      familyNotifiedAt: asOptString(row.family_notified_at),
      familyNotifiedBy: asOptString(row.family_notified_by),
      acknowledgedAt: asOptString(row.acknowledged_at),
      acknowledgedBy: asOptString(row.acknowledged_by),
      createdAt: asString(row.created_at),
    };
  }

  addAlert(alert: Alert): Alert {
    const confirmedRows = this.db
      .prepare(
        `SELECT DISTINCT channel FROM notification_deliveries
         WHERE user_id = ? AND alert_id = ? AND family_contact = 1
           AND status IN ('delivered', 'read')`
      )
      .all(alert.userId, alert.id);
    const channels = new Set(alert.channels ?? ['push']);
    for (const row of confirmedRows) {
      if (row.channel === 'whatsapp' || row.channel === 'sms') {
        channels.add(row.channel);
      }
    }
    const alertWithDelivery =
      confirmedRows.length > 0
        ? {
            ...alert,
            channels: Array.from(channels),
            familyNotified: true,
            familyNotifiedAt: alert.familyNotifiedAt ?? new Date().toISOString(),
            familyNotifiedBy: alert.familyNotifiedBy ?? 'Twilio delivery receipt',
          }
        : alert;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO alerts
          (id, user_id, level, type, trigger_source, message, message_ar, channels_json,
           hospital_notified, family_notified, family_notified_at, family_notified_by,
           acknowledged_at, acknowledged_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        alertWithDelivery.id,
        alertWithDelivery.userId,
        alertWithDelivery.level,
        alertWithDelivery.type,
        alertWithDelivery.triggerSource ?? null,
        alertWithDelivery.message,
        alertWithDelivery.messageAr ?? null,
        JSON.stringify(alertWithDelivery.channels ?? ['push']),
        alertWithDelivery.hospitalNotified ? 1 : 0,
        alertWithDelivery.familyNotified ? 1 : 0,
        alertWithDelivery.familyNotifiedAt ?? null,
        alertWithDelivery.familyNotifiedBy ?? null,
        alertWithDelivery.acknowledgedAt ?? null,
        alertWithDelivery.acknowledgedBy ?? null,
        alertWithDelivery.createdAt
      );
    mirrorToSupabase('alerts', {
      id: alertWithDelivery.id,
      user_id: alertWithDelivery.userId,
      level: alertWithDelivery.level,
      type: alertWithDelivery.type,
      trigger_source: alertWithDelivery.triggerSource ?? null,
      message: alertWithDelivery.message,
      message_ar: alertWithDelivery.messageAr ?? null,
      channels: alertWithDelivery.channels,
      hospital_notified: alertWithDelivery.hospitalNotified,
      family_notified: alertWithDelivery.familyNotified,
      family_notified_at: alertWithDelivery.familyNotifiedAt ?? null,
      family_notified_by: alertWithDelivery.familyNotifiedBy ?? null,
      acknowledged_at: alertWithDelivery.acknowledgedAt ?? null,
      acknowledged_by: alertWithDelivery.acknowledgedBy ?? null,
      created_at: alertWithDelivery.createdAt,
    });
    return alertWithDelivery;
  }

  updateAlert(alert: Alert): Alert {
    return this.addAlert(alert);
  }

  replaceAlertsForUser(userId: string, alerts: Alert[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM alerts WHERE user_id = ?').run(userId);
      for (const a of alerts) {
        this.addAlert({ ...a, userId });
      }
    });
  }

  listAlerts(userId: string): Alert[] {
    return this.db
      .prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at ASC')
      .all(userId)
      .map((r) => this.rowToAlert(r));
  }

  getAlertById(alertId: string): Alert | undefined {
    const row = this.db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
    return row ? this.rowToAlert(row) : undefined;
  }

  acknowledgeAlert(
    alertId: string,
    acknowledgedBy: string,
    acknowledgedAt: string = new Date().toISOString()
  ): Alert | undefined {
    const existing = this.getAlertById(alertId);
    if (!existing) return undefined;
    const updated: Alert = {
      ...existing,
      acknowledgedAt,
      acknowledgedBy,
    };
    return this.updateAlert(updated);
  }

  clearAlerts(): void {
    this.db.exec('DELETE FROM alerts;');
  }

  private rowToNotificationDeliveryStatus(row: Row): NotificationDeliveryStatusRecord | undefined {
    const channel = asString(row.channel);
    if (channel !== 'whatsapp' && channel !== 'sms') return undefined;
    const userId = asOptString(row.user_id);
    if (!userId) return undefined;

    return {
      providerId: asString(row.provider_id),
      userId,
      alertId: asOptString(row.alert_id),
      contactId: asOptString(row.contact_id),
      channel,
      status: asString(row.status) as NotificationDeliveryStatusRecord['status'],
      errorCode: asOptString(row.error_code),
      updatedAt: asString(row.updated_at),
    };
  }

  saveNotificationDelivery(input: SaveNotificationDeliveryInput): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO notification_deliveries
          (provider_id, user_id, alert_id, contact_id, channel, status, error_code,
           family_contact, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider_id) DO UPDATE SET
           user_id = COALESCE(excluded.user_id, notification_deliveries.user_id),
           alert_id = COALESCE(excluded.alert_id, notification_deliveries.alert_id),
           contact_id = COALESCE(excluded.contact_id, notification_deliveries.contact_id),
           channel = COALESCE(excluded.channel, notification_deliveries.channel),
           status = CASE
             WHEN notification_deliveries.status IN (
               'delivered', 'read', 'failed', 'undelivered', 'canceled'
             )
               THEN notification_deliveries.status
             ELSE excluded.status
           END,
           error_code = COALESCE(excluded.error_code, notification_deliveries.error_code),
           family_contact = MAX(excluded.family_contact, notification_deliveries.family_contact),
           updated_at = excluded.updated_at`
      )
      .run(
        input.providerId,
        input.userId ?? null,
        input.alertId ?? null,
        input.contactId ?? null,
        input.channel,
        input.status,
        input.errorCode ?? null,
        input.familyContact ? 1 : 0,
        now,
        now
      );
    this.reconcileFamilyAlertForDelivery(input.providerId);
  }

  updateNotificationDeliveryStatus(
    providerId: string,
    status: NotificationDeliveryStatusRecord['status'],
    errorCode?: string
  ): NotificationDeliveryStatusRecord | undefined {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO notification_deliveries
          (provider_id, status, error_code, family_contact, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, ?)
         ON CONFLICT(provider_id) DO UPDATE SET
           status = CASE
             WHEN notification_deliveries.status IN (
               'delivered', 'read', 'failed', 'undelivered', 'canceled'
             )
               THEN notification_deliveries.status
             ELSE excluded.status
           END,
           error_code = COALESCE(excluded.error_code, notification_deliveries.error_code),
           updated_at = excluded.updated_at`
      )
      .run(providerId, status, errorCode ?? null, now, now);

    this.reconcileFamilyAlertForDelivery(providerId);
    const row = this.db
      .prepare('SELECT * FROM notification_deliveries WHERE provider_id = ?')
      .get(providerId);
    return row ? this.rowToNotificationDeliveryStatus(row) : undefined;
  }

  listNotificationDeliveryStatuses(userId: string, limit = 100): NotificationDeliveryStatusRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    return this.db
      .prepare(
        `SELECT * FROM notification_deliveries
         WHERE user_id = ? AND channel IN ('whatsapp', 'sms')
         ORDER BY updated_at DESC
         LIMIT ?`
      )
      .all(userId, safeLimit)
      .map((row) => this.rowToNotificationDeliveryStatus(row))
      .filter((row): row is NotificationDeliveryStatusRecord => row !== undefined);
  }

  savePushDevice(input: Pick<PushDeviceRecord, 'userId' | 'token' | 'platform'>): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO push_devices (token, user_id, platform, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(token) DO UPDATE SET
           user_id = excluded.user_id,
           platform = excluded.platform,
           updated_at = excluded.updated_at`
      )
      .run(input.token, input.userId, input.platform, now, now);
  }

  listPushDevices(userId: string): PushDeviceRecord[] {
    return this.db
      .prepare('SELECT * FROM push_devices WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId)
      .map((row) => ({
        userId: asString(row.user_id),
        token: asString(row.token),
        platform: 'android' as const,
        createdAt: asString(row.created_at),
        updatedAt: asString(row.updated_at),
      }));
  }

  removePushDevice(userId: string, token: string): boolean {
    const result = this.db
      .prepare('DELETE FROM push_devices WHERE user_id = ? AND token = ?')
      .run(userId, token);
    return Number(result.changes) > 0;
  }

  removePushDeviceByToken(token: string): boolean {
    const result = this.db.prepare('DELETE FROM push_devices WHERE token = ?').run(token);
    return Number(result.changes) > 0;
  }

  private reconcileFamilyAlertForDelivery(providerId: string): void {
    const delivery = this.db
      .prepare(
        `SELECT user_id, alert_id FROM notification_deliveries
         WHERE provider_id = ? AND family_contact = 1 AND status IN ('delivered', 'read')`
      )
      .get(providerId);
    const userId = asOptString(delivery?.user_id ?? null);
    const alertId = asOptString(delivery?.alert_id ?? null);
    if (!userId || !alertId) return;

    const alert = this.getAlertById(alertId);
    if (!alert || alert.userId !== userId || alert.familyNotified) return;

    const row = this.db
      .prepare('SELECT channel FROM notification_deliveries WHERE provider_id = ?')
      .get(providerId);
    const channel = asOptString(row?.channel ?? null);
    const channels = new Set(alert.channels);
    if (channel === 'whatsapp' || channel === 'sms') channels.add(channel);
    const updatedAt = new Date().toISOString();
    const updatedAlert: Alert = {
      ...alert,
      channels: Array.from(channels),
      familyNotified: true,
      familyNotifiedAt: updatedAt,
      familyNotifiedBy: 'Twilio delivery receipt',
    };
    this.updateAlert(updatedAlert);
  }

  // ─── Feature Toggles ────────────────────────────────────────────────────────

  private rowToFeatures(row: Row): FeatureToggles {
    return {
      userId: asString(row.user_id),
      healthConnectSync: asBool(row.health_connect_sync),
      aiPredictions: asBool(row.ai_predictions),
      hospitalSharing: asBool(row.hospital_sharing),
      emergencyCheckin: asBool(row.emergency_checkin),
      familyAlertsWhatsapp: asBool(row.family_alerts_whatsapp),
      familyAlertsEmail: asBool(row.family_alerts_email),
      hospitalAlertsWhatsapp: asBool(row.hospital_alerts_whatsapp),
      dailyReminders: asBool(row.daily_reminders),
      sleepTracking: asBool(row.sleep_tracking),
      nutritionTracking: asBool(row.nutrition_tracking),
      ramadanMode: asBool(row.ramadan_mode),
      geminiChat: asBool(row.gemini_chat),
    };
  }

  getFeatureToggles(userId: string): FeatureToggles | undefined {
    const row = this.db.prepare('SELECT * FROM feature_toggles WHERE user_id = ?').get(userId);
    return row ? this.rowToFeatures(row) : undefined;
  }

  saveFeatureToggles(features: FeatureToggles): FeatureToggles {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO feature_toggles
          (user_id, health_connect_sync, ai_predictions, hospital_sharing, emergency_checkin,
           family_alerts_whatsapp, family_alerts_sms, family_alerts_email, hospital_alerts_whatsapp, daily_reminders,
           sleep_tracking, nutrition_tracking, ramadan_mode, gemini_chat)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        features.userId,
        features.healthConnectSync ? 1 : 0,
        features.aiPredictions ? 1 : 0,
        features.hospitalSharing ? 1 : 0,
        features.emergencyCheckin ? 1 : 0,
        features.familyAlertsWhatsapp ? 1 : 0,
        0,
        features.familyAlertsEmail ? 1 : 0,
        features.hospitalAlertsWhatsapp ? 1 : 0,
        features.dailyReminders ? 1 : 0,
        features.sleepTracking ? 1 : 0,
        features.nutritionTracking ? 1 : 0,
        features.ramadanMode ? 1 : 0,
        features.geminiChat ? 1 : 0
      );
    mirrorToSupabase('feature_toggles', {
      user_id: features.userId,
      health_connect_sync: features.healthConnectSync,
      ai_predictions: features.aiPredictions,
      hospital_sharing: features.hospitalSharing,
      emergency_checkin: features.emergencyCheckin,
      family_alerts_whatsapp: features.familyAlertsWhatsapp,
      family_alerts_sms: false,
      family_alerts_email: features.familyAlertsEmail,
      hospital_alerts_whatsapp: features.hospitalAlertsWhatsapp,
      daily_reminders: features.dailyReminders,
      sleep_tracking: features.sleepTracking,
      nutrition_tracking: features.nutritionTracking,
      ramadan_mode: features.ramadanMode,
      gemini_chat: features.geminiChat,
    });
    return features;
  }

  getOrInitFeatures(userId: string): FeatureToggles {
    const existing = this.getFeatureToggles(userId);
    if (existing) return existing;
    return this.saveFeatureToggles(defaultFeatureToggles(userId));
  }

  clearFeatureToggles(): void {
    this.db.exec('DELETE FROM feature_toggles;');
  }

  // ─── Check-In Configs ───────────────────────────────────────────────────────

  private rowToCheckInConfig(row: Row): CheckInConfig {
    return {
      userId: asString(row.user_id),
      enabled: asBool(row.enabled),
      intervalHours: asNumber(row.interval_hours) as CheckInConfig['intervalHours'],
      gracePeriodMinutes: asNumber(row.grace_period_minutes),
      sleepAware: asBool(row.sleep_aware),
      sleepStart: asString(row.sleep_start),
      sleepEnd: asString(row.sleep_end),
      sleepRoutinePreset: asOptString(row.sleep_routine_preset) as CheckInConfig['sleepRoutinePreset'],
      targetSleepHours: asOptNumber(row.target_sleep_hours),
      timezone: asOptString(row.timezone),
      timezoneOffsetMinutes: asOptNumber(row.timezone_offset_minutes),
      wakeUpCheckInEnabled: asBool(row.wake_up_checkin_enabled),
      notifyFamilyOnMiss: asBool(row.notify_family_on_miss),
      notifyHospitalOnMiss: asBool(row.notify_hospital_on_miss),
      whatsappAlertEnabled: asBool(row.whatsapp_alert_enabled),
    };
  }

  getCheckInConfig(userId: string): CheckInConfig | undefined {
    const row = this.db.prepare('SELECT * FROM checkin_configs WHERE user_id = ?').get(userId);
    return row ? this.rowToCheckInConfig(row) : undefined;
  }

  saveCheckInConfig(config: CheckInConfig): CheckInConfig {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO checkin_configs
          (user_id, enabled, interval_hours, grace_period_minutes, sleep_aware, sleep_start,
           sleep_end, sleep_routine_preset, target_sleep_hours, timezone, timezone_offset_minutes,
           wake_up_checkin_enabled, notify_family_on_miss, notify_hospital_on_miss, whatsapp_alert_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        config.userId,
        config.enabled ? 1 : 0,
        config.intervalHours,
        config.gracePeriodMinutes,
        config.sleepAware ? 1 : 0,
        config.sleepStart,
        config.sleepEnd,
        config.sleepRoutinePreset ?? null,
        config.targetSleepHours ?? null,
        config.timezone ?? null,
        config.timezoneOffsetMinutes ?? null,
        config.wakeUpCheckInEnabled ? 1 : 0,
        config.notifyFamilyOnMiss ? 1 : 0,
        config.notifyHospitalOnMiss ? 1 : 0,
        config.whatsappAlertEnabled ? 1 : 0
      );
    mirrorToSupabase('checkin_configs', {
      user_id: config.userId,
      enabled: config.enabled,
      interval_hours: config.intervalHours,
      grace_period_minutes: config.gracePeriodMinutes,
      sleep_aware: config.sleepAware,
      sleep_start: config.sleepStart,
      sleep_end: config.sleepEnd,
      sleep_routine_preset: config.sleepRoutinePreset ?? null,
      target_sleep_hours: config.targetSleepHours ?? null,
      timezone: config.timezone ?? null,
      timezone_offset_minutes: config.timezoneOffsetMinutes ?? null,
      wake_up_checkin_enabled: config.wakeUpCheckInEnabled,
      notify_family_on_miss: config.notifyFamilyOnMiss,
      notify_hospital_on_miss: config.notifyHospitalOnMiss,
      whatsapp_alert_enabled: config.whatsappAlertEnabled,
    });
    return config;
  }

  getOrInitCheckInConfig(userId: string): CheckInConfig {
    const existing = this.getCheckInConfig(userId);
    if (existing) return existing;
    return this.saveCheckInConfig(defaultCheckInConfig(userId));
  }

  listEnabledCheckInConfigs(): CheckInConfig[] {
    return this.db
      .prepare('SELECT * FROM checkin_configs WHERE enabled = 1')
      .all()
      .map((r) => this.rowToCheckInConfig(r));
  }

  clearCheckInConfigs(): void {
    this.db.exec('DELETE FROM checkin_configs;');
  }

  // ─── Check-In Events ────────────────────────────────────────────────────────

  private rowToCheckInEvent(row: Row): CheckInEvent {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      triggerReason: asString(row.trigger_reason) as CheckInEvent['triggerReason'],
      scheduledAt: asString(row.scheduled_at),
      respondedAt: asOptString(row.responded_at),
      pausedForSleep: asBool(row.paused_for_sleep),
      missed: asBool(row.missed),
      alertSent: asBool(row.alert_sent),
    };
  }

  addCheckInEvent(event: CheckInEvent): CheckInEvent {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO checkin_events
          (id, user_id, trigger_reason, scheduled_at, responded_at, paused_for_sleep, missed, alert_sent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.id,
        event.userId,
        event.triggerReason,
        event.scheduledAt,
        event.respondedAt ?? null,
        event.pausedForSleep ? 1 : 0,
        event.missed ? 1 : 0,
        event.alertSent ? 1 : 0
      );
    mirrorToSupabase('checkin_events', {
      id: event.id,
      user_id: event.userId,
      trigger_reason: event.triggerReason,
      scheduled_at: event.scheduledAt,
      responded_at: event.respondedAt ?? null,
      paused_for_sleep: event.pausedForSleep,
      missed: event.missed,
      alert_sent: event.alertSent,
    });
    return event;
  }

  updateCheckInEvent(event: CheckInEvent): CheckInEvent {
    return this.addCheckInEvent(event);
  }

  replaceCheckInEventsForUser(userId: string, events: CheckInEvent[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM checkin_events WHERE user_id = ?').run(userId);
      for (const e of events) {
        this.addCheckInEvent({ ...e, userId });
      }
    });
  }

  listCheckInEvents(userId: string): CheckInEvent[] {
    return this.db
      .prepare('SELECT * FROM checkin_events WHERE user_id = ? ORDER BY scheduled_at ASC')
      .all(userId)
      .map((r) => this.rowToCheckInEvent(r));
  }

  clearCheckInEvents(): void {
    this.db.exec('DELETE FROM checkin_events;');
  }

  // ─── Ramadan Settings ───────────────────────────────────────────────────────

  private rowToRamadan(row: Row): RamadanSettings {
    return {
      userId: asString(row.user_id),
      enabled: asBool(row.enabled),
      fastingRecommendation: parseOptJson<RamadanRecommendation>(
        row.fasting_recommendation_json
      ),
      suhoorTime: asString(row.suhoor_time),
      iftarTime: asString(row.iftar_time),
      hydrationReminderEnabled: asBool(row.hydration_reminder_enabled),
      medicationRemindersAdjusted: asBool(row.medication_reminders_adjusted),
    };
  }

  getRamadanSettings(userId: string): RamadanSettings | undefined {
    const row = this.db.prepare('SELECT * FROM ramadan_settings WHERE user_id = ?').get(userId);
    return row ? this.rowToRamadan(row) : undefined;
  }

  saveRamadanSettings(settings: RamadanSettings): RamadanSettings {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO ramadan_settings
          (user_id, enabled, fasting_recommendation_json, suhoor_time, iftar_time,
           hydration_reminder_enabled, medication_reminders_adjusted)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        settings.userId,
        settings.enabled ? 1 : 0,
        settings.fastingRecommendation ? JSON.stringify(settings.fastingRecommendation) : null,
        settings.suhoorTime,
        settings.iftarTime,
        settings.hydrationReminderEnabled ? 1 : 0,
        settings.medicationRemindersAdjusted ? 1 : 0
      );
    mirrorToSupabase('ramadan_settings', {
      user_id: settings.userId,
      enabled: settings.enabled,
      fasting_recommendation: settings.fastingRecommendation ?? null,
      suhoor_time: settings.suhoorTime,
      iftar_time: settings.iftarTime,
      hydration_reminder_enabled: settings.hydrationReminderEnabled,
      medication_reminders_adjusted: settings.medicationRemindersAdjusted,
    });
    return settings;
  }

  clearRamadanSettings(): void {
    this.db.exec('DELETE FROM ramadan_settings;');
  }

  // ─── Physician Notes ────────────────────────────────────────────────────────

  private rowToNote(row: Row): PhysicianNote {
    const rawSource = asOptString(row.source);
    const source: PhysicianNote['source'] =
      rawSource === 'ai_patient_chat' ? 'ai_patient_chat' : 'clinician';
    const rawCategory = asOptString(row.category);
    const category: PhysicianNote['category'] =
      rawCategory === 'symptom' ||
      rawCategory === 'medication' ||
      rawCategory === 'lifestyle' ||
      rawCategory === 'ramadan' ||
      rawCategory === 'general'
        ? rawCategory
        : undefined;

    return {
      id: asString(row.id),
      hospitalId: asString(row.hospital_id),
      patientId: asString(row.patient_id),
      authorId: asString(row.author_id),
      authorName: asString(row.author_name),
      note: asString(row.note),
      source,
      ...(category ? { category } : {}),
      createdAt: asString(row.created_at),
    };
  }

  addPhysicianNote(note: PhysicianNote): PhysicianNote {
    const source: PhysicianNote['source'] = note.source ?? 'clinician';
    const category = note.category;
    const storedNote: PhysicianNote = {
      ...note,
      source,
      ...(category ? { category } : {}),
    };
    this.db
      .prepare(
        `INSERT OR REPLACE INTO physician_notes
          (id, hospital_id, patient_id, author_id, author_name, note, source, category, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storedNote.id,
        storedNote.hospitalId,
        storedNote.patientId,
        storedNote.authorId,
        storedNote.authorName,
        storedNote.note,
        source,
        category ?? null,
        storedNote.createdAt
      );
    mirrorToSupabase('physician_notes', {
      id: storedNote.id,
      hospital_id: storedNote.hospitalId,
      patient_id: storedNote.patientId,
      author_id: storedNote.authorId,
      author_name: storedNote.authorName,
      note: storedNote.note,
      source,
      category: category ?? null,
      created_at: storedNote.createdAt,
    });
    return storedNote;
  }

  listPhysicianNotes(hospitalId: string, patientId: string): PhysicianNote[] {
    return this.db
      .prepare(
        'SELECT * FROM physician_notes WHERE hospital_id = ? AND patient_id = ? ORDER BY created_at DESC'
      )
      .all(hospitalId, patientId)
      .map((r) => this.rowToNote(r));
  }

  listAllPhysicianNotes(): PhysicianNote[] {
    return this.db
      .prepare('SELECT * FROM physician_notes ORDER BY created_at DESC')
      .all()
      .map((r) => this.rowToNote(r));
  }

  setPhysicianNotes(notes: PhysicianNote[]): void {
    this.runInTransaction(() => {
      this.db.exec('DELETE FROM physician_notes;');
      for (const n of notes) {
        this.addPhysicianNote(n);
      }
    });
  }

  clearPhysicianNotes(): void {
    this.db.exec('DELETE FROM physician_notes;');
  }

  // ─── SOS Events ─────────────────────────────────────────────────────────────

  private rowToSos(row: Row): SosEventRecord {
    return {
      id: asString(row.id),
      userId: asString(row.user_id),
      alertId: asString(row.alert_id),
      latitude: asOptNumber(row.latitude),
      longitude: asOptNumber(row.longitude),
      accuracyMeters: asOptNumber(row.accuracy_meters),
      note: asOptString(row.note),
      symptoms: parseOptJson<string[]>(row.symptoms_json),
      hospitalNotified: asBool(row.hospital_notified),
      wsRecipientsCount: asNumber(row.ws_recipients_count),
      deliveries: parseJson<NotificationDeliveryResult[]>(row.deliveries_json, []),
      createdAt: asString(row.created_at),
    };
  }

  addSosEvent(event: SosEventRecord): SosEventRecord {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO sos_events
          (id, user_id, alert_id, latitude, longitude, accuracy_meters, note, symptoms_json,
           hospital_notified, ws_recipients_count, deliveries_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.id,
        event.userId,
        event.alertId,
        event.latitude ?? null,
        event.longitude ?? null,
        event.accuracyMeters ?? null,
        event.note ?? null,
        event.symptoms ? JSON.stringify(event.symptoms) : null,
        event.hospitalNotified ? 1 : 0,
        event.wsRecipientsCount,
        JSON.stringify(event.deliveries ?? []),
        event.createdAt
      );
    mirrorToSupabase('sos_events', {
      id: event.id,
      user_id: event.userId,
      alert_id: event.alertId,
      latitude: event.latitude ?? null,
      longitude: event.longitude ?? null,
      accuracy_meters: event.accuracyMeters ?? null,
      note: event.note ?? null,
      symptoms: event.symptoms ?? null,
      hospital_notified: event.hospitalNotified,
      ws_recipients_count: event.wsRecipientsCount,
      deliveries: event.deliveries,
      created_at: event.createdAt,
    });
    return event;
  }

  listSosEvents(userId: string): SosEventRecord[] {
    return this.db
      .prepare('SELECT * FROM sos_events WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId)
      .map((r) => this.rowToSos(r));
  }

  // ─── External Nutrition Apps ────────────────────────────────────────────────

  getExternalNutritionApp(userId: string): string | undefined {
    const row = this.db
      .prepare('SELECT app_name FROM external_nutrition_apps WHERE user_id = ?')
      .get(userId);
    return row ? asString(row.app_name) : undefined;
  }

  setExternalNutritionApp(userId: string, appName: string): void {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        'INSERT OR REPLACE INTO external_nutrition_apps (user_id, app_name, updated_at) VALUES (?, ?, ?)'
      )
      .run(userId, appName, updatedAt);
  }

  deleteExternalNutritionApp(userId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM external_nutrition_apps WHERE user_id = ?')
      .run(userId);
    return Number(res.changes) > 0;
  }

  clearExternalNutritionApps(): void {
    this.db.exec('DELETE FROM external_nutrition_apps;');
  }

  // ─── AI Chat Sessions ───────────────────────────────────────────────────────

  private rowToChatMessage(row: Row): StoredAiChatMessage {
    const role: 'user' | 'assistant' = asString(row.role) === 'assistant' ? 'assistant' : 'user';
    const capturedNote = parseOptJson<AiCapturedNote>(row.captured_note_json);
    const proposedLogs = parseOptJson<AiProposedLog[]>(row.proposed_logs_json);
    const proposedCommands = parseOptJson<HospitalAiCommandProposal[]>(row.proposed_commands_json);
    const imagePreviewLabel = asOptString(row.image_preview_label);

    return {
      id: asString(row.id),
      sessionKey: asString(row.session_key),
      role,
      content: asString(row.content),
      liveAi: role === 'assistant' ? asBool(row.live_ai) : asOptBool(row.live_ai),
      modelUsed: asOptString(row.model_used),
      referencedPatients: parseOptJson<HospitalAiChatResponse['referencedPatients']>(
        row.referenced_patients_json
      ),
      suggestedFollowUps: parseOptJson<string[]>(row.suggested_follow_ups_json),
      suggestedActions: parseOptJson<string[]>(row.suggested_actions_json),
      ...(capturedNote ? { capturedNote } : {}),
      ...(proposedLogs ? { proposedLogs } : {}),
      ...(proposedCommands ? { proposedCommands } : {}),
      ...(imagePreviewLabel ? { imagePreviewLabel } : {}),
      createdAt: asString(row.created_at),
    };
  }

  /**
   * Returns the most recent `limit` messages for `sessionKey`, strictly ordered
   * chronologically by monotonic `seq ASC` so same-millisecond writes never reorder.
   */
  listChatMessages(sessionKey: string, limit = 60): StoredAiChatMessage[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    return this.db
      .prepare(
        `SELECT * FROM (
           SELECT * FROM ai_chat_messages
            WHERE session_key = ?
            ORDER BY seq DESC
            LIMIT ?
         )
         ORDER BY seq ASC`
      )
      .all(sessionKey, safeLimit)
      .map((r) => this.rowToChatMessage(r));
  }

  getChatMessageBySessionAndId(
    sessionKey: string,
    messageId: string
  ): StoredAiChatMessage | undefined {
    const row = this.db
      .prepare('SELECT * FROM ai_chat_messages WHERE session_key = ? AND id = ?')
      .get(sessionKey, messageId);
    return row ? this.rowToChatMessage(row) : undefined;
  }

  findHospitalStaffChatMessage(
    hospitalId: string,
    staffId: string,
    messageId: string
  ): StoredAiChatMessage | undefined {
    const prefix = `hospital:${hospitalId}:staff:${staffId}:%`;
    const row = this.db
      .prepare('SELECT * FROM ai_chat_messages WHERE id = ? AND session_key LIKE ?')
      .get(messageId, prefix);
    return row ? this.rowToChatMessage(row) : undefined;
  }

  updateChatMessageProposedLogs(
    sessionKey: string,
    messageId: string,
    proposedLogs: AiProposedLog[]
  ): StoredAiChatMessage | undefined {
    this.db
      .prepare(
        'UPDATE ai_chat_messages SET proposed_logs_json = ? WHERE session_key = ? AND id = ?'
      )
      .run(JSON.stringify(proposedLogs), sessionKey, messageId);
    return this.getChatMessageBySessionAndId(sessionKey, messageId);
  }

  updateChatMessageProposedCommands(
    sessionKey: string,
    messageId: string,
    proposedCommands: HospitalAiCommandProposal[]
  ): StoredAiChatMessage | undefined {
    this.db
      .prepare(
        'UPDATE ai_chat_messages SET proposed_commands_json = ? WHERE session_key = ? AND id = ?'
      )
      .run(JSON.stringify(proposedCommands), sessionKey, messageId);
    return this.getChatMessageBySessionAndId(sessionKey, messageId);
  }

  /**
   * Appends one or more chat turns to `sessionKey` inside a transaction so
   * monotonic `seq` reflects exact turn order.
   */
  appendChatMessages(
    sessionKey: string,
    entries: AppendChatMessageInput[]
  ): StoredAiChatMessage[] {
    if (entries.length === 0) return [];
    const stmt = this.db.prepare(
      `INSERT INTO ai_chat_messages
        (id, session_key, role, content, live_ai, model_used, referenced_patients_json,
         suggested_follow_ups_json, suggested_actions_json, captured_note_json,
         proposed_logs_json, proposed_commands_json, image_preview_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const saved: StoredAiChatMessage[] = [];
    this.runInTransaction(() => {
      for (const entry of entries) {
        const id = entry.id || randomUUID();
        const createdAt = entry.createdAt || new Date().toISOString();
        stmt.run(
          id,
          sessionKey,
          entry.role,
          entry.content,
          entry.liveAi === undefined ? null : entry.liveAi ? 1 : 0,
          entry.modelUsed ?? null,
          entry.referencedPatients ? JSON.stringify(entry.referencedPatients) : null,
          entry.suggestedFollowUps ? JSON.stringify(entry.suggestedFollowUps) : null,
          entry.suggestedActions ? JSON.stringify(entry.suggestedActions) : null,
          entry.capturedNote ? JSON.stringify(entry.capturedNote) : null,
          entry.proposedLogs ? JSON.stringify(entry.proposedLogs) : null,
          entry.proposedCommands ? JSON.stringify(entry.proposedCommands) : null,
          entry.imagePreviewLabel ?? null,
          createdAt
        );
        saved.push({
          id,
          sessionKey,
          role: entry.role,
          content: entry.content,
          ...(entry.liveAi !== undefined ? { liveAi: entry.liveAi } : {}),
          ...(entry.modelUsed ? { modelUsed: entry.modelUsed } : {}),
          ...(entry.referencedPatients ? { referencedPatients: entry.referencedPatients } : {}),
          ...(entry.suggestedFollowUps ? { suggestedFollowUps: entry.suggestedFollowUps } : {}),
          ...(entry.suggestedActions ? { suggestedActions: entry.suggestedActions } : {}),
          ...(entry.capturedNote ? { capturedNote: entry.capturedNote } : {}),
          ...(entry.proposedLogs ? { proposedLogs: entry.proposedLogs } : {}),
          ...(entry.proposedCommands ? { proposedCommands: entry.proposedCommands } : {}),
          ...(entry.imagePreviewLabel ? { imagePreviewLabel: entry.imagePreviewLabel } : {}),
          createdAt,
        });
      }
    });
    return saved;
  }

  clearChatSession(sessionKey: string): number {
    const res = this.db
      .prepare('DELETE FROM ai_chat_messages WHERE session_key = ?')
      .run(sessionKey);
    return Number(res.changes);
  }

  // ─── Companion Photo Upload Tickets ─────────────────────────────────────────

  private rowToPendingPhotoUpload(row: Row): PendingPhotoUploadRecord {
    const rawStatus = asString(row.status);
    const status: PendingPhotoUploadRecord['status'] =
      rawStatus === 'ready' || rawStatus === 'expired' || rawStatus === 'consumed'
        ? rawStatus
        : 'pending';
    return {
      uploadTicket: asString(row.upload_ticket),
      uploadCode: asString(row.upload_code),
      userId: asString(row.user_id),
      status,
      imageBase64: asOptString(row.image_base64),
      imageMimeType: asOptString(row.image_mime_type),
      caption: asOptString(row.caption),
      fileName: asOptString(row.file_name),
      createdAt: asString(row.created_at),
      expiresAt: asString(row.expires_at),
      uploadedAt: asOptString(row.uploaded_at),
      consumedAt: asOptString(row.consumed_at),
    };
  }

  createPendingPhotoUpload(params: {
    userId: string;
    uploadTicket: string;
    uploadCode: string;
    expiresAt: string;
    createdAt?: string;
  }): PendingPhotoUploadRecord {
    const createdAt = params.createdAt || new Date().toISOString();
    const uploadCode = params.uploadCode.trim().toUpperCase();
    this.db
      .prepare(
        `INSERT INTO pending_photo_uploads
          (upload_ticket, upload_code, user_id, status, created_at, expires_at)
         VALUES (?, ?, ?, 'pending', ?, ?)`
      )
      .run(params.uploadTicket, uploadCode, params.userId, createdAt, params.expiresAt);
    return {
      uploadTicket: params.uploadTicket,
      uploadCode,
      userId: params.userId,
      status: 'pending',
      createdAt,
      expiresAt: params.expiresAt,
    };
  }

  getPendingPhotoUploadByTicketOrCode(
    ticketOrCode: string
  ): PendingPhotoUploadRecord | undefined {
    const trimmed = ticketOrCode.trim();
    if (!trimmed) return undefined;
    const row = this.db
      .prepare(
        'SELECT * FROM pending_photo_uploads WHERE upload_ticket = ? OR UPPER(upload_code) = ?'
      )
      .get(trimmed, trimmed.toUpperCase());
    return row ? this.rowToPendingPhotoUpload(row) : undefined;
  }

  getPendingPhotoUploadForUser(
    userId: string,
    ticketOrCode: string
  ): PendingPhotoUploadRecord | undefined {
    const trimmed = ticketOrCode.trim();
    if (!trimmed) return undefined;
    const row = this.db
      .prepare(
        `SELECT * FROM pending_photo_uploads
          WHERE user_id = ? AND (upload_ticket = ? OR UPPER(upload_code) = ?)`
      )
      .get(userId, trimmed, trimmed.toUpperCase());
    return row ? this.rowToPendingPhotoUpload(row) : undefined;
  }

  saveUploadedPhotoForTicket(
    uploadTicket: string,
    data: {
      imageBase64: string;
      imageMimeType: string;
      caption?: string;
      fileName?: string;
      uploadedAt?: string;
    }
  ): PendingPhotoUploadRecord | undefined {
    const uploadedAt = data.uploadedAt || new Date().toISOString();
    const res = this.db
      .prepare(
        `UPDATE pending_photo_uploads
            SET status = 'ready',
                image_base64 = ?,
                image_mime_type = ?,
                caption = ?,
                file_name = ?,
                uploaded_at = ?
          WHERE upload_ticket = ? AND status IN ('pending', 'ready')`
      )
      .run(
        data.imageBase64,
        data.imageMimeType,
        data.caption ?? null,
        data.fileName ?? null,
        uploadedAt,
        uploadTicket
      );
    if (Number(res.changes) === 0) return undefined;
    return this.getPendingPhotoUploadByTicketOrCode(uploadTicket);
  }

  markPhotoUploadExpired(uploadTicket: string): void {
    this.db
      .prepare(
        `UPDATE pending_photo_uploads
            SET status = 'expired'
          WHERE upload_ticket = ? AND status = 'pending'`
      )
      .run(uploadTicket);
  }

  consumeReadyPhotoUpload(
    uploadTicket: string,
    consumedAt: string = new Date().toISOString()
  ): PendingPhotoUploadRecord | undefined {
    return this.runInTransaction(() => {
      const current = this.getPendingPhotoUploadByTicketOrCode(uploadTicket);
      if (!current || current.status !== 'ready') return undefined;
      const res = this.db
        .prepare(
          `UPDATE pending_photo_uploads
              SET status = 'consumed', consumed_at = ?
            WHERE upload_ticket = ? AND status = 'ready'`
        )
        .run(consumedAt, uploadTicket);
      if (Number(res.changes) !== 1) return undefined;
      return current;
    });
  }

  // ─── Care Team Messaging ────────────────────────────────────────────────────

  private rowToCareMessage(row: Row): CareMessage {
    return {
      id: asString(row.id),
      hospitalId: asString(row.hospital_id),
      patientId: asString(row.patient_id),
      senderId: asString(row.sender_id),
      senderRole: asString(row.sender_role) === 'clinician' ? 'clinician' : 'patient',
      senderName: asString(row.sender_name),
      content: asString(row.content),
      createdAt: asString(row.created_at),
      ...(asOptString(row.read_at) ? { readAt: asOptString(row.read_at) } : {}),
    };
  }

  addCareMessage(message: CareMessage): CareMessage {
    this.db
      .prepare(
        `INSERT INTO care_messages
          (id, hospital_id, patient_id, sender_id, sender_role, sender_name, content, created_at, read_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        message.id,
        message.hospitalId,
        message.patientId,
        message.senderId,
        message.senderRole,
        message.senderName,
        message.content,
        message.createdAt,
        message.readAt ?? null
      );
    mirrorToSupabase('care_messages', {
      id: message.id,
      hospital_id: message.hospitalId,
      patient_id: message.patientId,
      sender_id: message.senderId,
      sender_role: message.senderRole,
      sender_name: message.senderName,
      content: message.content,
      created_at: message.createdAt,
      read_at: message.readAt ?? null,
    });
    return message;
  }

  listCareMessagesForPatient(
    patientId: string,
    hospitalId: string,
    limit = 100
  ): CareMessage[] {
    return this.db
      .prepare(
        `SELECT * FROM care_messages
          WHERE patient_id = ? AND hospital_id = ?
          ORDER BY created_at ASC
          LIMIT ?`
      )
      .all(patientId, hospitalId, limit)
      .map((row) => this.rowToCareMessage(row));
  }

  listCareMessagesForHospitalPatient(
    hospitalId: string,
    patientId: string,
    limit = 100
  ): CareMessage[] {
    return this.listCareMessagesForPatient(patientId, hospitalId, limit);
  }

  markCareMessagesRead(
    hospitalId: string,
    patientId: string,
    readerRole: 'patient' | 'clinician',
    readAt: string = new Date().toISOString()
  ): number {
    const res = this.db
      .prepare(
        `UPDATE care_messages
            SET read_at = ?
          WHERE hospital_id = ? AND patient_id = ? AND sender_role != ? AND read_at IS NULL`
      )
      .run(readAt, hospitalId, patientId, readerRole);
    return Number(res.changes);
  }

  countUnreadCareMessages(
    hospitalId: string,
    patientId: string,
    readerRole: 'patient' | 'clinician'
  ): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM care_messages
          WHERE hospital_id = ? AND patient_id = ? AND sender_role != ? AND read_at IS NULL`
      )
      .get(hospitalId, patientId, readerRole);
    return row ? asNumber(row.cnt) : 0;
  }

  listLatestCareMessageForPatient(patientId: string, hospitalId: string): CareMessage | undefined {
    const row = this.db
      .prepare(
        `SELECT * FROM care_messages
          WHERE patient_id = ? AND hospital_id = ?
          ORDER BY created_at DESC
          LIMIT 1`
      )
      .get(patientId, hospitalId);
    return row ? this.rowToCareMessage(row) : undefined;
  }

  listLatestCareMessageForHospital(
    hospitalId: string,
    patientId: string
  ): CareMessage | undefined {
    return this.listLatestCareMessageForPatient(patientId, hospitalId);
  }

  listCarePatientIdsForHospital(hospitalId: string): string[] {
    return this.db
      .prepare(
        `SELECT DISTINCT patient_id FROM care_messages WHERE hospital_id = ? ORDER BY patient_id ASC`
      )
      .all(hospitalId)
      .map((row) => asString(row.patient_id));
  }

  listCareHospitalIdsForPatient(patientId: string): string[] {
    return this.db
      .prepare(
        `SELECT DISTINCT hospital_id FROM care_messages WHERE patient_id = ? ORDER BY hospital_id ASC`
      )
      .all(patientId)
      .map((row) => asString(row.hospital_id));
  }

  // ─── Convenience Helpers ────────────────────────────────────────────────────
  getContactsForUser(userId: string) {
    return this.getProfile(userId)?.emergencyContacts ?? [];
  }

  listAllExternalNutritionApps(): [string, string][] {
    return this.db
      .prepare('SELECT user_id, app_name FROM external_nutrition_apps')
      .all()
      .map((r) => [asString(r.user_id), asString(r.app_name)]);
  }
}

let activeStore: SqliteStore | null = null;

export function getStore(): SqliteStore {
  if (!activeStore) {
    activeStore = new SqliteStore(process.env.DHT_DB_PATH?.trim() || env.dbPath);
  }
  return activeStore;
}

export function setStore(store: SqliteStore): SqliteStore {
  if (activeStore && activeStore !== store) {
    activeStore.close();
  }
  activeStore = store;
  return activeStore;
}

export function resetMemoryOrSqliteDb(customPath?: string): SqliteStore {
  const targetPath = customPath ?? (activeStore?.dbPath || process.env.DHT_DB_PATH?.trim() || env.dbPath);
  if (!activeStore || activeStore.dbPath !== targetPath) {
    if (activeStore) {
      activeStore.close();
    }
    activeStore = new SqliteStore(targetPath);
  }
  activeStore.clearAllTables();
  return activeStore;
}
