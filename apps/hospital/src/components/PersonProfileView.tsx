'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bot,
  Clock,
  Droplets,
  Dumbbell,
  ExternalLink,
  FileDown,
  Flame,
  Footprints,
  HeartPulse,
  Mail,
  MapPin,
  MessageSquare,
  Moon,
  Pencil,
  Phone,
  Pill,
  Route,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  User,
  Users,
  Utensils,
} from 'lucide-react';
import type {
  ActivityLevel,
  Alert,
  EmergencyContact,
  ExerciseSession,
  HealthReading,
  NotificationDeliveryResult,
} from '@dht/types';
import type {
  PingFamilyOptions,
  PingFamilyResponse,
  UpdatePatientProfilePayload,
} from '@/context/HospitalStoreContext';
import { buildLocalClinicalReport, type ExtendedPatient } from '@/lib/demoData';
import { downloadClinicalReportPdf } from '@/lib/pdfGenerator';
import { getCheckInBadgeDetails, resolvePatientIdType } from '@/lib/clinicalHelpers';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import {
  translateActivityLevel,
  translateChannel,
  translateCheckInStatus,
  translateCondition,
  translateDiabetesType,
  translateExerciseType,
  translateFrequency,
  translateGender,
  translateIdType,
  translateMealType,
  translateModelPhase,
  translateRiskLevel,
} from '@/i18n/messages';
import { CheckInStatusBadge, HospitalAlertRow } from './AlertStatusComponents';

function shortClinicianName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return name;
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

function activityBadgeClass(level: ActivityLevel | undefined): string {
  switch (level) {
    case 'high':
      return 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200';
    case 'moderate':
      return 'bg-sky-100 text-sky-800 ring-1 ring-sky-200';
    case 'low':
      return 'bg-slate-100 text-slate-700 ring-1 ring-slate-200';
    default:
      return 'bg-slate-100 text-slate-500 ring-1 ring-slate-200';
  }
}
import { EditPatientModal } from './EditPatientModal';
import { HospitalAiChatPanel } from './HospitalAiChatPanel';
import { VitalsChart, type ChartFocusMode } from './VitalsChart';

type ProfileTab =
  | 'overview'
  | 'sleep_nutrition'
  | 'ai_assistant'
  | 'identity_contacts'
  | 'alerts_history';

interface Props {
  patient: ExtendedPatient;
  readings?: HealthReading[];
  patientAlerts: (Alert & { patientName: string; phone?: string })[];
  staffName: string;
  onAddNote: (patientId: string, note: string) => Promise<void>;
  onAddEmergencyContact: (
    patientId: string,
    contact: Omit<EmergencyContact, 'id'> & { id?: string }
  ) => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onPingFamily: (
    patientId: string,
    options?: string | PingFamilyOptions
  ) => Promise<PingFamilyResponse>;
  alertPingResults?: Record<string, PingFamilyResponse>;
  onClearAlertPingResult?: (alertId: string) => void;
  onUpdatePatient: (
    patientId: string,
    patch: UpdatePatientProfilePayload
  ) => Promise<ExtendedPatient>;
  onRemoveFromPanel?: (patientId: string) => Promise<void>;
  canRemoveFromPanel?: boolean;
}

