# DHT — Digital Health Twin

## Presentation guide

DHT is a health-monitoring prototype for patients managing chronic conditions and the care teams
who support them. It brings patient-entered readings, selected Google Health Connect data, safety
check-ins, alerts, and care-team communication into one workflow.

Use this guide as a feature reference and as a starting script. The product is a support tool, not
a diagnosis or a replacement for a clinician or emergency services.

## 30-second introduction

> DHT, or Digital Health Twin, connects a patient's day-to-day health information with a clinical
> team's monitoring workflow. Patients can record readings, connect supported Health Connect data,
> ask the AI companion questions, and contact their care team. A hospital dashboard helps staff
> review risk signals, follow up on missed check-ins, and keep notes and conversations together.
> The aim is to make changes easier to notice and follow up—not to replace medical judgment.

## What the app is designed to address

Health readings and messages can be scattered across devices and conversations. DHT provides a
shared workflow in which:

1. A patient records or imports health information.
2. The app summarizes recent information and highlights signals for attention.
3. Check-ins and emergency alerts can bring an issue to the care team's attention.
4. Staff can review the patient's record, communicate with them, and document follow-up.

## Feature map

| Area | Current capabilities |
|---|---|
| Patient Android app | Patient sign-in and profile; health overview; manual vital logging; Health Connect sync; AI companion chat; wellness, sleep, movement, nutrition, and Ramadan screens; safety check-ins; SOS; family contacts; care-team messaging; English and Arabic interfaces. |
| Hospital web portal | Staff sign-in; patient directory and profiles; risk and alert views; alert acknowledgement and family outreach; clinician notes; patient messaging; AI chat and command proposals; report generation and PDF export; staff management subject to permissions. |
| API and services | Authentication and access checks; patient data and alert storage; scheduled check-in evaluation; hospital updates; optional AI, Gmail, WhatsApp, and push-notification integrations. |

### Patient app

- **Health overview:** Shows the current health score and risk status when a prediction is available,
  recent alerts, recent sleep and activity, a next-step suggestion, and the patient's check-in state.
- **Manual readings:** Supports blood pressure, blood glucose, heart rate, oxygen saturation, steps,
  activity level, and whether medication was taken. The fields available depend on the selected log
  type.
- **Health Connect:** With the matching Android permissions granted, imports supported records from
  the last seven days:
  - Blood pressure and blood glucose
  - Heart rate and resting heart rate
  - Oxygen saturation (SpO2)
  - Daily steps, distance, active calories, and total calories
  - Exercise sessions and duration
  - Sleep sessions and available sleep stages
  - Nutrition records when the source provides the required nutrient values
- **AI companion:** Patients can ask health-related questions and review recent chat history. They
  can attach a photo from the device or upload one from a phone browser. The AI can propose
  readings to log; the patient confirms a proposed log before it is saved.
- **Wellness tracking:** Includes movement and workout logging, sleep routine settings, nutrition
  logging and meal analysis, and Ramadan settings and fasting assessment.
- **Safety check-ins:** Patients can configure the check-in interval and sleep window. The
  sleep-aware scheduler pauses escalation during the configured sleep window and can schedule a new
  check-in when the patient is awake. A missed check-in outside the sleep window can be escalated.
- **SOS:** A patient can trigger an SOS from the app. When location access is granted and the phone
  returns a current fix, the alert includes a Google Maps link. Android tries enabled GPS and
  network location providers rather than relying on GPS alone.
- **Care-team chat:** Patients can exchange messages with linked hospital teams. New messages are
  refreshed while the conversation is open.
- **Profile and settings:** Includes language, patient information, emergency contacts, and
  per-feature settings.

### Hospital portal

- **Overview and triage:** Summarizes the patient list, unacknowledged alerts, higher-risk patients,
  and patients using Ramadan mode. The triage list prioritizes patients by risk score.
- **Patient directory:** Search patients; filter by higher risk, Ramadan mode, missed check-ins, or
  condition; sort by risk, score, or name.
- **Patient profile:** Review patient information, readings, alerts, notes, and contacts. Staff can
  acknowledge alerts and use available family-outreach actions.
- **Alerts:** Filter and sort alerts, group them by type, patient, severity, or status, and save
  view preferences in the browser. Alert records distinguish manual SOS from automated
  missed-check-in and other trigger sources.
- **Care messages:** Search patient conversations and message patients. The portal refreshes its
  live data in the background while visible; it does not require the user to repeatedly reload the
  page.
- **Clinical reports:** Generate a patient report, request AI-assisted report content when the AI
  service is available, and print or download a PDF. A non-live fallback is available when live
  AI generation is unavailable.
