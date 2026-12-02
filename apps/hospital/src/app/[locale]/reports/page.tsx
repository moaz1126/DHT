'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { HospitalShell } from '@/components/HospitalShell';
import { PatientPickerCard } from '@/components/PatientPickerCard';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';

export default function ReportsIndexPage() {
  const router = useRouter();
  const { patients, selectedPatientId, selectPatient, loading, initialDataLoaded } =
    useHospitalStore();
  const { t, localePath } = useI18n();

  const cachedSelectedPatient = selectedPatientId
    ? patients.find((p) => p.userId === selectedPatientId)
    : undefined;

  useEffect(() => {
    if (initialDataLoaded && !loading && cachedSelectedPatient) {
      router.replace(localePath(`/reports/${cachedSelectedPatient.userId}`));
    }
  }, [initialDataLoaded, loading, cachedSelectedPatient, router, localePath]);

  return (
    <HospitalShell>
      {!initialDataLoaded || loading || cachedSelectedPatient ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-12 text-xs font-medium text-slate-500">
          <RefreshCw className="me-2 h-4 w-4 animate-spin text-green-600" />
          {t.common.loadingPortal}
        </div>
      ) : (
        <PatientPickerCard
          icon="report"
          title={t.reports.selectPatientTitle}
          subtitle={t.reports.selectPatientSubtitle}
          actionLabel={t.reports.openReportStudioBtn}
          onPickPatient={(patientId) => {
            selectPatient(patientId);
            router.push(localePath(`/reports/${patientId}`));
          }}
        />
      )}
    </HospitalShell>
  );
}