export function PersonProfileView({
  patient,
  readings,
  patientAlerts,
  staffName,
  onAddNote,
  onAddEmergencyContact,
  onAcknowledgeAlert,
  onPingFamily,
  alertPingResults,
  onClearAlertPingResult,
  onUpdatePatient,
  onRemoveFromPanel,
  canRemoveFromPanel = false,
}: Props) {
  const { locale, isRtl, t, localePath, formatDateTime } = useI18n();
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [chartMode, setChartMode] = useState<ChartFocusMode>('all');
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [pingingContactId, setPingingContactId] = useState<string | null>(null);
  const [pingDeliveries, setPingDeliveries] = useState<NotificationDeliveryResult[] | null>(null);
  const [pingError, setPingError] = useState('');
  const [cName, setCName] = useState('');
  const [cRelation, setCRelation] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState('');
  const [ackError, setAckError] = useState('');
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');

  const riskPct = Math.round(patient.currentRiskScore * 100);
  const bmi =
    patient.weight && patient.height
      ? (patient.weight / Math.pow(patient.height / 100, 2)).toFixed(1)
      : '--';

  const displayName = localizePatientName(patient, locale);
  const secondaryName = locale === 'ar' ? patient.name : patient.nameAr;
  const listSeparator = locale === 'ar' ? '، ' : ', ';

  const localizedPredictionNarrative = patient.lastPrediction
    ? locale === 'ar'
      ? patient.lastPrediction.geminiNarrativeAr ||
        localizeText(patient.lastPrediction.geminiNarrative, locale)
      : patient.lastPrediction.geminiNarrative
    : '';

  const localizedPredictionActions = patient.lastPrediction
    ? locale === 'ar'
      ? patient.lastPrediction.recommendedActionsAr?.length
        ? patient.lastPrediction.recommendedActionsAr
        : patient.lastPrediction.recommendedActions.map((a) => localizeText(a, locale))
      : patient.lastPrediction.recommendedActions
    : [];

  const localizedRamadanReasoning =
    locale === 'ar'
      ? patient.ramadanReasoningAr || localizeText(patient.ramadanReasoning, locale)
      : patient.ramadanReasoning;

  const localizedRamadanPrecautions =
    locale === 'ar'
      ? patient.ramadanPrecautionsAr?.length
        ? patient.ramadanPrecautionsAr
        : (patient.ramadanPrecautions ?? []).map((p) => localizeText(p, locale))
      : patient.ramadanPrecautions ?? [];

  const exerciseSessions = useMemo<ExerciseSession[]>(() => {
    const merged: ExerciseSession[] = [];
    const seen = new Set<string>();

    const collect = (list?: ExerciseSession[]) => {
      if (!list) return;
      for (const s of list) {
        const key = s.id || `${s.type}-${s.startTime}-${s.title}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(s);
      }
    };

    if (readings && readings.length > 0) {
      for (const r of readings) {
        collect(r.exerciseSessions);
      }
    }
    collect(patient.lastReading?.exerciseSessions);

    return merged.sort((a, b) => b.startTime.localeCompare(a.startTime));
  }, [readings, patient.lastReading?.exerciseSessions]);

  const sleepWindowText = patient.checkInStatus?.sleepWindow || '23:00-07:00';
  const checkInStatusLabel = translateCheckInStatus(patient.checkInStatus?.status, locale);
  const checkInDetails = getCheckInBadgeDetails(patient.checkInStatus);
  const resolvedIdType = resolvePatientIdType(patient);
  const phaseLabel = translateModelPhase(patient.lastPrediction?.phase, locale);
  const effectiveActivityLevel = patient.activityLevel ?? patient.lastReading?.activityLevel;

  function handleQuickPdf() {
    const report = buildLocalClinicalReport(patient, staffName, 'full', locale);
    void downloadClinicalReportPdf(report, patient, locale);
  }

  async function handleTriggerFamilyPing(contactId: string) {
    setPingingContactId(contactId);
    setPingError('');
    try {
      const res = await onPingFamily(patient.userId, contactId);
      setPingDeliveries(res.deliveries ?? []);
    } catch (err) {
      setPingDeliveries(null);
      setPingError(err instanceof Error ? err.message : t.profile.pingError);
    } finally {
      setPingingContactId(null);
    }
  }

  async function submitNote() {
    if (!noteInput.trim() || savingNote) return;
    setNoteError('');
    setSavingNote(true);
    try {
      await onAddNote(patient.userId, noteInput.trim());
      setNoteInput('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : t.profile.noteSaveError);
    } finally {
      setSavingNote(false);
    }
  }

  async function submitFamilyContact(e: React.FormEvent) {
    e.preventDefault();
    setContactError('');
    if (
      !cName.trim() ||
      (!cEmail.trim() && cPhone.replace(/\D/g, '').length < 6)
    ) {
      setContactError(t.profile.contactValidationError);
      return;
    }
    setSavingContact(true);
    try {
      await onAddEmergencyContact(patient.userId, {
        name: cName.trim(),
        relation: cRelation.trim() || 'Family',
        phone: cPhone.trim() || undefined,
        whatsapp: cPhone.trim() || undefined,
        email: cEmail.trim() || undefined,
        notifyOn: ['high', 'critical', 'emergency'],
      });
      setCName('');
      setCRelation('');
      setCPhone('');
      setCEmail('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : t.profile.contactSaveError);
    } finally {
      setSavingContact(false);
    }
  }

  async function handleAckAlert(alertId: string) {
    setAckError('');
    try {
      await onAcknowledgeAlert(alertId);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Failed to acknowledge alert');
    }
  }

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={localePath('/patients')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <BackIcon className="h-3.5 w-3.5" />
          {t.profile.backToDirectory}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5 text-green-600" />
            {t.profile.editPatientInfoBtn}
          </button>
          <button
            type="button"
            onClick={() => setTab('ai_assistant')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-xs font-semibold text-green-800 shadow-sm hover:bg-green-100"
          >
            <Bot className="h-3.5 w-3.5 text-green-700" />
            {t.profile.askAiPatientBtn}
          </button>
          <Link
            href={localePath(`/reports/${patient.userId}`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.common.aiReport}
          </Link>
          {canRemoveFromPanel && onRemoveFromPanel ? (
            <button
              type="button"
              onClick={() => {
                setRemoveError('');
                setRemoveOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-600 shadow-sm hover:bg-red-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.panel.removeFromPanel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleQuickPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <FileDown className="h-3.5 w-3.5" />
            {t.common.exportPdfReport}
          </button>
        </div>
      </div>

      {/* Patient Identity Hero Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold text-white shadow-sm ${
                riskPct >= 75
                  ? 'bg-red-600'
                  : riskPct >= 50
                  ? 'bg-amber-500'
                  : 'bg-green-600'
              }`}
            >
              {patient.name
                .split(' ')
                .slice(0, 2)
                .map((s) => s[0])
                .join('')}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold text-slate-900">{displayName}</h2>
                {secondaryName && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-sm font-medium text-slate-700">
                    {secondaryName}
                  </span>
                )}
                <span
                  dir="ltr"
                  className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-600"
                >
                  {patient.mrn || patient.userId}
                </span>
                {patient.nationalId && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    <span>{translateIdType(resolvePatientIdType(patient), locale)}:</span>
                    <span dir="ltr" className="font-mono text-slate-900">
                      {patient.nationalId}
                    </span>
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                  <Phone className="h-3.5 w-3.5 text-green-600" />
                  <span dir="ltr">{patient.phone || t.common.noPhoneOnFile}</span>
                </span>
                {patient.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {localizeText(patient.city, locale)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  {t.profile.agePrefix} {patient.age}{' '}
                  {patient.gender ? `• ${translateGender(patient.gender, locale)}` : ''}
                </span>
                {patient.bloodType && (
                  <span dir="ltr" className="inline-flex items-center gap-1 font-semibold text-red-700">
                    <Droplets className="h-3.5 w-3.5" />
                    {patient.bloodType}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {patient.conditions.map((cond) => (
                  <span
                    key={cond}
                    className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-800 ring-1 ring-green-200"
                  >
                    {translateCondition(cond, locale)}
                  </span>
                ))}
                {patient.externalNutritionApp && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    <Utensils className="h-3 w-3" />
                    {patient.externalNutritionApp}
                  </span>
                )}
                {patient.ramadanMode && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      patient.fastingRecommended === false
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <Moon className="h-3 w-3" />
                    {patient.fastingRecommended === false
                      ? t.profile.fastingNotAdvised
                      : t.profile.ramadanActive}
                  </span>
                )}
                <CheckInStatusBadge checkInStatus={patient.checkInStatus} />
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    patient.checkInStatus?.status === 'missed'
                      ? 'bg-red-100 text-red-700'
                      : patient.checkInStatus?.status === 'paused_sleeping'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {t.overview.checkInLabel}: {checkInStatusLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                  <Clock className="h-3 w-3" />
                  {t.overview.sleepWindowLabel}: <span dir="ltr">{sleepWindowText}</span>
                </span>
                {effectiveActivityLevel && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${activityBadgeClass(
                      effectiveActivityLevel
                    )}`}
                  >
                    <Activity className="h-3 w-3" />
                    {t.profile.activityLevelLabel}:{' '}
                    {translateActivityLevel(effectiveActivityLevel, locale)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Score Metrics Panel */}
          <div className="grid grid-cols-2 gap-3 sm:w-auto">
            <div
              className={`rounded-2xl border p-3.5 ${
                riskPct >= 75
                  ? 'border-red-200 bg-red-50'
                  : riskPct >= 50
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-green-200 bg-green-50'
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                {t.profile.aiNextDayRisk}
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  riskPct >= 75
                    ? 'text-red-700'
                    : riskPct >= 50
                    ? 'text-amber-700'
                    : 'text-green-700'
                }`}
              >
                {riskPct}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {phaseLabel} (
                {patient.lastPrediction?.phase === 'personalized_lstm'
                  ? `${patient.lastPrediction.trainingDaysCount} ${t.common.daysUnit}`
                  : `${patient.lastPrediction?.trainingDaysCount ?? 1}/14 ${t.common.daysUnit}`}
                )
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                {t.profile.twinHealthScore}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {patient.healthScore}
                <span className="text-sm font-normal text-slate-400">/100</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {shortClinicianName(localizeText(patient.primaryPhysician || staffName, locale))}
              </p>
            </div>
          </div>
        </div>

        {/* Profile Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {(
            [
              { id: 'overview', label: t.profile.tabOverview },
              { id: 'sleep_nutrition', label: t.profile.tabSleepNutrition },
              { id: 'ai_assistant', label: t.profile.tabAiAssistant },
              { id: 'identity_contacts', label: t.profile.tabIdentityContacts },
              {
                id: 'alerts_history',
                label: `${t.profile.tabAlertsHistory} (${patientAlerts.length})`,
              },
            ] as { id: ProfileTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-green-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {item.id === 'ai_assistant' && <Bot className="h-3.5 w-3.5" />}
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {pingError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          <span>{pingError}</span>
          <button
            type="button"
            onClick={() => setPingError('')}
            className="text-red-700 underline hover:text-red-900"
          >
            {t.common.dismiss}
          </button>
        </div>
      )}

      {pingDeliveries !== null && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              {t.profile.familyContactsTitle}
            </span>
            <button
              type="button"
              onClick={() => setPingDeliveries(null)}
              className="text-xs font-semibold text-slate-500 underline hover:text-slate-800"
            >
              {t.common.dismiss}
            </button>
          </div>
          {pingDeliveries.length === 0 ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              {t.profile.pingNoDeliveries}
            </p>
          ) : (
            pingDeliveries.map((d, idx) => {
              const isDelivered = Boolean(d.delivered);
              const isSubmitted =
                ['accepted', 'queued', 'sending', 'sent'].includes(d.status) && !d.delivered;
              const isSimulated = d.status === 'unconfigured_simulated';
              return (
                <div
                  key={`${d.contactId || d.phone || d.email}-${d.channel}-${idx}`}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                    isDelivered
                      ? 'border-green-200 bg-green-50 text-green-900'
                      : isSubmitted || isSimulated
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-red-200 bg-red-50 text-red-900'
                  }`}
                >
                  <div>
                    <p className="font-bold">
                      {isDelivered
                        ? `✓ ${t.profile.pingDeliveredSuccess}`
                        : isSubmitted
                        ? `✓ ${t.profile.pingSentSuccess}`
                        : isSimulated
                        ? `⚠ ${t.profile.pingUnconfiguredNotice}`
                        : `✕ ${t.profile.pingFailedNotice}${d.error ? ` — ${d.error}` : ''}`}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-90">
                      {d.recipientName} (<span dir="ltr">{d.phone || d.email}</span>) •{' '}
                      {translateChannel(d.channel, locale)}
                      {d.providerId ? ` • ID: ${d.providerId}` : ''}
                    </p>
                  </div>
                  {d.waMeLink && (
                    <a
                      href={d.waMeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                    >
                      {t.profile.openWhatsappWeb}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 1: Overview & Charts */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Core Clinical Vitals Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-slate-500">{t.profile.bloodPressure}</p>
              <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {patient.lastReading?.bpSystolic ?? '--'}/{patient.lastReading?.bpDiastolic ?? '--'}
              </p>
              <p className="text-[11px] text-slate-400">{t.common.mmHg}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-slate-500">{t.profile.bloodGlucose}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {patient.lastReading?.glucoseMgDl ?? '--'}
              </p>
              <p className="text-[11px] text-slate-400">{t.common.mgDl}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-slate-500">{t.profile.restingHeartRate}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {patient.lastReading?.restingBpm ?? '--'}
              </p>
              <p className="text-[11px] text-slate-400">{t.common.bpm}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-slate-500">{t.profile.spo2}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {patient.lastReading?.spo2 ?? '--'}%
              </p>
              <p className="text-[11px] text-slate-400">{t.profile.oxygenSat}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-slate-500">{t.profile.lastNightSleep}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {patient.lastSleep
                  ? `${(patient.lastSleep.durationMinutes / 60).toFixed(1)}${t.common.hoursUnit}`
                  : '--'}
              </p>
              <p className="text-[11px] text-slate-400">
                {t.profile.scoreWord} {patient.lastSleep?.score ?? '--'}/100
              </p>
            </div>
          </div>

          {/* Health Connect Movement & Activity Card */}
          <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
                <Footprints className="h-4 w-4 text-emerald-600" />
                {t.profile.movementCardTitle}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${activityBadgeClass(
                    effectiveActivityLevel
                  )}`}
                >
                  {t.profile.activityLevelLabel}:{' '}
                  {translateActivityLevel(effectiveActivityLevel, locale)}
                </span>
                {patient.lastReading?.totalCaloriesKcal !== undefined && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {t.profile.totalCaloriesLabel}:{' '}
                    {patient.lastReading.totalCaloriesKcal.toLocaleString()} {t.common.kcal}
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>{t.profile.dailySteps}</span>
                  <Footprints className="h-3.5 w-3.5 text-sky-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {patient.lastReading?.steps?.toLocaleString() ?? '--'}
                </p>
                <p className="text-[11px] text-slate-400">{t.common.stepsUnit}</p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>{t.profile.activeCaloriesBurned}</span>
                  <Flame className="h-3.5 w-3.5 text-orange-500" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {patient.lastReading?.activeCaloriesKcal?.toLocaleString() ?? '--'}
                </p>
                <p className="text-[11px] text-slate-400">{t.common.kcal}</p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>{t.profile.walkingDistance}</span>
                  <Route className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {patient.lastReading?.distanceKm !== undefined
                    ? patient.lastReading.distanceKm.toFixed(2)
                    : '--'}
                </p>
                <p className="text-[11px] text-slate-400">{t.common.kmUnit}</p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>{t.profile.activeMinutesLabel}</span>
                  <Timer className="h-3.5 w-3.5 text-indigo-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {patient.lastReading?.activeMinutes ?? '--'}
                </p>
                <p className="text-[11px] text-slate-400">{t.common.minUnit}</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Activity className="h-4 w-4 text-green-600" />
                {t.profile.trajectoryTitle}
              </h3>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: t.profile.chartAll },
                    { id: 'bp', label: t.profile.chartBp },
                    { id: 'glucose_risk', label: t.profile.chartGlucoseRisk },
                    { id: 'sleep', label: t.profile.chartSleep },
                    { id: 'movement', label: t.profile.chartMovement },
                  ] as { id: ChartFocusMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setChartMode(m.id)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      chartMode === m.id
                        ? 'bg-green-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <VitalsChart data={patient.timeline} mode={chartMode} />
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* AI Clinical Assessment */}
            {patient.lastPrediction && (
              <section className="rounded-2xl border border-green-200 bg-green-50/70 p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-green-800">
                    <Sparkles className="h-4 w-4 text-green-600" />
                    {t.profile.geminiAssessmentTitle}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('ai_assistant')}
                      className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-green-700"
                    >
                      <Bot className="h-3 w-3" />
                      {t.profile.askAiPatientBtn}
                    </button>
                    <Link
                      href={localePath(`/reports/${patient.userId}`)}
                      className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-green-700 ring-1 ring-green-200 hover:bg-green-100"
                    >
                      {t.profile.fullReportStudioLink}
                    </Link>
                  </div>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
                  {localizedPredictionNarrative}
                </p>
                <ul className="mt-3 space-y-1.5">
                  {localizedPredictionActions.map((act, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-green-950">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
                      {act}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Physician Chart Notes */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <MessageSquare className="h-4 w-4 text-green-600" />
                {t.profile.physicianNotesTitle}
              </h3>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitNote();
                  }}
                  placeholder={t.profile.notePlaceholder}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingNote || !noteInput.trim()}
                  onClick={() => void submitNote()}
                  className="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                >
                  {t.profile.addNoteBtn}
                </button>
              </div>
              {noteError && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                  {noteError}
                </p>
              )}
              <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">
                {patient.notes.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.profile.noNotes}</p>
                ) : (
                  patient.notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                          {localizeText(n.author, locale)}
                          {n.source === 'ai_patient_chat' ? (
                            <span className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 ring-1 ring-violet-100">
                              {t.noteSources.ai_patient_chat}
                            </span>
                          ) : null}
                        </span>
                        <span>{formatDateTime(n.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-slate-700">{localizeText(n.text, locale)}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Sleep, Diet & Movement */}
      {tab === 'sleep_nutrition' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Moon className="h-4 w-4 text-indigo-600" />
                {t.profile.sleepCardTitle}
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div className="flex justify-between rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">{t.profile.sleepDuration}</span>
                  <span className="font-bold text-slate-900">
                    {patient.lastSleep
                      ? `${(patient.lastSleep.durationMinutes / 60).toFixed(1)} ${t.common.hrsUnit}`
                      : '--'}
                  </span>
                </div>
                <div className="flex justify-between rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">{t.profile.sleepEfficiency}</span>
                  <span className="font-bold text-slate-900">
                    {patient.lastSleep?.efficiencyPercent ?? '--'}%
                  </span>
                </div>
                <div className="flex justify-between rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">{t.profile.sleepWindowLabel}</span>
                  <span dir="ltr" className="font-semibold text-indigo-700">
                    {sleepWindowText}
                  </span>
                </div>
                <div className="flex justify-between rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">{t.profile.checkinStatusLabel}</span>
                  <span
                    className={`font-bold ${
                      patient.checkInStatus?.status === 'missed'
                        ? 'text-red-600'
                        : 'text-green-700'
                    }`}
                  >
                    {checkInStatusLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">{t.checkIn.enabledLabel}</span>
                  <CheckInStatusBadge checkInStatus={patient.checkInStatus} compact />
                </div>
                {checkInDetails.enabled &&
                  (checkInDetails.intervalHours !== undefined ||
                    checkInDetails.gracePeriodMinutes !== undefined) && (
                    <div className="flex justify-between rounded-xl bg-slate-50 p-3">
                      <span className="text-slate-500">{t.checkIn.intervalLabel}</span>
                      <span className="font-semibold text-slate-800">
                        {checkInDetails.intervalHours !== undefined
                          ? `${t.checkIn.everyPrefix} ${checkInDetails.intervalHours}${t.common.hoursUnit}`
                          : ''}
                        {checkInDetails.intervalHours !== undefined &&
                        checkInDetails.gracePeriodMinutes !== undefined
                          ? ' • '
                          : ''}
                        {checkInDetails.gracePeriodMinutes !== undefined
                          ? `${checkInDetails.gracePeriodMinutes}${t.checkIn.minShort} ${t.checkIn.graceSuffix}`
                          : ''}
                      </span>
                    </div>
                  )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Utensils className="h-4 w-4 text-emerald-600" />
                  {t.profile.nutritionCardTitle}
                </span>
                {patient.externalNutritionApp && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {patient.externalNutritionApp}
                  </span>
                )}
              </div>
              <div className="mt-4 space-y-3">
                {!patient.foodLogs || patient.foodLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.profile.noFoodLogs}</p>
                ) : (
                  patient.foodLogs.map((log) => {
                    const localizedFoodNote =
                      locale === 'ar'
                        ? log.aiImpactNoteAr || localizeText(log.aiImpactNote, locale)
                        : log.aiImpactNote;
                    return (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 font-bold text-slate-800">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{translateMealType(log.mealType, locale)}</span>
                            {log.customMealLabel?.trim() && (
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                                {localizeText(log.customMealLabel, locale)}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0">
                            {log.totalCalories} {t.common.kcal}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">
                          {log.items
                            .map((item) => localizeText(item.name, locale))
                            .filter(Boolean)
                            .join(listSeparator) || t.profile.loggedMealFallback}
                        </p>
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          {t.profile.carbs} {log.totalCarbs}
                          {t.common.gramUnit} • {t.profile.sodium} {log.totalSodium}
                          {t.common.mgUnit} • {t.profile.sugar} {log.totalSugar}
                          {t.common.gramUnit}
                        </p>
                        {localizedFoodNote && (
                          <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                            {t.profile.aiNotePrefix} {localizedFoodNote}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <HeartPulse className="h-4 w-4 text-amber-600" />
                {t.profile.ramadanCardTitle}
              </div>
              <div className="mt-4">
                <span
                  className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                    !patient.ramadanMode
                      ? 'bg-slate-100 text-slate-600'
                      : patient.fastingRecommended === false
                      ? 'bg-red-100 text-red-700'
                      : 'bg-green-100 text-green-800'
                  }`}
                >
                  {!patient.ramadanMode
                    ? t.profile.ramadanInactive
                    : patient.fastingRecommended === false
                    ? t.profile.ramadanNotRecommended
                    : t.profile.ramadanPermitted}
                </span>
                <p className="mt-3 text-xs leading-relaxed text-slate-700">
                  {localizedRamadanReasoning || t.profile.ramadanNoAssessment}
                </p>
                {localizedRamadanPrecautions.length > 0 && (
                  <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    {localizedRamadanPrecautions.map((p, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-amber-600">•</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Dedicated Movement & Exercise Sessions Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Dumbbell className="h-4 w-4 text-emerald-600" />
                {t.profile.exerciseSessionsTitle}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className={`rounded-full px-2.5 py-1 ${activityBadgeClass(effectiveActivityLevel)}`}>
                  {t.profile.activityLevelLabel}:{' '}
                  {translateActivityLevel(effectiveActivityLevel, locale)}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                  {t.profile.dailySteps}:{' '}
                  {patient.lastReading?.steps?.toLocaleString() ?? '--'}
                </span>
                <span className="rounded-full bg-orange-50 px-2.5 py-1 text-orange-800">
                  {t.profile.activeCaloriesBurned}:{' '}
                  {patient.lastReading?.activeCaloriesKcal !== undefined
                    ? `${patient.lastReading.activeCaloriesKcal.toLocaleString()} ${t.common.kcal}`
                    : '--'}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  {t.profile.walkingDistance}:{' '}
                  {patient.lastReading?.distanceKm !== undefined
                    ? `${patient.lastReading.distanceKm.toFixed(2)} ${t.common.kmUnit}`
                    : '--'}
                </span>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-800">
                  {t.profile.activeMinutesLabel}:{' '}
                  {patient.lastReading?.activeMinutes !== undefined
                    ? `${patient.lastReading.activeMinutes} ${t.common.minUnit}`
                    : '--'}
                </span>
              </div>
            </div>

            {exerciseSessions.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                {t.profile.noExerciseSessions}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {exerciseSessions.map((session, idx) => (
                  <div
                    key={session.id || `${session.type}-${session.startTime}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          {translateExerciseType(session.type, locale)}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {session.customLabel?.trim()
                            ? localizeText(session.customLabel, locale)
                            : localizeText(session.title, locale)}
                        </span>
                        {session.intensity && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${activityBadgeClass(
                              session.intensity
                            )}`}
                          >
                            {t.profile.workoutIntensityLabel}:{' '}
                            {translateActivityLevel(session.intensity, locale)}
                          </span>
                        )}
                      </div>
                      {session.source === 'health_connect' && (
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                          Health Connect
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-[11px] text-slate-500">
                      {formatDateTime(session.startTime)}
                    </p>

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                        <p className="text-[10px] text-slate-400">{t.profile.sessionDuration}</p>
                        <p className="font-bold text-slate-900 tabular-nums">
                          {session.durationMinutes} {t.common.minUnit}
                        </p>
                      </div>
                      {session.caloriesBurned !== undefined && (
                        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                          <p className="text-[10px] text-slate-400">{t.profile.sessionCalories}</p>
                          <p className="font-bold text-orange-700 tabular-nums">
                            {session.caloriesBurned} {t.common.kcal}
                          </p>
                        </div>
                      )}
                      {session.distanceKm !== undefined && (
                        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                          <p className="text-[10px] text-slate-400">{t.profile.sessionDistance}</p>
                          <p className="font-bold text-emerald-700 tabular-nums">
                            {session.distanceKm} {t.common.kmUnit}
                          </p>
                        </div>
                      )}
                      {session.avgBpm !== undefined && (
                        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                          <p className="text-[10px] text-slate-400">{t.profile.sessionAvgBpm}</p>
                          <p className="font-bold text-red-700 tabular-nums">
                            {session.avgBpm} {t.common.bpm}
                          </p>
                        </div>
                      )}
                      {session.steps !== undefined && (
                        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                          <p className="text-[10px] text-slate-400">{t.profile.sessionSteps}</p>
                          <p className="font-bold text-sky-700 tabular-nums">
                            {session.steps.toLocaleString()} {t.common.stepsUnit}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Patient-Specific AI Clinical Assistant */}
      {tab === 'ai_assistant' && (
        <HospitalAiChatPanel
          mode="patient"
          patientId={patient.userId}
          patientName={patient.name}
          patientNameAr={patient.nameAr}
        />
      )}

      {/* TAB 4: Demographics, Meds & Family Contacts */}
      {tab === 'identity_contacts' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <User className="h-4 w-4 text-green-600" />
                {t.profile.demographicsTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-100"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t.profile.editPatientInfoBtn}
              </button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.mrnLabel}</dt>
                <dd dir="ltr" className="mt-0.5 font-mono font-semibold text-slate-800">
                  {patient.mrn || patient.userId}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">
                  {resolvedIdType === 'iqama'
                    ? t.profile.iqamaLabel
                    : t.profile.nationalIdLabel}
                </dt>
                <dd dir="ltr" className="mt-0.5 font-mono font-semibold text-slate-800">
                  {patient.nationalId || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.phoneLabel}</dt>
                <dd dir="ltr" className="mt-0.5 font-semibold text-slate-800">
                  {patient.phone || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.whatsappLabel}</dt>
                <dd dir="ltr" className="mt-0.5 font-semibold text-green-700">
                  {patient.whatsapp || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.emailLabel}</dt>
                <dd dir="ltr" className="mt-0.5 flex items-center gap-1 truncate font-medium text-slate-800">
                  <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                  {patient.email || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.dobLabel}</dt>
                <dd dir="ltr" className="mt-0.5 font-semibold text-slate-800">
                  {patient.dateOfBirth || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.bmiLabel}</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {patient.weight ?? '--'} / {patient.height ?? '--'} ({bmi})
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.cityLabel}</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {localizeText(patient.city, locale) || '--'}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.insuranceLabel}</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {localizeText(patient.insuranceProvider, locale) || t.common.standard}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-400">{t.profile.allergiesLabel}</dt>
                <dd className="mt-0.5 font-semibold text-red-700">
                  {(patient.allergies || [])
                    .map((a) => localizeText(a, locale))
                    .join(listSeparator) || t.common.noneKnown}
                </dd>
              </div>
              {patient.diabetesType && (
                <div className="col-span-2 rounded-xl bg-slate-50 p-3">
                  <dt className="text-slate-400">{t.profile.diabetesTypeLabel}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">
                    {translateDiabetesType(patient.diabetesType, locale)}
                  </dd>
                </div>
              )}
            </dl>

            <h4 className="mt-6 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Pill className="h-3.5 w-3.5 text-green-600" />
              {t.profile.prescribedMeds} ({patient.medications?.length ?? 0})
            </h4>
            <div className="mt-2.5 space-y-2">
              {!patient.medications || patient.medications.length === 0 ? (
                <p className="text-xs text-slate-400">{t.profile.noMeds}</p>
              ) : (
                patient.medications.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{m.name}</span>{' '}
                      <span className="text-slate-600">{m.dosage}</span>
                      <p className="text-[11px] text-slate-400">
                        {translateFrequency(m.frequency, locale)}
                      </p>
                    </div>
                    <span
                      dir="ltr"
                      className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200"
                    >
                      <Clock className="h-3 w-3 text-green-600" />
                      {m.timings.join(', ')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-green-600" />
              {t.profile.familyContactsTitle}
            </h3>

            <div className="mt-4 space-y-3">
              {!patient.emergencyContacts || patient.emergencyContacts.length === 0 ? (
                <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                  {t.profile.noFamilyContacts}
                </p>
              ) : (
                patient.emergencyContacts.map((ec) => (
                  <div
                    key={ec.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {ec.name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({localizeText(ec.relation, locale)})
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-green-700">
                        {ec.whatsapp || ec.phone ? (
                          <>
                            {t.profile.whatsappPhonePrefix}{' '}
                            <span dir="ltr">{ec.whatsapp || ec.phone}</span>
                          </>
                        ) : null}
                        {ec.email ? (
                          <>
                            {ec.whatsapp || ec.phone ? ' • ' : ''}
                            <span dir="ltr">{ec.email}</span>
                          </>
                        ) : null}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {t.profile.alertsOnPrefix}{' '}
                        {ec.notifyOn.map((lvl) => translateRiskLevel(lvl, locale)).join(listSeparator)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={pingingContactId === ec.id}
                      onClick={() => void handleTriggerFamilyPing(ec.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-green-200 bg-white px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {pingingContactId === ec.id
                        ? t.profile.sendingPing
                        : t.profile.sendCheckinPing}
                    </button>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={submitFamilyContact}
              className="mt-5 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <p className="text-xs font-bold text-slate-700">{t.profile.addNewFamilyTitle}</p>
              {contactError && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {contactError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder={t.profile.contactNamePh}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-green-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={cRelation}
                  onChange={(e) => setCRelation(e.target.value)}
                  placeholder={t.profile.contactRelationPh}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-green-500 focus:outline-none"
                />
                <input
                  type="tel"
                  dir="ltr"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder={t.profile.contactPhonePh}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-green-500 focus:outline-none"
                />
                <input
                  type="email"
                  dir="ltr"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder={t.profile.contactEmailPh}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-green-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingContact}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {t.profile.saveFamilyBtn}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 5: Alerts & Timeline */}
      {tab === 'alerts_history' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Bell className="h-4 w-4 text-red-500" />
              {t.profile.alertHistoryTitle}
            </h3>
            {ackError && (
              <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {ackError}
              </p>
            )}
            {patientAlerts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-green-50 p-4 text-xs font-medium text-green-800">
                <ShieldCheck className="h-4 w-4" />
                {t.profile.zeroAlerts} {displayName}.
              </div>
            ) : (
              <div className="space-y-3">
                {patientAlerts.map((a) => (
                  <HospitalAlertRow
                    key={a.id}
                    alert={a}
                    patient={patient}
                    onAcknowledge={handleAckAlert}
                    onPingFamily={onPingFamily}
                    storedPingResult={alertPingResults?.[a.id]}
                    onClearStoredPingResult={onClearAlertPingResult}
                    variant="full"
                    showPatientIdentity={false}
                    showCheckInBadge={false}
                    showOpenProfileLink={false}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-green-600" />
              {t.profile.dailyTelemetryTitle}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colDate}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colBp}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colGlucose}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colRestingHr}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colSleep}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colSteps}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colActiveKcal}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t.profile.colDistance}</th>
                    <th className="py-2 text-start font-semibold">{t.profile.colAiRisk}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {patient.timeline.map((row, idx) => (
                    <tr key={row.timestamp || `${row.day}-${idx}`}>
                      <td className="py-2.5 pe-4 font-medium text-slate-900">{row.day}</td>
                      <td dir="ltr" className="py-2.5 pe-4">
                        {row.bpSystolic}/{row.bpDiastolic}
                      </td>
                      <td className="py-2.5 pe-4">
                        {row.glucose} {t.common.mgDl}
                      </td>
                      <td className="py-2.5 pe-4">
                        {row.restingBpm} {t.common.bpm}
                      </td>
                      <td className="py-2.5 pe-4">
                        {row.sleepHours}
                        {t.common.hoursUnit}
                      </td>
                      <td className="py-2.5 pe-4">{row.steps.toLocaleString()}</td>
                      <td className="py-2.5 pe-4">
                        {row.activeCaloriesKcal !== undefined
                          ? `${row.activeCaloriesKcal} ${t.common.kcal}`
                          : '--'}
                      </td>
                      <td className="py-2.5 pe-4">
                        {row.distanceKm !== undefined
                          ? `${row.distanceKm} ${t.common.kmUnit}`
                          : '--'}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`rounded-md px-2 py-0.5 font-bold ${
                            row.riskPercent >= 70
                              ? 'bg-red-100 text-red-700'
                              : row.riskPercent >= 45
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-green-100 text-green-800'
                          }`}
                        >
                          {row.riskPercent}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <EditPatientModal
        open={editModalOpen}
        patient={patient}
        onClose={() => setEditModalOpen(false)}
        onSave={onUpdatePatient}
      />

      {removeOpen && onRemoveFromPanel ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">{t.panel.removeTitle}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {t.panel.removeBody}
                </p>
                <p className="mt-2 text-xs font-semibold text-slate-800">{displayName}</p>
              </div>
            </div>

            {removeError ? (
              <p className="mt-3 text-xs font-semibold text-red-600">{removeError}</p>
            ) : null}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={async () => {
                  setRemoving(true);
                  setRemoveError('');
                  try {
                    await onRemoveFromPanel(patient.userId);
                  } catch (err) {
                    setRemoveError(
                      err instanceof Error ? err.message : t.panel.removeError
                    );
                    setRemoving(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {removing ? t.panel.removing : t.panel.removeConfirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