- **Hospital AI copilot:** Supports global and patient-specific chat, suggested follow-up questions,
  and proposed actions. Actions are subject to server-side staff permissions; the staff member
  remains responsible for reviewing and executing them.
- **Staff and permissions:** Staff roles include super admin, hospital admin, physician, and care
  agent. `manage_staff` is restricted to super admins; other permissions govern clinical edits,
  basic patient edits, alert management, reports, and AI commands.
- **Language:** The portal supports English and Arabic, including right-to-left presentation.

## How information moves through DHT

```mermaid
flowchart LR
    P[Patient] --> M[Android app]
    HC[Google Health Connect] --> M
    M -->|readings, profile, chat, check-ins, SOS| API[DHT API]
    API --> DB[(Application storage)]
    API <--> AI[AI service and clinical rules]
    API -->|alerts and patient updates| H[Hospital portal]
    H -->|notes, care messages, alert actions| API
    API -->|optional family alert| WA[WhatsApp provider]
    API -->|optional fallback| GM[Gmail]
    API -->|optional queued push| FCM[FCM worker]
```

Health Connect is accessed by the Android host app, not by the hospital website. External services
such as Gemini, WhatsApp, Gmail, Firebase Cloud Messaging, and Redis require their own configuration.

## Safety workflow

```mermaid
flowchart TD
    A[Patient enables check-ins and chooses an interval] --> B[Scheduler creates check-in]
    B --> C{Patient responds in time?}
    C -->|Yes| D[Record response]
    C -->|No| E{Inside configured sleep window?}
    E -->|Yes| F[Pause escalation during sleep]
    F --> W[When awake, scheduler may issue a new check-in]
    W --> C
    E -->|No| M[Create missed-check-in alert]
    M --> H[Notify linked hospital workflow]
    M --> I[Attempt configured family outreach]
    J[Patient presses SOS] --> K[Request current location if available]
    K --> L[Create emergency alert with map link when coordinates arrive]
    L --> H
    L --> I
```

An SOS or missed-check-in alert is an in-app and configured-contact workflow. It does not call
emergency services automatically.

## Prediction workflow

```mermaid
flowchart LR
    A[Readings, sleep, movement, nutrition] --> B[Clinical rules assess current signals]
    A --> C{At least 14 days of history?}
    C -->|No| D[Baseline risk phase]
    C -->|Yes| E[Train or use the patient's personal LSTM]
    B --> F[Combine risk information]
    D --> F
    E --> F
    F --> G[Risk level, score, narrative, suggested actions]
    B --> H[Critical-rule escalation can raise risk]
```

The personal model needs at least 14 days of dated input history. The current model is trained
against the app's clinical-rule risk estimates; it has not been established here as a
clinically-validated prediction model. Treat its output as a review aid, not a medical conclusion.

## Suggested live demo

For a short demonstration, use a demo account and non-emergency sample data. Do not send a real SOS
or contact real family members during a presentation.

### Seeded hospital examples

Sign in to a hospital demo account and open its patient directory. The one-tap Ahmed patient
sign-in represents Ahmed only; use the hospital portal to compare multiple patients.

| Patient | Example to show |
|---|---|
| Ahmed Al-Mansoor (`p-101`) | Low score (16/100) and high-risk signals |
| Omar Al-Harbi (`p-103`) | Good score (82/100), baseline phase |
| Hassan Al-Zahrani (`p-105`) | Medium score (54/100), seeded personalized phase with 16 days of history |

The 16-day patient has 16 dated demo readings and sleep records, so the hospital UI can show the
14-day training threshold as complete. The displayed model phase is seeded demo state; it is not
proof that a live AI-service training run occurred on that installation.

1. **Start on the patient home screen.** Point out the health overview, latest readings, next step,
   and safety check-in.
2. **Open Log Vitals.** Show the supported manual measurements and explain that patients can enter
   readings even when a device is not connected.
3. **Show Health Connect status.** Explain that imported values depend on the user granting each
   permission and that the Android app reads records from the recent seven-day window.
4. **Open the AI companion.** Demonstrate a question or a sample photo workflow. If showing
   extraction, point out that the patient confirms suggested readings before saving them.
5. **Show wellness and Ramadan screens.** Briefly cover sleep, activity, food, and fasting
   assessment.
6. **Show the SOS screen without pressing it.** Explain location permission, the Maps link, and
   configured family/hospital delivery.
7. **Switch to the hospital portal.** Open the overview, select Ahmed, then use the directory to
   compare the good-score and medium-score examples. Review a patient profile, acknowledge a demo
   alert, and show reports or care-team messages.
