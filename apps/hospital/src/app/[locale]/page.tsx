'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bell,
  FileDown,
  Moon,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  CheckInStatusBadge,
  HospitalAlertRow,
} from '@/components/AlertStatusComponents';
import { HospitalShell } from '@/components/HospitalShell';
import { VitalsChart } from '@/components/VitalsChart';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import {
  translateCheckInStatus,
  translateModelPhase,
} from '@/i18n/messages';
import { buildLocalClinicalReport, type ExtendedPatient } from '@/lib/demoData';
import { downloadClinicalReportPdf } from '@/lib/pdfGenerator';

export default function OverviewPage() {
  const {
    patients,
    alerts,
    selectedPatientId,
    selectPatient,
    acknowledgeAlert,
    pingFamily,
    alertPingResults,
    clearAlertPingResult,
    staffSession,
    setAddModalOpen,
  } = useHospitalStore();
  const { locale, t, localePath } = useI18n();
  const [ackError, setAckError] = useState('');

  const selectedPatient = selectedPatientId
    ? patients.find((p) => p.userId === selectedPatientId)
    : undefined;
  const unacknowledgedCount = alerts.filter((a) => !a.acknowledgedAt).length;
  const highRiskCount = patients.filter((p) => p.currentRiskScore >= 0.6).length;
  const ramadanCount = patients.filter((p) => p.ramadanMode).length;
  const lstmActiveCount = patients.filter(
    (p) => p.lastPrediction?.phase === 'personalized_lstm'
  ).length;

  const sortedTriage = [...patients].sort((a, b) => b.currentRiskScore - a.currentRiskScore);

  function displayNameOf(p: ExtendedPatient): string {
    return localizePatientName(p, locale);
  }

  function handleQuickPdf(patient: ExtendedPatient) {
    const report = buildLocalClinicalReport(
      patient,
      staffSession?.name || 'Attending Physician',
      'full',
      locale
    );
    void downloadClinicalReportPdf(report, patient, locale);
  }

  async function handleAckAlert(alertId: string) {
    setAckError('');
    try {
      await acknowledgeAlert(alertId);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Unable to acknowledge alert');
    }
  }

  return (
    <HospitalShell>
      <div className="space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href={localePath('/patients')}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-green-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{t.overview.registeredCustomers}</span>
              <UserCheck className="h-4 w-4 text-green-600" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
              {patients.length}
            </p>
            <p className="mt-1 text-xs text-green-700">
              {highRiskCount} {t.overview.highRiskWatchSub}
            </p>
          </Link>

          <Link
            href={localePath('/alerts')}
            className="rounded-2xl border border-red-100 bg-white p-5 shadow-sm transition hover:border-red-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{t.overview.unacknowledgedAlerts}</span>
              <Bell className="h-4 w-4 text-red-500" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-red-600">
              {unacknowledgedCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t.overview.alertsSub}</p>
          </Link>

          <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{t.overview.lstmActive}</span>
              <Sparkles className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-emerald-700">
              {lstmActiveCount}/{patients.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t.overview.lstmSub}</p>
          </div>

          <Link
            href={`${localePath('/patients')}?filter=ramadan`}
            className="rounded-2xl border border-amber-100 bg-white p-5 shadow-sm transition hover:border-amber-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{t.overview.ramadanMonitored}</span>
              <Moon className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
              {ramadanCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t.overview.ramadanSub}</p>
          </Link>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ShieldAlert className="h-4 w-4 text-red-500" />
                  {t.overview.priorityAlertsTitle}
                </h2>
                <Link
                  href={localePath('/alerts')}
                  className="text-xs font-semibold text-green-700 hover:underline"
                >
                  {t.common.viewAll}
                </Link>
              </div>

              {ackError && (
                <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
                  {ackError}
                </p>
              )}

              <div className="space-y-2.5">
                {alerts.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    {t.overview.noAlertsSub}
                  </p>
                ) : (
                  alerts.slice(0, 3).map((alert) => (
                    <HospitalAlertRow
                      key={alert.id}
                      alert={alert}
                      patient={patients.find((p) => p.userId === alert.userId)}
                      onAcknowledge={handleAckAlert}
                      onPingFamily={pingFamily}
                      storedPingResult={alertPingResults[alert.id]}
                      onClearStoredPingResult={clearAlertPingResult}
                      variant="compact"
                      showPatientIdentity
                      showCheckInBadge
                      showOpenProfileLink={false}
                    />
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Activity className="h-4 w-4 text-green-600" />
                  {t.overview.triageQueueTitle} ({sortedTriage.length})
                </h2>
                <Link
                  href={localePath('/patients')}
                  className="text-xs font-semibold text-green-700 hover:underline"
                >
                  {t.overview.directoryLink}
                </Link>
              </div>

              <div className="space-y-2">
                {sortedTriage.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    {t.overview.noPatientsTitle}
                  </p>
                ) : sortedTriage.slice(0, 5).map((patient) => {
                  const selected = patient.userId === selectedPatient?.userId;
                  const riskPct = Math.round(patient.currentRiskScore * 100);
                  return (
                    <button
                      type="button"
                      key={patient.userId}
                      onClick={() => selectPatient(patient.userId)}
                      className={`flex w-full items-center justify-between rounded-xl border p-3 text-start transition ${
                        selected
                          ? 'border-green-500 bg-green-50/70 ring-1 ring-green-500'
                          : 'border-slate-200 hover:border-green-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {displayNameOf(patient)}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          <span dir="ltr">{patient.phone}</span> •{' '}
                          <span dir="ltr">{patient.mrn}</span>
                        </p>
                        <div className="mt-1">
                          <CheckInStatusBadge checkInStatus={patient.checkInStatus} compact />
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${
                          riskPct >= 75
                            ? 'bg-red-100 text-red-700'
                            : riskPct >= 50
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-green-100 text-green-800'
                        }`}
                      >
                        {riskPct}% {t.common.riskSuffix}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column: Spotlight */}
          {patients.length === 0 ? (
            <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center lg:col-span-7">
              <UserCheck className="h-9 w-9 text-slate-300" />
              <h2 className="mt-3 text-base font-bold text-slate-900">
                {t.overview.noPatientsTitle}
              </h2>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {t.overview.noPatientsSub}
              </p>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="mt-4 rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white hover:bg-green-700"
              >
                {t.header.addNewCustomerCta}
              </button>
            </section>
          ) : !selectedPatient ? (
            <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center lg:col-span-7">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-50 text-green-600 ring-1 ring-green-200">
                <Activity className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900">
                {t.overview.selectPatientSpotlightTitle}
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                {t.overview.selectPatientSpotlightSub}
              </p>
              <Link
                href={localePath('/patients')}
                className="mt-5 rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-xs font-semibold text-green-800 transition hover:bg-green-100"
              >
                {t.overview.browseDirectoryBtn}
              </Link>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900">
                      {displayNameOf(selectedPatient)}
                    </h2>
                    {locale === 'en' && selectedPatient.nameAr && (
                      <span className="text-sm text-slate-500">({selectedPatient.nameAr})</span>
                    )}
                    {locale === 'ar' && (
                      <span className="text-sm text-slate-500">({selectedPatient.name})</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    <span dir="ltr">{selectedPatient.phone}</span> •{' '}
                    <span dir="ltr">{selectedPatient.mrn}</span> • {t.overview.healthScoreLabel}{' '}
                    <strong className="text-green-700">{selectedPatient.healthScore}/100</strong>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-full bg-green-50 px-2.5 py-0.5 font-semibold text-green-800 ring-1 ring-green-200">
                      {t.overview.twinPhaseLabel}:{' '}
                      {translateModelPhase(selectedPatient.lastPrediction?.phase, locale)}
                    </span>
                    <CheckInStatusBadge checkInStatus={selectedPatient.checkInStatus} />
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        selectedPatient.checkInStatus?.status === 'missed'
                          ? 'bg-red-100 text-red-700'
                          : selectedPatient.checkInStatus?.status === 'paused_sleeping'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {t.overview.checkInLabel}:{' '}
                      {translateCheckInStatus(selectedPatient.checkInStatus?.status, locale)}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700">
                      {t.overview.sleepWindowLabel}:{' '}
                      <span dir="ltr">
                        {selectedPatient.checkInStatus?.sleepWindow || '23:00-07:00'}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={localePath(`/patients/${selectedPatient.userId}`)}
                    className="rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-100"
                  >
                    {t.common.fullPersonProfile}
                  </Link>
                  <Link
                    href={localePath(`/reports/${selectedPatient.userId}`)}
                    className="inline-flex items-center gap-1 rounded-xl bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t.common.aiReport}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleQuickPdf(selectedPatient)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    {t.common.pdf}
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.bloodPressure}</p>
                  <p dir="ltr" className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.bpSystolic ?? '--'}/
                    {selectedPatient.lastReading?.bpDiastolic ?? '--'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.restingHr}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.restingBpm ?? '--'} {t.common.bpm}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.glucose}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.glucoseMgDl ?? '--'} {t.common.mgDl}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.sleep}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastSleep
                      ? `${(selectedPatient.lastSleep.durationMinutes / 60).toFixed(1)}${t.common.hoursUnit}`
                      : '--'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.steps}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.steps?.toLocaleString() ?? '--'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.activeCalories}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.activeCaloriesKcal !== undefined
                      ? `${selectedPatient.lastReading.activeCaloriesKcal.toLocaleString()} ${t.common.kcal}`
                      : '--'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.walkingDistance}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.distanceKm !== undefined
                      ? `${selectedPatient.lastReading.distanceKm.toFixed(2)} ${t.common.kmUnit}`
                      : '--'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">{t.overview.activeMinutes}</p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {selectedPatient.lastReading?.activeMinutes !== undefined
                      ? `${selectedPatient.lastReading.activeMinutes} ${t.common.minUnit}`
                      : '--'}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <VitalsChart data={selectedPatient.timeline} />
              </div>

              {selectedPatient.lastPrediction && (
                <div className="mt-5 rounded-2xl border border-green-200 bg-green-50/70 p-4">
                  <p className="text-xs font-bold text-green-800">
                    {t.overview.aiNarrativeTitle} (
                    {translateModelPhase(selectedPatient.lastPrediction.phase, locale)})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-800">
                    {locale === 'ar'
                      ? selectedPatient.lastPrediction.geminiNarrativeAr ||
                        localizeText(selectedPatient.lastPrediction.geminiNarrative, locale)
                      : selectedPatient.lastPrediction.geminiNarrative}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </HospitalShell>
  );
}
