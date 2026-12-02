'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import type { HealthReading } from '@dht/types';
import { HospitalShell } from '@/components/HospitalShell';
import { PatientPickerCard } from '@/components/PatientPickerCard';
import { PersonProfileView } from '@/components/PersonProfileView';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';

export default function PatientProfilePage() {
  const params = useParams<{ patientId: string }>();
  const router = useRouter();
  const {
    getPatientById,
    alerts,
    staffSession,
    selectedPatientId,
    selectPatient,
    loading,
    initialDataLoaded,
    patientDataTick,
    addPhysicianNote,
    addEmergencyContact,
    acknowledgeAlert,
    pingFamily,
    alertPingResults,
    clearAlertPingResult,
    updatePatientProfile,
    fetchPatientDetail,
    removePatientFromPanel,
  } = useHospitalStore();
  const { t, localePath } = useI18n();

  const patient = getPatientById(params.patientId);
  const [detailReadings, setDetailReadings] = useState<HealthReading[]>([]);

  useEffect(() => {
    setDetailReadings([]);
  }, [params.patientId]);

  useEffect(() => {
    if (initialDataLoaded && !loading && !patient && selectedPatientId === params.patientId) {
      selectPatient(null);
    }
  }, [initialDataLoaded, loading, patient, selectedPatientId, params.patientId, selectPatient]);

  useEffect(() => {
    if (!patient?.userId) return;
    let active = true;
    void fetchPatientDetail(patient.userId)
      .then((res) => {
        if (active && res?.readings) {
          setDetailReadings(res.readings);
        }
      })
      .catch(() => {
        // Keep existing detailReadings & summary-level lastReading if background detail fetch fails
      });
    return () => {
      active = false;
    };
  }, [patient?.userId, patientDataTick, fetchPatientDetail]);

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
          icon="patient"
          title={t.profile.choosePatientTitle}
          subtitle={t.profile.choosePatientSub}
          actionLabel={t.common.openProfile}
          onPickPatient={(id) => {
            selectPatient(id);
            router.push(localePath(`/patients/${id}`));
          }}
        />
      </HospitalShell>
    );
  }

  return (
    <HospitalShell>
      <PersonProfileView
        patient={patient}
        readings={detailReadings}
        patientAlerts={alerts.filter((a) => a.userId === patient.userId)}
        staffName={staffSession?.name || 'Attending Physician'}
        onAddNote={addPhysicianNote}
        onAddEmergencyContact={addEmergencyContact}
        onAcknowledgeAlert={acknowledgeAlert}
        onPingFamily={pingFamily}
        alertPingResults={alertPingResults}
        onClearAlertPingResult={clearAlertPingResult}
        onUpdatePatient={updatePatientProfile}
        canRemoveFromPanel={
          staffSession?.role === 'hospital_admin' || staffSession?.role === 'super_admin'
        }
        onRemoveFromPanel={async (patientId) => {
          await removePatientFromPanel(patientId);
          router.push(localePath('/patients'));
        }}
      />
    </HospitalShell>
  );
}
