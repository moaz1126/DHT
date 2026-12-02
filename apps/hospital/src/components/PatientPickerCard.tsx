'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, FileText, Plus, Search, UserCheck, X } from 'lucide-react';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { translateCondition, translateIdType } from '@/i18n/messages';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';
import { matchesPatientSearch } from '@/lib/demoData';

interface Props {
  title: string;
  subtitle: string;
  actionLabel: string;
  icon?: 'report' | 'patient';
  onPickPatient: (patientId: string) => void;
}

export function PatientPickerCard({
  title,
  subtitle,
  actionLabel,
  icon = 'patient',
  onPickPatient,
}: Props) {
  const { patients, setAddModalOpen } = useHospitalStore();
  const { locale, isRtl, t, localePath } = useI18n();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const sorted = [...patients].sort((a, b) => b.currentRiskScore - a.currentRiskScore);
    if (!query.trim()) return sorted;
    return sorted.filter((p) => matchesPatientSearch(p, query));
  }, [patients, query]);

  const ChevronDir = isRtl ? ChevronLeft : ChevronRight;
  const HeaderIcon = icon === 'report' ? FileText : UserCheck;

  if (patients.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <HeaderIcon className="mx-auto h-9 w-9 text-slate-300" />
        <p className="mt-3 text-sm font-bold text-slate-900">{t.overview.noPatientsTitle}</p>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">{t.overview.noPatientsSub}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link
            href={localePath('/patients')}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {t.profile.backToDirectory}
          </Link>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white hover:bg-green-700"
          >
            <Plus className="h-4 w-4" />
            {t.header.addCustomerBtn}
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-green-50 text-green-700 ring-1 ring-green-200">
            <HeaderIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>

        <Link
          href={localePath('/patients')}
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {t.profile.backToDirectory}
        </Link>
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.reports.searchPickerPlaceholder}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-9 ps-10 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-green-500 focus:bg-white focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
          <p className="text-xs font-semibold text-slate-700">{t.directory.emptyTitle}</p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {t.directory.clearFilters}
          </button>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((patient) => {
            const riskPct = Math.round(patient.currentRiskScore * 100);
            const primaryName = localizePatientName(patient, locale);
            const secondaryName = locale === 'ar' ? patient.name : patient.nameAr;

            return (
              <button
                key={patient.userId}
                type="button"
                onClick={() => onPickPatient(patient.userId)}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-start transition hover:border-green-400 hover:bg-green-50/40"
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {primaryName}
                      </span>
                      {secondaryName && (
                        <span className="truncate text-xs text-slate-500">({secondaryName})</span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      <span dir="ltr">{patient.phone || t.common.noPhoneOnFile}</span> •{' '}
                      <span dir="ltr" className="font-mono">
                        {patient.mrn || patient.userId}
                      </span>
                      {patient.nationalId
                        ? ` • ${translateIdType(resolvePatientIdType(patient), locale)}: ${patient.nationalId}`
                        : ''}
                      {patient.city ? ` • ${localizeText(patient.city, locale)}` : ''}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ${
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

                <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {patient.conditions.slice(0, 3).map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                      >
                        {translateCondition(c, locale)}
                      </span>
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                    {actionLabel}
                    <ChevronDir className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