8. **Close on the boundary.** DHT helps organize monitoring and follow-up; clinicians make care
   decisions, and emergency services must still be contacted directly when needed.

## Presenter script (about 4 minutes)

### Opening

> Hello. This is DHT, or Digital Health Twin. It is designed to connect a patient's daily health
> information with the people who help care for them. The patient app and hospital portal share
> readings, alerts, check-ins, and conversations in one workflow.

### Patient app

> On the patient home screen, we bring the most relevant information together: recent readings,
> health status, current alerts, and the next suggested step. A patient can add measurements
> manually or, on Android, connect Google Health Connect and choose which kinds of data to share.
> The supported data includes blood pressure, glucose, heart rate, oxygen saturation, activity,
> exercise, sleep, and qualifying nutrition records.

> The AI companion gives patients another way to ask questions about their health information.
> They can also attach a photo, such as a monitor reading or meal. If the AI proposes a measurement
> from that photo, the patient reviews and confirms it before it becomes part of the record.

### Safety and communication

> DHT also supports configurable safety check-ins. If a check-in is missed outside the patient's
> sleep window, the system can create an alert for the care workflow and attempt configured
> notifications. The patient can also trigger an SOS. When the phone can provide a current
> location, the alert includes a map link for family or the hospital.

> These alerts do not contact emergency services automatically. They help the configured people
> receive information; they do not replace calling for emergency help.

### Hospital portal

> On the hospital side, staff can sort and filter the patient directory, review alerts, and open a
> patient's readings and history. They can acknowledge an alert, send available family outreach,
> add clinical notes, and message the patient. The portal refreshes data in the background while
> it is open.

> Reports can be generated for a selected patient and exported as a PDF. The AI copilot can answer
> questions and propose actions, but access is controlled by staff permissions and the clinician
> stays in control of whether to act.

### Close

> The goal is to make ongoing monitoring and follow-up easier to organize. DHT is a support tool,
> not a diagnostic system and not a substitute for clinical judgment. Some features also depend on
> the phone's permissions and on external services being configured by the organization.

## Short slide outline

1. **The gap:** Health information and follow-up can be split across apps and conversations.
2. **The product:** A patient Android app connected to a hospital monitoring portal.
3. **Patient workflow:** Log or import data, review trends, ask questions, and complete check-ins.
4. **Care-team workflow:** Triage alerts, review the patient record, communicate, and document.
5. **Safety and AI:** Rules, optional personal modeling, check-ins, SOS, and human review.
6. **Next step:** Demonstrate with test data and identify which integrations the organization wants
   to configure.

## Setup and claims to keep accurate

- **Clinical status:** Do not describe the risk score or LSTM as clinically validated, diagnostic,
  or proven to improve outcomes. The current LSTM learns from clinical-rule estimates, not a
  demonstrated set of patient outcomes.
- **AI availability:** Live Gemini features require the AI service and credentials. Some flows
  have rule-based or locally generated fallbacks, which are not the same as a live AI response.
- **Health Connect:** Only Android is supported by this native bridge. Imports require Health
  Connect to be available and each relevant read permission to be granted. A background sync
  worker can run about every six hours, but Android may defer it.
- **SOS location:** A map link is included only when the phone returns valid coordinates. The
  current Android bridge tries enabled GPS and network providers; indoor reception, device
  settings, and permission state can still prevent a fix.
- **Family messages:** WhatsApp or Gmail credentials and contact details must be configured.
  Meta template-based SOS delivery needs an approved body placeholder such as `{{1}}`. If Meta
  rejects a template, Gmail is only a fallback when enabled, configured, and the contact has an
  email address. Provider acceptance is not always proof that the recipient received the message.
- **Push notifications:** Push delivery requires Firebase configuration, a reachable Redis service,
  and the separate API push worker.
- **Reminders:** Patients can record whether medication was taken, and Ramadan settings include
  medication-timing preferences. Do not promise automated daily medication reminders in a demo;
  a verified scheduled reminder-delivery workflow is not currently part of this guide.
- **Test data:** Demo profiles and generated sample readings are for demonstration. Do not present
  demo counts, scores, or alerts as real patient outcomes.
- **SOS demo:** Use a mock or demo workflow only. Never trigger a real emergency alert just to
  demonstrate the interface.

## Repository map

- Patient Android app: [`apps/mobile/`](./apps/mobile/)
- Hospital portal: [`apps/hospital/`](./apps/hospital/)
- API and notification delivery: [`services/api/`](./services/api/)
- AI service: [`apps/ai-service/`](./apps/ai-service/)
- Project setup and integration notes: [`README.md`](./README.md)
