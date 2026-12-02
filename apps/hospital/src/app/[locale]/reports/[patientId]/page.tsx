'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { HospitalShell } from '@/components/HospitalShell';
import { ClinicalReportStudio } from '@/components/ClinicalReportStudio';
import { PatientPickerCard } from '@/components/PatientPickerCard';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizeText } from '@/i18n/clinicalText';

export default function PatientReportPage() {
  const params = useParams<{ patientId: string }>();
  const router = useRouter();
  const {
    patients,
    getPatientById,
    staffSession,
    selectedPatientId,
    selectPatient,
    loading,
    initialDataLoaded,
  } = useHospitalStore();
  const { locale, t, localePath } = useI18n();

  const patient = getPatientById(params.patientId);

  useEffect(() => {
    if (initialDataLoaded && !loading && !patient && selectedPatientId === params.patientId) {
      selectPatient(null);
    }
  }, [initialDataLoaded, loading, patient, selectedPatientId, params.patientId, selectPatient]);

  if (!initialDataLoaded || (loading && !patient)) {
    return (
      <HospitalShell>
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-12 text-xs font-medium text-slate-500">
          <RefreshCw className="me-2 h-4 w-4 animate-spin text-green-600" />
          {t.common.loadingPortal}
        </div>
      </HospitalShell>
    );
  }

  if (!patient) {
    return (
      <HospitalShell>
        <PatientPickerCard
          icon="report"
          title={t.reports.choosePatientContinueTitle}
          subtitle={t.reports.choosePatientContinueSub}
          actionLabel={t.reports.openReportStudioBtn}
          onPickPatient={(id) => {
            selectPatient(id);
            router.push(localePath(`/reports/${id}`));
          }}
        />
      </HospitalShell>
    );
  }

  return (
    <HospitalShell>
      <ClinicalReportStudio
        patients={patients}
        selectedPatient={patient}
        staffName={localizeText(staffSession?.name || 'Attending Physician', locale)}
        onSelectPatient={(id) => {
          selectPatient(id);
          router.push(localePath(`/reports/${id}`));
        }}
      />
    </HospitalShell>
  );
}
