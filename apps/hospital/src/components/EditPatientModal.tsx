'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Moon,
  Pencil,
  Phone,
  Pill,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityLevel,
  Condition,
  DiabetesType,
  Medication,
  NationalIdType,
} from '@dht/types';
import type { UpdatePatientProfilePayload } from '@/context/HospitalStoreContext';
import type { ExtendedPatient } from '@/lib/demoData';
import { inferIdTypeFromNumber, resolvePatientIdType } from '@/lib/clinicalHelpers';
import { useI18n } from '@/i18n/I18nContext';
import {
  translateActivityLevel,
  translateCondition,
  translateDiabetesType,
  translateFrequency,
} from '@/i18n/messages';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const CONDITIONS: Condition[] = ['hypertension', 'diabetes', 'heart_disease'];
const DIABETES_TYPES: DiabetesType[] = ['type_1', 'type_2', 'gestational', 'prediabetes'];
const ACTIVITY_LEVELS: ActivityLevel[] = ['low', 'moderate', 'high'];
const MED_FREQUENCIES: Medication['frequency'][] = [
  'once_daily',
  'twice_daily',
  'three_times_daily',
  'as_needed',
];

interface EditableMedication {
  key: string;
  id?: string;
  name: string;
  dosage: string;
  frequency: Medication['frequency'];
  timingsText: string;
}

interface Props {
  open: boolean;
  patient: ExtendedPatient;
  onClose: () => void;
  onSave: (patientId: string, patch: UpdatePatientProfilePayload) => Promise<ExtendedPatient>;
}

function toEditableMedications(meds: Medication[] | undefined): EditableMedication[] {
  return (meds ?? []).map((m, idx) => ({
    key: m.id || `med-${idx}`,
    id: m.id,
    name: m.name,
    dosage: m.dosage,
    frequency: m.frequency,
    timingsText: (m.timings ?? []).join(', '),
  }));
}

