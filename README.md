# 🫀 DHT – Digital Health Twin

> AI-powered health companion for people with chronic diseases (Hypertension, Diabetes, Heart Disease)

## Project Structure

| App/Package | Tech | Purpose |
|---|---|---|
| `apps/mobile` | LynxJS (Android) | Patient-facing mobile app (`@lynx-js/react` + `@lynx-js/rspeedy`) |
| `apps/hospital` | Next.js 15 | Hospital & Health Gov provider dashboard |
| `apps/ai-service` | Python FastAPI | Gemini AI + 14-day Personal LSTM prediction engine |
| `services/api` | Node.js + Express | Main backend API, sleep-aware check-ins, WhatsApp/email & WebSockets |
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
- 💬 WhatsApp (Meta Cloud / Twilio) and Gmail email alerts for family
- 🏥 Real-time hospital dashboard with WebSocket alerts, risk charts & physician notes
- 🎛️ Per-feature toggles (all features can be switched ON/OFF anytime)
- 🌍 English + Arabic (RTL) support

## Hospital Demo Accounts

| Role | Email | Password |
|---|---|---|
| Super Admin | `director@example.invalid` | `DhtDirector2026!` |
| Physician | `physician1@example.invalid` | `DhtHospital2026!` |
| Physician | `physician2@example.invalid` | `DhtDoctor2026!` |
| Hospital Admin | `nurse@example.invalid` | `DhtNurse2026!` |

Mobile patient demo: use **Demo Patient Sign-In (Ahmed)**. This demo route requires
`ENABLE_DEMO_AUTH=true` in production and signs into the seeded demo patient by its internal ID,
so anonymizing the account email does not break the demo button.

### Hospital presentation patients

Sign in to a hospital demo account above and open **Patients** to compare the seeded sample
profiles. The Ahmed patient button signs into one patient account only; the hospital directory is
where staff can review the full cohort.

| Demo patient | Example in the directory |
|---|---|
| Ahmed Al-Mansoor (`p-101`) | Low health score (16/100), high-risk example |
| Omar Al-Harbi (`p-103`) | Good health score (82/100), baseline phase |
| Hassan Al-Zahrani (`p-105`) | Medium health score (54/100), personalized phase with 16/14 demo training days |

These are synthetic presentation records, not real patients or clinical outcome data. Existing
seeded databases are backfilled with missing dated sample readings, sleep, and prediction records
without replacing records already present. The 16/14 display is seeded demo state and history; the
AI service must be running and receive a prediction request to create a real per-user model
artifact.

### Family notification delivery status

The API records a Twilio message as pending when Twilio accepts it. Only a signed Twilio
`delivered` or `read` status callback marks a family alert as delivered. To receive callbacks,
set `PUBLIC_API_BASE_URL` to the public HTTPS API origin; Twilio must be able to reach
`/api/notifications/twilio/status`. The API validates callback signatures with
`TWILIO_AUTH_TOKEN`.

WhatsApp is attempted first; if it is disabled or fails, a configured Gmail account can send
the family alert to the contact's email address. Configure the Gmail API OAuth client with the
`gmail.send` scope: enable the Gmail API in Google Cloud, authorize the account that will send
alerts, and obtain its OAuth refresh token. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`,
`GMAIL_REFRESH_TOKEN`, and `GMAIL_FROM_EMAIL` on the API server; the sender must be that Gmail
account or one of its verified aliases. Keep credentials in the server's private `.env` file,
never in mobile code or source control. Gmail's free account sending quotas apply, and Gmail API
acceptance does not confirm delivery to the recipient. Existing family contacts need an email
address added before they can receive email alerts.

Family alert messages are formatted Arabic first, then English. Alerts with an Arabic message
use that localized text; if one is unavailable, the Arabic section asks the recipient to refer to
the English details below.

For Meta WhatsApp Cloud API, leave `WHATSAPP_TEMPLATE_NAME` empty to send a free-form text
message. This works only while the recipient's 24-hour customer-service window is open (for example,
after they message the business number); restart the API after changing `.env`. If a template name
is configured, DHT sends a template instead of text. The built-in `hello_world` template can be used
to test template sending with `WHATSAPP_TEMPLATE_LANGUAGE=en_US` and
`WHATSAPP_TEMPLATE_INCLUDE_ALERT=false`. For SOS alerts outside the service window, create and get
approval for a utility template whose body includes one placeholder (`{{1}}`), then set its exact
name/language and set `WHATSAPP_TEMPLATE_INCLUDE_ALERT=true` to pass non-emergency alert text into
that placeholder. Emergency SOS always includes its full bilingual message (including a map link
when location is available) in the template parameter. Therefore, the configured SOS template must
include a matching body placeholder; if Meta rejects it, DHT tries Gmail when enabled and the
contact has an email address.

SMS alerts are disabled. The legacy SMS feature column is retained only for database
compatibility and is forced off. Meta Cloud API acceptance is not a delivery receipt, so
Meta-only WhatsApp messages remain unconfirmed until a Meta delivery webhook is implemented.
WhatsApp business-initiated messages may also require an approved template and recipient consent.

### Android push notifications

The API can queue safety check-in, missed-check-in, and clinician care-message notifications
through Firebase Cloud Messaging (FCM). Enable them with `PUSH_NOTIFICATIONS_ENABLED=true`,
set `FIREBASE_PROJECT_ID`, configure Google Application Default Credentials for the API/worker,
and set `REDIS_URL` to a reachable Redis instance. Run the API and the separate worker:

```bash
pnpm --filter @dht/api dev
pnpm --filter @dht/api worker:push:dev
```

The mobile project includes an Android host scaffold with native push and Google Health Connect
bridges for application ID `com.dht.mobile`; Lynx Explorer cannot provide these project-specific
native modules. The Android app keeps the patient token and API URL in encrypted preferences and
restores the sign-in while the token is valid (tokens expire after 7 days). The emulator can reach
the development computer at `http://10.0.2.2:3000`; a physical phone needs a reachable computer
LAN IP or a deployed HTTPS API. AI photo attachments use Android's system photo picker and are
resized to JPEG under the API's 4 MB image limit.

To build an APK, open `apps/mobile/android` in Android Studio with JDK 17+ and Android SDK 36,
add the Firebase Android app's `google-services.json` under `apps/mobile/android/app`, and build
the `:app:assembleDebug` task. Health Connect imports the last 7 days after the patient grants
the requested data permissions, then schedules background syncs about every 6 hours (Android
may defer them for battery/network conditions). Automatic sync also requires Health Connect
background-read permission and a reachable API URL. Sign-out and disabling Health Connect cancel
the worker and clear its encrypted background-sync credentials. Health Connect is built into
Android 14+; on Android 9-13, install/update the Health Connect app. Production distribution also
requires the appropriate Health Connect data-access declarations in Google Play Console.

To test Health Connect, use an Android 14+ emulator image that includes Google Play and Health
Connect. Add test records through a compatible health app (for example, Health Connect Toolbox),
sign in to DHT, grant the requested permissions, and tap **Sync HC**. The six-hour worker is not
an immediate test mechanism; verify background sync separately after granting background-read
access. The current emulator does not have the Health Connect provider installed, so record import
still needs an end-to-end test. Push delivery still requires the FCM/Redis/API worker setup above;
keep Firebase service-account credentials out of source control.
