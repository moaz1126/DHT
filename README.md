# 🫀 DHT – Digital Health Twin

> AI-powered health companion for people with chronic diseases (Hypertension, Diabetes, Heart Disease)

## Project Structure

| App/Package | Tech | Purpose |
|---|---|---|
| `apps/mobile` | LynxJS (Android) | Patient-facing mobile app (`@lynx-js/react` + `@lynx-js/rspeedy`) |
| `apps/hospital` | Next.js 15 | Hospital & Health Gov provider dashboard |
| `apps/ai-service` | Python FastAPI | Gemini AI + 14-day Personal LSTM prediction engine |
| `services/api` | Node.js + Express | Main backend API, sleep-aware check-ins, WhatsApp/SMS & WebSockets |
| `packages/types` | TypeScript | Shared type definitions (`@dht/types`) |
| `packages/ui` | TypeScript | Design tokens & brand system (`@dht/ui`) |
| `packages/config` | JSON | Shared TypeScript config (`@dht/config`) |
| `infra/supabase/schema.sql` | PostgreSQL + TimescaleDB | Database schema & Row Level Security policies |

## Brand Colors

- **Primary Green**: `#22C55E`
- **Dark Green**: `#15803D`
- **Light Green**: `#DCFCE7`
- **Accent**: `#10B981`

## Quick Start

```bash
# Install Node workspace dependencies
pnpm install

# Typecheck & build all TypeScript/Lynx/Next.js packages
pnpm typecheck
pnpm build

# Run backend tests
pnpm --filter @dht/api test

# Run individual services
pnpm --filter @dht/api dev        # API on :3000
pnpm --filter @dht/hospital dev   # Hospital dashboard on :3001
pnpm --filter @dht/mobile dev     # LynxJS mobile bundle server
```

### AI Service (`apps/ai-service`)

```bash
cd apps/ai-service
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 8000

# Run AI tests
.venv/bin/pytest -v
```

## Key Features

- 📊 Daily vitals tracking (BP, glucose, resting BPM, movement/steps, SpO2)
- 🔗 Google Health Connect sync + external Nutrition app detection (`MyFitnessPal`, `Samsung Health`, etc.)
- 🤖 Two-phase AI: Gemini Flash/Pro + Clinical Rules (Days 0–14) → Per-user 14-day LSTM Digital Twin (Day 14+)
- 📷 AI Vision attachments: photograph a BP cuff, glucometer, or meal and confirm extracted readings in one tap
- 🗒️ AI-captured clinical notes saved to the patient's hospital chart (clearly labeled as AI chat captures)
- 🩺 Secure care-team messaging between patients and their linked hospital clinicians
- 🛡️ Hospital RBAC: super admin, hospital admin, physician, and care agent with role-derived permissions
- 🤖 Permission-aware hospital AI copilot that proposes and executes clinical actions
- 🌙 Ramadan Mode with AI fasting suitability evaluation & Suhoor/Iftar meal/medication awareness
- 😴 Sleep tracking & sleep-aware emergency check-in timer (pauses during sleep window, escalates when awake & missed)
- 🍽️ Nutrition tracking + Gemini Vision meal analysis
- 💬 WhatsApp (Meta Cloud / Twilio) & SMS alerts for family and hospitals
- 🏥 Real-time hospital dashboard with WebSocket alerts, risk charts & physician notes
- 🎛️ Per-feature toggles (all features can be switched ON/OFF anytime)
- 🌍 English + Arabic (RTL) support

## Hospital Demo Accounts

| Role | Email | Password |
|---|---|---|
| Super Admin | `director@kingfaisal-health.org` | `DhtDirector2026!` |
| Physician | `dr.nadia@kingfaisal-health.org` | `DhtHospital2026!` |
| Physician | `dr.tariq@kingfaisal-health.org` | `DhtDoctor2026!` |
| Hospital Admin | `nurse.sara@kingfaisal-health.org` | `DhtNurse2026!` |

Patient demo: `ahmed.mansoor@patient.sa` / `Patient2026!`
