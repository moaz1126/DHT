-- DHT (Digital Health Twin) — PostgreSQL + TimescaleDB Schema (Supabase-compatible)
-- Run in Supabase SQL Editor or migration runner.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
-- Enable TimescaleDB if available on your Postgres instance:
-- CREATE EXTENSION IF NOT EXISTS timescaledb;

-- ─── Profiles (extends Supabase auth.users) ──────────────────────────────────

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'physician', 'hospital_admin', 'health_authority')),
  name TEXT NOT NULL,
  name_ar TEXT,
  age INT CHECK (age > 0 AND age < 130),
  weight_kg NUMERIC(5,2),
  height_cm NUMERIC(5,2),
  conditions TEXT[] NOT NULL DEFAULT '{}', -- ('hypertension', 'diabetes', 'heart_disease')
  diabetes_type TEXT CHECK (diabetes_type IN ('type_1', 'type_2', 'gestational', 'prediabetes')),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ar')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  fcm_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Medications ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS medications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('once_daily', 'twice_daily', 'three_times_daily', 'as_needed')),
  timings TEXT[] NOT NULL DEFAULT '{}',
  ramadan_timings TEXT[] DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Emergency Contacts (Family) ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relation TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT,
  notify_on TEXT[] NOT NULL DEFAULT ARRAY['critical', 'emergency'],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Health Readings (Time-Series) ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS health_readings (
  id UUID DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  bp_systolic INT,
  bp_diastolic INT,
  bpm INT,
  resting_bpm INT,
  glucose_mg_dl NUMERIC(6,2),
  spo2 NUMERIC(4,1),
  weight_kg NUMERIC(5,2),
  steps INT,
  active_minutes INT,
  mood_score SMALLINT CHECK (mood_score BETWEEN 1 AND 5),
  symptoms TEXT[] DEFAULT '{}',
  medication_taken BOOLEAN,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'health_connect', 'device')),
  notes TEXT,
  fasting_status TEXT NOT NULL DEFAULT 'not_fasting' CHECK (fasting_status IN ('fasting', 'not_fasting', 'ramadan_fasting')),
  PRIMARY KEY (id, timestamp)
);

CREATE INDEX IF NOT EXISTS idx_health_readings_user_time ON health_readings (user_id, timestamp DESC);
-- Optional TimescaleDB hypertable conversion:
-- SELECT create_hypertable('health_readings', 'timestamp', if_not_exists => TRUE);

-- ─── Sleep Sessions ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sleep_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  duration_minutes INT NOT NULL,
  stages JSONB NOT NULL DEFAULT '[]',
  efficiency_percent NUMERIC(5,2),
  score SMALLINT CHECK (score BETWEEN 0 AND 100),
  source TEXT NOT NULL DEFAULT 'health_connect' CHECK (source IN ('manual', 'health_connect', 'device')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sleep_sessions_user_time ON sleep_sessions (user_id, start_time DESC);

-- ─── Food & Nutrition Logs ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS food_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('suhoor', 'breakfast', 'lunch', 'dinner', 'iftar', 'snack')),
  items JSONB NOT NULL DEFAULT '[]',
  total_calories NUMERIC(7,2) NOT NULL DEFAULT 0,
  total_carbs NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_sodium NUMERIC(7,2) NOT NULL DEFAULT 0,
  total_sugar NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_saturated_fat NUMERIC(6,2) NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'health_connect', 'gemini_vision')),
  source_app TEXT,
  ai_impact_note TEXT,
  image_url TEXT
);

CREATE INDEX IF NOT EXISTS idx_food_logs_user_time ON food_logs (user_id, timestamp DESC);

-- ─── Ramadan Settings ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ramadan_settings (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  fasting_recommendation JSONB,
  suhoor_time TEXT NOT NULL DEFAULT '04:30',
  iftar_time TEXT NOT NULL DEFAULT '18:30',
  hydration_reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  medication_reminders_adjusted BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Personal AI Models ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_models (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  model_path TEXT NOT NULL,
  trained_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  days_of_data INT NOT NULL DEFAULT 0,
  accuracy_score NUMERIC(4,3),
  baseline_stats JSONB NOT NULL DEFAULT '{}'
);

-- ─── Daily Predictions ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS predictions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  predicted_for DATE NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('baseline_gemini', 'personalized_lstm')),
  training_days_count INT NOT NULL DEFAULT 0,
  overall_risk_score NUMERIC(4,3) NOT NULL CHECK (overall_risk_score BETWEEN 0 AND 1),
  health_score SMALLINT NOT NULL CHECK (health_score BETWEEN 0 AND 100),
  metric_scores JSONB NOT NULL DEFAULT '{}',
  gemini_narrative TEXT NOT NULL,
  gemini_narrative_ar TEXT,
  recommended_actions TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, predicted_for)
);

