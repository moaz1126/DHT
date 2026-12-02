'use client';

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FileDown, Phone, Plus, Search, X } from 'lucide-react';
import type { Condition } from '@dht/types';
import { CheckInStatusBadge } from '@/components/AlertStatusComponents';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { translateCondition, translateIdType } from '@/i18n/messages';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';
import {
  buildLocalClinicalReport,
  matchesPatientSearch,
  type ExtendedPatient,
} from '@/lib/demoData';
import { downloadClinicalReportPdf } from '@/lib/pdfGenerator';

type FilterMode = 'all' | 'high_risk' | 'ramadan' | 'missed_checkin';
type SortMode = 'risk_desc' | 'score_asc' | 'name_asc';

function PatientsDirectoryContent() {
  const router = useRouter();
  const pathname = usePathname() || '/en/patients';
  const searchParams = useSearchParams();
  const { patients, setAddModalOpen, staffSession } = useHospitalStore();
  const { locale, t, localePath } = useI18n();

  const query = searchParams.get('q') || '';
  const filterMode = (searchParams.get('filter') as FilterMode) || 'all';
  const conditionFilter = (searchParams.get('condition') as 'all' | Condition) || 'all';
  const sortMode = (searchParams.get('sort') as SortMode) || 'risk_desc';

  function updateQueryParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (!value || value === 'all' || (key === 'sort' && value === 'risk_desc')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function clearAllFilters() {
    router.replace(pathname, { scroll: false });
  }

  const highRiskCount = patients.filter((p) => p.currentRiskScore >= 0.6).length;
  const ramadanCount = patients.filter((p) => p.ramadanMode).length;

  const filteredPatients = useMemo(() => {
    return patients
      .filter((p) => matchesPatientSearch(p, query))
      .filter((p) => {
        if (filterMode === 'high_risk') return p.currentRiskScore >= 0.6;
        if (filterMode === 'ramadan') return p.ramadanMode;
        if (filterMode === 'missed_checkin') return p.checkInStatus?.status === 'missed';
        return true;
      })
      .filter((p) => {
        if (conditionFilter === 'all') return true;
        return p.conditions.includes(conditionFilter);
      })
      .sort((a, b) => {
        if (sortMode === 'risk_desc') return b.currentRiskScore - a.currentRiskScore;
        if (sortMode === 'score_asc') return a.healthScore - b.healthScore;
        const aName = locale === 'ar' && a.nameAr ? a.nameAr : a.name;
        const bName = locale === 'ar' && b.nameAr ? b.nameAr : b.name;
        return aName.localeCompare(bName, locale);
      });
  }, [patients, query, filterMode, conditionFilter, sortMode, locale]);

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

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.directory.title}</h2>
            <p className="text-xs text-slate-500">{t.directory.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-green-700"
          >
            <Plus className="h-4 w-4" />
            {t.directory.registerBtn}
          </button>
        </div>

        {/* Dedicated Directory Search Bar synced with ?q= */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => updateQueryParam('q', e.target.value)}
            placeholder={t.header.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-9 ps-10 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-green-500 focus:bg-white focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => updateQueryParam('q', '')}
              className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                { id: 'all', label: `${t.directory.filterAll} (${patients.length})` },
                { id: 'high_risk', label: `${t.directory.filterHighRisk} (${highRiskCount})` },
                { id: 'ramadan', label: `${t.directory.filterRamadan} (${ramadanCount})` },
                { id: 'missed_checkin', label: t.directory.filterMissed },
              ] as { id: FilterMode; label: string }[]
            ).map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() => updateQueryParam('filter', f.id)}
                className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
                  filterMode === f.id
                    ? 'bg-green-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={conditionFilter}
              onChange={(e) => updateQueryParam('condition', e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 focus:border-green-500 focus:outline-none"
            >
              <option value="all">{t.directory.allConditions}</option>
              <option value="hypertension">{translateCondition('hypertension', locale)}</option>
              <option value="diabetes">{translateCondition('diabetes', locale)}</option>
              <option value="heart_disease">{translateCondition('heart_disease', locale)}</option>
            </select>

            <select
              value={sortMode}
              onChange={(e) => updateQueryParam('sort', e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 focus:border-green-500 focus:outline-none"
            >
              <option value="risk_desc">{t.directory.sortHighestRisk}</option>
              <option value="score_asc">{t.directory.sortLowestScore}</option>
              <option value="name_asc">{t.directory.sortNameAsc}</option>
            </select>
          </div>
        </div>
      </section>

      {filteredPatients.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Search className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-800">{t.directory.emptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{t.directory.emptySubtitle}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={clearAllFilters}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.directory.clearFilters}
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white hover:bg-green-700"
            >
              {t.header.addNewCustomerCta}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredPatients.map((patient) => {
            const riskPct = Math.round(patient.currentRiskScore * 100);
            const profileUrl = localePath(`/patients/${patient.userId}`);
            const reportUrl = localePath(`/reports/${patient.userId}`);
            return (
              <div
                key={patient.userId}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-green-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={profileUrl}
                          className="text-base font-bold text-slate-900 hover:text-green-700 hover:underline"
                        >
                          {displayNameOf(patient)}
                        </Link>
                        {locale === 'en' && patient.nameAr && (
                          <span className="text-xs text-slate-500">{patient.nameAr}</span>
                        )}
                        {locale === 'ar' && (
                          <span className="text-xs text-slate-500">{patient.name}</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          <Phone className="h-3 w-3 text-green-600" />
                          <span dir="ltr">{patient.phone || '--'}</span>
                        </span>
                        <span dir="ltr" className="font-mono">
                          {patient.mrn}
                        </span>
                        {patient.nationalId && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                            <span>{translateIdType(resolvePatientIdType(patient), locale)}:</span>
                            <span dir="ltr" className="font-mono font-semibold text-slate-900">
                              {patient.nationalId}
                            </span>
                          </span>
                        )}
                        <span>
                          {localizeText(patient.city, locale) || localizeText('Riyadh', locale)}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-xl px-2.5 py-1 text-xs font-bold tabular-nums ${
                        riskPct >= 75
                          ? 'bg-red-100 text-red-700'
                          : riskPct >= 50
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-green-100 text-green-800'
                      }`}
                    >
                      {riskPct}% {t.common.riskSuffix}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {patient.conditions.map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {translateCondition(c, locale)}
                      </span>
                    ))}
                    <CheckInStatusBadge checkInStatus={patient.checkInStatus} compact />
                    {patient.ramadanMode && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        🌙{' '}
                        {patient.fastingRecommended === false
                          ? t.directory.doNotFastBadge
                          : t.directory.ramadanBadge}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs tabular-nums">
                    <div>
                      <p className="text-[10px] text-slate-400">{t.directory.bpShort}</p>
                      <p dir="ltr" className="font-bold text-slate-800">
                        {patient.lastReading?.bpSystolic ?? '--'}/
                        {patient.lastReading?.bpDiastolic ?? '--'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">{t.directory.glucoseShort}</p>
                      <p className="font-bold text-slate-800">
                        {patient.lastReading?.glucoseMgDl ?? '--'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">{t.directory.sleepShort}</p>
                      <p className="font-bold text-slate-800">
                        {patient.lastSleep
                          ? `${(patient.lastSleep.durationMinutes / 60).toFixed(1)}${t.common.hoursUnit}`
                          : '--'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">
                    {patient.emergencyContacts?.length || 0} {t.common.familyContactCount}
                  </span>
                  <div className="flex gap-2">
                    <Link
                      href={profileUrl}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-green-300 hover:text-green-700"
                    >
                      {t.common.personProfile}
                    </Link>
                    <Link
                      href={reportUrl}
                      className="rounded-xl bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700"
                    >
                      {t.common.aiReport}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleQuickPdf(patient)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      {t.common.pdf}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function PatientsDirectoryPage() {
  const { t } = useI18n();
  return (
    <HospitalShell>
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            {t.common.loadingPortal}
          </div>
        }
      >
        <PatientsDirectoryContent />
      </Suspense>
    </HospitalShell>
  );
}
