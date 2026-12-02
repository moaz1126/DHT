'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FileText,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { ClinicalReport } from '@dht/types';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { buildLocalClinicalReport, type ExtendedPatient } from '@/lib/demoData';
import { downloadClinicalReportPdf } from '@/lib/pdfGenerator';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import {
  translateCondition,
  translateGender,
  translateIdType,
  translateRiskLevel,
} from '@/i18n/messages';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';

interface Props {
  patients: ExtendedPatient[];
  selectedPatient: ExtendedPatient;
  staffName: string;
  onSelectPatient: (id: string) => void;
}

export function ClinicalReportStudio({
  patients,
  selectedPatient,
  staffName,
  onSelectPatient,
}: Props) {
  const { locale, t, formatDateTime } = useI18n();
  const { token, staffSession, signOut } = useHospitalStore();

  const [scope, setScope] = useState<ClinicalReport['scope']>('full');
  const [report, setReport] = useState<ClinicalReport>(() =>
    buildLocalClinicalReport(selectedPatient, staffName, 'full', locale)
  );
  const [generating, setGenerating] = useState(false);
  const [liveAiUsed, setLiveAiUsed] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportNotice, setReportNotice] = useState('');
  const [downloadFeedback, setDownloadFeedback] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const selectedPatientRef = useRef(selectedPatient);
  selectedPatientRef.current = selectedPatient;
  const hasGeneratedRemoteRef = useRef(false);

  const generateWithAi = useCallback(
    async (chosenScope: ClinicalReport['scope'] = scopeRef.current) => {
      const targetPatient = selectedPatientRef.current;
      hasGeneratedRemoteRef.current = true;
      setScope(chosenScope);
      setGenerating(true);
      setDownloadFeedback('');
      setReportError('');
      setReportNotice('');

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch('/api/ai-report', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            hospitalId: staffSession?.hospitalId,
            patientId: targetPatient.userId,
            patient: targetPatient,
            staffName,
            scope: chosenScope,
            locale,
          }),
        });

        if (res.status === 401) {
          signOut();
          return;
        }

        const data = (await res.json().catch(() => null)) as {
          report?: ClinicalReport;
          liveAi?: boolean;
          fallbackUsed?: boolean;
          warning?: string;
          error?: string;
        } | null;

        if (res.ok && data?.report) {
          setReport(data.report);
          const isLive = Boolean(data.liveAi);
          setLiveAiUsed(isLive);
          if (!isLive) {
            const hasArabicWarning = Boolean(data.warning && /[\u0600-\u06FF]/.test(data.warning));
            setReportNotice(
              locale === 'ar' && !hasArabicWarning
                ? t.reports.reportFallbackNotice
                : data.warning || t.reports.reportFallbackNotice
            );
          }
        } else {
          setLiveAiUsed(false);
          setReportError(data?.error || t.reports.reportErrorNotice);
          setReport(buildLocalClinicalReport(targetPatient, staffName, chosenScope, locale));
        }
      } catch {
        setLiveAiUsed(false);
        setReportError(t.reports.reportErrorNotice);
        setReport(buildLocalClinicalReport(targetPatient, staffName, chosenScope, locale));
      } finally {
        setGenerating(false);
      }
    },
    [locale, selectedPatient.userId, staffName, staffSession?.hospitalId, signOut, t.reports.reportErrorNotice, t.reports.reportFallbackNotice, token]
  );

  useEffect(() => {
    setReport(
      buildLocalClinicalReport(selectedPatientRef.current, staffName, scopeRef.current, locale)
    );
    setLiveAiUsed(false);
    setReportError('');
    setReportNotice('');
    setDownloadFeedback('');
    if (hasGeneratedRemoteRef.current) {
      void generateWithAi(scopeRef.current);
    }
  }, [selectedPatient.userId, staffName, locale, generateWithAi]);

  async function handleDownloadPdf() {
    setExportingPdf(true);
    try {
      await downloadClinicalReportPdf(report, selectedPatient, locale);
      const patientLabel =
        locale === 'ar' && selectedPatient.nameAr
          ? selectedPatient.nameAr
          : selectedPatient.name;
      setDownloadFeedback(`${t.reports.downloadSuccessPrefix} ${patientLabel}.`);
    } finally {
      setExportingPdf(false);
    }
  }

  function handlePrintReport() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  const displayPatientName = localizePatientName(selectedPatient, locale);
  const listSeparator = locale === 'ar' ? '، ' : ', ';

  return (
    <div className="space-y-6">
      {/* Studio Control Bar (Hidden in Print Mode) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm print:hidden">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <FileText className="h-5 w-5 text-green-600" />
              {t.reports.studioTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{t.reports.studioSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedPatient.userId}
              onChange={(e) => onSelectPatient(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-green-500 focus:outline-none"
            >
              {patients.map((p) => {
                const pName = locale === 'ar' && p.nameAr ? p.nameAr : p.name;
                return (
                  <option key={p.userId} value={p.userId}>
                    {pName} ({p.mrn || p.userId}) — {t.common.riskSuffix}{' '}
                    {Math.round(p.currentRiskScore * 100)}%
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => void generateWithAi(scope)}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-60"
            >
              {generating ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {generating ? t.reports.synthesizingBtn : t.reports.regenerateBtn}
            </button>

            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {t.reports.downloadPdfBtn}
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              {t.reports.printBtn}
            </button>
          </div>
        </div>

        {/* Scope Pills */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'full', label: t.reports.scopeFull },
                { id: 'executive', label: t.reports.scopeExecutive },
                { id: 'ramadan_nutrition', label: t.reports.scopeRamadan },
              ] as { id: ClinicalReport['scope']; label: string }[]
            ).map((s) => (
              <button
                type="button"
                key={s.id}
                onClick={() => void generateWithAi(s.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  scope === s.id
                    ? 'bg-green-100 text-green-800 ring-1 ring-green-300'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span>
              {t.reports.engineLabel} <strong className="text-slate-700">{report.sourceModel}</strong>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                liveAiUsed
                  ? 'bg-green-100 text-green-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {liveAiUsed ? t.reports.liveAiBadge : t.reports.heuristicBadge}
            </span>
          </span>
        </div>

        {reportError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            {reportError}
          </div>
        )}

        {reportNotice && !reportError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            {reportNotice}
          </div>
        )}

        {downloadFeedback && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2 text-xs font-semibold text-green-800">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            {downloadFeedback}
          </div>
        )}
      </section>

      {/* Printable A4 Report Preview Sheet */}
      <article className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-8 shadow-md print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        {/* Letterhead */}
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-green-700 p-6 text-white">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-green-100">
              {localizeText(report.hospitalName, locale)}
            </p>
            <h1 className="mt-1 text-xl font-bold">{report.summaryTitle}</h1>
            <p className="mt-1 text-xs text-green-100">
              {t.reports.reportIdLabel} <span dir="ltr">{report.id}</span> •{' '}
              {t.reports.generatedLabel} {formatDateTime(report.generatedAt)}
            </p>
          </div>
          <div className="rounded-xl bg-white/15 px-4 py-2 text-end">
            <p className="text-[11px] uppercase text-green-100">{t.reports.attendingClinician}</p>
            <p className="text-sm font-bold">{localizeText(report.generatedBy, locale)}</p>
          </div>
        </div>

        {/* Risk & Score Banner */}
        <div
          className={`mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
            report.riskLevel === 'critical' || report.riskLevel === 'high'
              ? 'border-red-200 bg-red-50'
              : 'border-green-200 bg-green-50'
          }`}
        >
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">
              {t.reports.riskTierLabel}
            </p>
            <p
              className={`text-lg font-bold ${
                report.riskLevel === 'critical' || report.riskLevel === 'high'
                  ? 'text-red-700'
                  : 'text-green-800'
              }`}
            >
              {translateRiskLevel(report.riskLevel, locale)} (
              {Math.round(report.overallRiskScore * 100)}%)
            </p>
          </div>
          <div className="text-end">
            <p className="text-xs font-semibold uppercase text-slate-500">
              {t.reports.twinHealthScoreLabel}
            </p>
            <p className="text-lg font-bold text-slate-900">{report.healthScore}/100</p>
          </div>
        </div>

        {/* Demographics Grid */}
        <section className="mt-6">
          <h3 className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-green-800">
            {t.reports.sec1Title}
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <span className="text-slate-400">{t.reports.nameLabel}</span>{' '}
              <strong className="text-slate-900">{displayPatientName}</strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.mrnLabel}</span>{' '}
              <strong dir="ltr" className="font-mono text-slate-900">
                {selectedPatient.mrn || selectedPatient.userId}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">
                {translateIdType(resolvePatientIdType(selectedPatient), locale)}:
              </span>{' '}
              <strong dir="ltr" className="font-mono text-slate-900">
                {selectedPatient.nationalId || '--'}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.phoneLabel}</span>{' '}
              <strong dir="ltr" className="text-slate-900">
                {selectedPatient.phone || '--'}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.ageGenderLabel}</span>{' '}
              <strong className="text-slate-900">
                {selectedPatient.age} / {translateGender(selectedPatient.gender, locale)}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.conditionsLabel}</span>{' '}
              <strong className="text-slate-900">
                {selectedPatient.conditions
                  .map((c) => translateCondition(c, locale))
                  .join(listSeparator) || t.common.none}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.bloodTypeLabel}</span>{' '}
              <strong dir="ltr" className="text-slate-900">
                {selectedPatient.bloodType || '--'}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.allergiesLabel}</span>{' '}
              <strong className="text-red-700">
                {(selectedPatient.allergies || [])
                  .map((a) => localizeText(a, locale))
                  .join(listSeparator) || t.common.none}
              </strong>
            </div>
            <div>
              <span className="text-slate-400">{t.reports.cityLabel}</span>{' '}
              <strong className="text-slate-900">
                {localizeText(selectedPatient.city, locale) || '--'}
              </strong>
            </div>
          </div>
        </section>

        {/* Vitals Summary */}
        <section className="mt-6">
          <h3 className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-green-800">
            {t.reports.sec2Title}
          </h3>
          <div className="mt-3 grid grid-cols-3 gap-3 text-xs sm:grid-cols-6">
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.bpLabel}</p>
              <p dir="auto" className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.bp || '--'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.glucoseLabel}</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.glucoseMgDl
                  ? `${report.vitalsSnapshot.glucoseMgDl} ${t.common.mgDl}`
                  : '--'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.restingHrLabel}</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.restingBpm
                  ? `${report.vitalsSnapshot.restingBpm} ${t.common.bpm}`
                  : '--'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.spo2Label}</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.spo2 ? `${report.vitalsSnapshot.spo2}%` : '--'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.sleepLabel}</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.sleepHours || '--'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <p className="text-slate-400">{t.reports.stepsLabel}</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {report.vitalsSnapshot.steps?.toLocaleString() ?? '--'}
              </p>
            </div>
          </div>
        </section>

        {/* Editable AI Narrative */}
        <section className="mt-6">
          <h3 className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-green-800">
            {t.reports.sec3Title}
          </h3>
          <textarea
            value={report.executiveSummary}
            onChange={(e) => setReport({ ...report, executiveSummary: e.target.value })}
            rows={3}
            className="mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800 focus:border-green-500 focus:bg-white focus:outline-none print:border-0 print:bg-transparent print:p-0"
          />
        </section>

        {/* Trends & Sleep/Diet/Ramadan */}
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <section>
            <h3 className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-green-800">
              {t.reports.sec4Title}
            </h3>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-4 text-xs text-slate-700">
              {report.keyTrends.map((trend, i) => (
                <li key={i}>{trend}</li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="border-b border-slate-200 pb-1.5 text-xs font-bold uppercase tracking-wide text-green-800">
              {t.reports.sec5Title}
            </h3>
            <ul className="mt-2.5 list-disc space-y-1.5 ps-4 text-xs text-slate-700">
              {report.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </section>
        </div>

        <section className="mt-6 space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
          <p>
            <strong className="text-slate-900">{t.reports.sleepTelemetryPrefix}</strong>{' '}
            {report.sleepAnalysis}
          </p>
          <p>
            <strong className="text-slate-900">{t.reports.nutritionImpactPrefix}</strong>{' '}
            {report.nutritionAnalysis}
          </p>
          <p>
            <strong className="text-slate-900">{t.reports.ramadanSafetyPrefix}</strong>{' '}
            {report.ramadanAssessment}
          </p>
        </section>

        {/* Signature Footer */}
        <footer className="mt-8 flex flex-wrap items-center justify-between border-t border-slate-200 pt-4 text-[11px] text-slate-500">
          <span>
            {t.reports.preparedForPrefix} {displayPatientName} • {t.reports.ehRecordSuffix}
          </span>
          <span>
            {t.reports.signedPrefix} {localizeText(report.generatedBy, locale)}
          </span>
        </footer>
      </article>
    </div>
  );
}