-- ─── AI Insights ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ai_insights (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('daily_summary', 'anomaly', 'trend', 'meal_analysis', 'ramadan_check')),
  content TEXT NOT NULL,
  content_ar TEXT,
  confidence NUMERIC(4,3) NOT NULL DEFAULT 0.8,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Alerts ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('info', 'warning', 'high', 'critical', 'emergency')),
  type TEXT NOT NULL CHECK (type IN ('reading_anomaly', 'missed_checkin', 'prediction', 'emergency', 'ramadan_risk')),
  message TEXT NOT NULL,
  message_ar TEXT,
  channels TEXT[] NOT NULL DEFAULT ARRAY['push'],
  hospital_notified BOOLEAN NOT NULL DEFAULT FALSE,
  family_notified BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_user_created ON alerts (user_id, created_at DESC);

-- ─── Emergency Check-In Config & Events ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS checkin_configs (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  interval_hours SMALLINT NOT NULL DEFAULT 4 CHECK (interval_hours IN (2, 4, 8, 12)),
  grace_period_minutes INT NOT NULL DEFAULT 15,
  sleep_aware BOOLEAN NOT NULL DEFAULT TRUE,
  sleep_start TEXT NOT NULL DEFAULT '23:00',
  sleep_end TEXT NOT NULL DEFAULT '07:00',
  wake_up_checkin_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notify_family_on_miss BOOLEAN NOT NULL DEFAULT TRUE,
  notify_hospital_on_miss BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checkin_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  trigger_reason TEXT NOT NULL DEFAULT 'scheduled' CHECK (trigger_reason IN ('scheduled', 'critical_reading', 'wake_up')),
  scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  paused_for_sleep BOOLEAN NOT NULL DEFAULT FALSE,
  missed BOOLEAN NOT NULL DEFAULT FALSE,
  alert_sent BOOLEAN NOT NULL DEFAULT FALSE
);

-- ─── Feature Toggles ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_features (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  health_connect_sync BOOLEAN NOT NULL DEFAULT TRUE,
  ai_predictions BOOLEAN NOT NULL DEFAULT TRUE,
  hospital_sharing BOOLEAN NOT NULL DEFAULT TRUE,
  emergency_checkin BOOLEAN NOT NULL DEFAULT TRUE,
  family_alerts_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
  family_alerts_sms BOOLEAN NOT NULL DEFAULT FALSE,
  family_alerts_email BOOLEAN NOT NULL DEFAULT TRUE,
  hospital_alerts_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  daily_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  sleep_tracking BOOLEAN NOT NULL DEFAULT TRUE,
  nutrition_tracking BOOLEAN NOT NULL DEFAULT TRUE,
  ramadan_mode BOOLEAN NOT NULL DEFAULT FALSE,
  gemini_chat BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE user_features
  ADD COLUMN IF NOT EXISTS family_alerts_email BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE user_features SET family_alerts_sms = FALSE;

-- ─── Hospitals & Provider Links ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hospitals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  name_ar TEXT,
  type TEXT NOT NULL DEFAULT 'hospital' CHECK (type IN ('hospital', 'clinic', 'health_authority')),
  country TEXT NOT NULL,
  city TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_whatsapp TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hospital_staff (
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT,
  PRIMARY KEY (hospital_id, user_id)
);

CREATE TABLE IF NOT EXISTS hospital_patients (
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  physician_id UUID REFERENCES profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (hospital_id, patient_id)
);

CREATE TABLE IF NOT EXISTS physician_notes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES profiles(id),
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Row Level Security (Baseline) ───────────────────────────────────────────

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE health_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sleep_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkin_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ramadan_settings ENABLE ROW LEVEL SECURITY;

-- Patients can read/write their own rows; linked hospital staff can read when hospital_sharing = TRUE.
CREATE POLICY "Users manage own profile" ON profiles
  FOR ALL USING (auth.uid() = id);

CREATE POLICY "Patients manage own readings" ON health_readings
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Linked hospitals view shared readings" ON health_readings
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM hospital_patients hp
      JOIN hospital_staff hs ON hs.hospital_id = hp.hospital_id
      JOIN user_features uf ON uf.user_id = hp.patient_id
      WHERE hp.patient_id = health_readings.user_id
        AND hs.user_id = auth.uid()
        AND hp.active = TRUE
        AND uf.hospital_sharing = TRUE
    )
  );