export function EditPatientModal({ open, patient, onClose, onSave }: Props) {
  const { locale, isRtl, t } = useI18n();

  const [name, setName] = useState(patient.name);
  const [nameAr, setNameAr] = useState(patient.nameAr ?? '');
  const [phone, setPhone] = useState(patient.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(patient.whatsapp ?? '');
  const [idType, setIdType] = useState<NationalIdType>(() => resolvePatientIdType(patient));
  const [idTypeManual, setIdTypeManual] = useState(() => Boolean(patient.idType));
  const [nationalId, setNationalId] = useState(patient.nationalId ?? '');
  const [age, setAge] = useState(String(patient.age ?? ''));
  const [weight, setWeight] = useState(patient.weight != null ? String(patient.weight) : '');
  const [height, setHeight] = useState(patient.height != null ? String(patient.height) : '');
  const [gender, setGender] = useState<'male' | 'female' | ''>(patient.gender ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(
    patient.dateOfBirth ? patient.dateOfBirth.slice(0, 10) : ''
  );
  const [bloodType, setBloodType] = useState(patient.bloodType ?? '');
  const [city, setCity] = useState(patient.city ?? '');
  const [insuranceProvider, setInsuranceProvider] = useState(patient.insuranceProvider ?? '');
  const [conditions, setConditions] = useState<Condition[]>(patient.conditions ?? []);
  const [diabetesType, setDiabetesType] = useState<DiabetesType | ''>(patient.diabetesType ?? '');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | ''>(
    patient.activityLevel ?? ''
  );
  const [allergiesText, setAllergiesText] = useState((patient.allergies ?? []).join(', '));
  const [ramadanMode, setRamadanMode] = useState(Boolean(patient.ramadanMode));
  const [medications, setMedications] = useState<EditableMedication[]>(() =>
    toEditableMedications(patient.medications)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const prevOpenRef = useRef(false);
  const prevPatientIdRef = useRef(patient.userId);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    const switchedPatient = open && prevPatientIdRef.current !== patient.userId;
    prevOpenRef.current = open;
    prevPatientIdRef.current = patient.userId;
    if (!justOpened && !switchedPatient) return;

    setName(patient.name);
    setNameAr(patient.nameAr ?? '');
    setPhone(patient.phone ?? '');
    setWhatsapp(patient.whatsapp ?? '');
    setIdType(resolvePatientIdType(patient));
    setIdTypeManual(Boolean(patient.idType));
    setNationalId(patient.nationalId ?? '');
    setAge(patient.age != null ? String(patient.age) : '');
    setWeight(patient.weight != null ? String(patient.weight) : '');
    setHeight(patient.height != null ? String(patient.height) : '');
    setGender(patient.gender ?? '');
    setDateOfBirth(patient.dateOfBirth ? patient.dateOfBirth.slice(0, 10) : '');
    setBloodType(patient.bloodType ?? '');
    setCity(patient.city ?? '');
    setInsuranceProvider(patient.insuranceProvider ?? '');
    setConditions([...(patient.conditions ?? [])]);
    setDiabetesType(patient.diabetesType ?? '');
    setActivityLevel(patient.activityLevel ?? '');
    setAllergiesText((patient.allergies ?? []).join(', '));
    setRamadanMode(Boolean(patient.ramadanMode));
    setMedications(toEditableMedications(patient.medications));
    setError('');
  }, [open, patient]);

  if (!open) return null;

  function toggleCondition(cond: Condition) {
    setConditions((prev) =>
      prev.includes(cond) ? prev.filter((item) => item !== cond) : [...prev, cond]
    );
  }

  function handleNationalIdChange(rawValue: string) {
    setNationalId(rawValue);
    if (!rawValue.trim()) {
      setIdTypeManual(false);
      return;
    }
    if (!idTypeManual) {
      const inferred = inferIdTypeFromNumber(rawValue);
      if (inferred) setIdType(inferred);
    }
  }

  function handleIdTypeChange(nextType: NationalIdType) {
    setIdType(nextType);
    setIdTypeManual(true);
  }

  function addMedicationRow() {
    setMedications((prev) => [
      ...prev,
      {
        key: `new-med-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: '',
        dosage: '',
        frequency: 'once_daily',
        timingsText: ramadanMode ? '04:30' : '08:00',
      },
    ]);
  }

  function updateMedicationRow(key: string, patch: Partial<EditableMedication>) {
    setMedications((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  }

  function removeMedicationRow(key: string) {
    setMedications((prev) => prev.filter((m) => m.key !== key));
  }

  const parsedAllergyPreview = allergiesText
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter(Boolean);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    if (!cleanName) {
      setError(t.editPatient.errNameRequired);
      return;
    }

    const cleanPhone = phone.trim();
    if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 7) {
      setError(t.editPatient.errPhoneInvalid);
      return;
    }

    const cleanWhatsapp = whatsapp.trim();
    if (cleanWhatsapp && cleanWhatsapp.replace(/\D/g, '').length < 7) {
      setError(t.editPatient.errWhatsappInvalid);
      return;
    }

    const ageTrimmed = age.trim();
    const parsedAge = Number(ageTrimmed);
    if (!ageTrimmed || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setError(t.editPatient.errAgeInvalid);
      return;
    }

    const weightTrimmed = weight.trim();
    let parsedWeight: number | undefined;
    if (weightTrimmed !== '' || patient.weight != null) {
      const w = Number(weightTrimmed);
      if (!weightTrimmed || !Number.isFinite(w) || w <= 0 || w > 500) {
        setError(t.editPatient.errWeightInvalid);
        return;
      }
      parsedWeight = w;
    }

    const heightTrimmed = height.trim();
    let parsedHeight: number | undefined;
    if (heightTrimmed !== '' || patient.height != null) {
      const h = Number(heightTrimmed);
      if (!heightTrimmed || !Number.isFinite(h) || h < 30 || h > 280) {
        setError(t.editPatient.errHeightInvalid);
        return;
      }
      parsedHeight = h;
    }

    for (const med of medications) {
      if (!med.name.trim() || !med.dosage.trim()) {
        setError(t.editPatient.errMedIncomplete);
        return;
      }
    }

    const payload: UpdatePatientProfilePayload = {
      name: cleanName,
      nameAr: nameAr.trim() || null,
      phone: cleanPhone || null,
      whatsapp: cleanWhatsapp || null,
      nationalId: nationalId.trim() || null,
      idType: nationalId.trim() ? idType : null,
      age: parsedAge,
      ...(parsedWeight !== undefined ? { weight: parsedWeight } : {}),
      ...(parsedHeight !== undefined ? { height: parsedHeight } : {}),
      gender: gender || null,
      dateOfBirth: dateOfBirth.trim() || null,
      bloodType: bloodType.trim() || null,
      city: city.trim() || null,
      insuranceProvider: insuranceProvider.trim() || null,
      conditions,
      diabetesType: diabetesType || null,
      activityLevel: activityLevel || null,
      allergies: parsedAllergyPreview,
      ramadanMode,
      medications: medications.map((m) => ({
        ...(m.id ? { id: m.id } : {}),
        name: m.name.trim(),
        dosage: m.dosage.trim(),
        frequency: m.frequency,
        timings: m.timingsText
          .split(/[,،]/)
          .map((item) => item.trim())
          .filter(Boolean),
      })),
    };

    setSaving(true);
    try {
      await onSave(patient.userId, payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.editPatient.errSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  const bloodTypeOptions =
    bloodType && !BLOOD_TYPES.includes(bloodType as (typeof BLOOD_TYPES)[number])
      ? [bloodType, ...BLOOD_TYPES]
      : [...BLOOD_TYPES];

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-patient-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-700">
              <Pencil className="h-5 w-5" />
            </div>
            <div>
              <h2 id="edit-patient-modal-title" className="text-lg font-bold text-slate-900">
                {t.editPatient.title}
              </h2>
              <p className="text-xs text-slate-500">{t.editPatient.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="edit-patient-form" onSubmit={handleSubmit} className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Identity & Contact */}
          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-green-700">
              {t.editPatient.secIdentity}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.nameEnLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.nameArLabel}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  maxLength={120}
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.phoneLabel}
                </label>
                <div className="relative mt-1">
                  <Phone className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    dir="ltr"
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.editPatient.phonePh}
                    className="w-full rounded-xl border border-slate-200 py-2 pe-3 ps-9 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.whatsappLabel}
                </label>
                <div className="relative mt-1">
                  <Phone className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500" />
                  <input
                    type="tel"
                    dir="ltr"
                    maxLength={32}
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder={t.editPatient.whatsappPh}
                    className="w-full rounded-xl border border-slate-200 py-2 pe-3 ps-9 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.idTypeLabel}
                </label>
                <select
                  value={idType}
                  onChange={(e) => handleIdTypeChange(e.target.value as NationalIdType)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                >
                  <option value="national_id">{t.editPatient.idTypeNationalId}</option>
                  <option value="iqama">{t.editPatient.idTypeIqama}</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.nationalIdLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={32}
                  value={nationalId}
                  onChange={(e) => handleNationalIdChange(e.target.value)}
                  placeholder={
                    idType === 'iqama' ? t.editPatient.iqamaPh : t.editPatient.nationalIdPh
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.cityLabel}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.insuranceLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={insuranceProvider}
                  onChange={(e) => setInsuranceProvider(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Biometrics & Demographics */}
          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-green-700">
              {t.editPatient.secVitalsBio}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.ageLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  dir="ltr"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.weightLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  step="0.1"
                  dir="ltr"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.heightLabel}
                </label>
                <input
                  type="number"
                  min={30}
                  max={280}
                  step="0.1"
                  dir="ltr"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.genderLabel}
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'male' | 'female' | '')}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                >
                  <option value="">{t.editPatient.genderUnspecified}</option>
                  <option value="male">{t.editPatient.genderMale}</option>
                  <option value="female">{t.editPatient.genderFemale}</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.bloodTypeLabel}
                </label>
                <select
                  dir="ltr"
                  value={bloodType}
                  onChange={(e) => setBloodType(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                >
                  <option value="">{t.editPatient.bloodTypeUnspecified}</option>
                  {bloodTypeOptions.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.dobLabel}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Conditions, Diabetes Type, Allergies & Ramadan */}
          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-green-700">
              {t.editPatient.secClinical}
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.conditionsLabel}
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {CONDITIONS.map((cond) => {
                    const active = conditions.includes(cond);
                    return (
                      <button
                        key={cond}
                        type="button"
                        onClick={() => toggleCondition(cond)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition ${
                          active
                            ? 'bg-green-600 text-white shadow-sm'
                            : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {translateCondition(cond, locale)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.diabetesTypeLabel}
                </label>
                <select
                  value={diabetesType}
                  onChange={(e) => setDiabetesType(e.target.value as DiabetesType | '')}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                >
                  <option value="">{t.editPatient.diabetesTypeNone}</option>
                  {DIABETES_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {translateDiabetesType(dt, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.activityLevelLabel}
                </label>
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as ActivityLevel | '')}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                >
                  <option value="">{t.editPatient.activityLevelUnspecified}</option>
                  {ACTIVITY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {translateActivityLevel(lvl, locale)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.allergiesLabel}
                </label>
                <input
                  type="text"
                  value={allergiesText}
                  onChange={(e) => setAllergiesText(e.target.value)}
                  placeholder={t.editPatient.allergiesPh}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
                {parsedAllergyPreview.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {parsedAllergyPreview.map((item, idx) => (
                      <span
                        key={`${item}-${idx}`}
                        className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.editPatient.ramadanLabel}
                </label>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ramadanMode}
                  onClick={() => setRamadanMode((prev) => !prev)}
                  className={`mt-1.5 flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-start transition ${
                    ramadanMode
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 text-xs">
                    <Moon
                      className={`h-4 w-4 shrink-0 ${
                        ramadanMode ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="font-semibold">
                      {ramadanMode ? t.editPatient.ramadanOnDesc : t.editPatient.ramadanOffDesc}
                    </span>
                  </span>
                  <span
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                      ramadanMode ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                        ramadanMode
                          ? isRtl
                            ? '-translate-x-6'
                            : 'translate-x-6'
                          : isRtl
                            ? '-translate-x-1'
                            : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Medications Editor */}
          <div className="border-t border-slate-100 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-green-700">
                <Pill className="h-3.5 w-3.5" />
                {t.editPatient.secMeds} ({medications.length})
              </h3>
              <button
                type="button"
                onClick={addMedicationRow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.editPatient.addMedBtn}
              </button>
            </div>

            {medications.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                {t.editPatient.noMedsHint}
              </p>
            ) : (
              <div className="space-y-3">
                {medications.map((med) => (
                  <div
                    key={med.key}
                    className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {t.editPatient.medNameLabel}
                      </label>
                      <input
                        type="text"
                        value={med.name}
                        onChange={(e) => updateMedicationRow(med.key, { name: e.target.value })}
                        placeholder={t.editPatient.medNamePh}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-green-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {t.editPatient.medDosageLabel}
                      </label>
                      <input
                        type="text"
                        value={med.dosage}
                        onChange={(e) => updateMedicationRow(med.key, { dosage: e.target.value })}
                        placeholder={t.editPatient.medDosagePh}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-green-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {t.editPatient.medFreqLabel}
                      </label>
                      <select
                        value={med.frequency}
                        onChange={(e) =>
                          updateMedicationRow(med.key, {
                            frequency: e.target.value as Medication['frequency'],
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-green-500 focus:outline-none"
                      >
                        {MED_FREQUENCIES.map((freq) => (
                          <option key={freq} value={freq}>
                            {translateFrequency(freq, locale)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {t.editPatient.medTimingsLabel}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={med.timingsText}
                        onChange={(e) =>
                          updateMedicationRow(med.key, { timingsText: e.target.value })
                        }
                        placeholder={t.editPatient.medTimingsPh}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-green-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeMedicationRow(med.key)}
                        title={t.editPatient.removeMedAria}
                        aria-label={t.editPatient.removeMedAria}
                        className="rounded-xl border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>

        {/* Sticky Footer with Inline Error & Save Actions */}
        <div className="border-t border-slate-100 bg-white px-6 py-4">
          {error && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="edit-patient-form"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-60"
            >
              {saving ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? t.editPatient.savingBtn : t.editPatient.saveBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
