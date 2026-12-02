'use client';

import { useState } from 'react';
import { Phone, Plus, ShieldAlert, UserPlus, X } from 'lucide-react';
import type { Condition, DiabetesType, NationalIdType } from '@dht/types';
import type { CreatePatientPayload } from '@/context/HospitalStoreContext';
import type { ExtendedPatient } from '@/lib/demoData';
import { inferIdTypeFromNumber } from '@/lib/clinicalHelpers';
import { useI18n } from '@/i18n/I18nContext';
import { translateCondition, translateDiabetesType } from '@/i18n/messages';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreateCustomer: (payload: CreatePatientPayload) => Promise<ExtendedPatient>;
}

export function AddCustomerModal({ open, onClose, onCreateCustomer }: Props) {
  const { locale, isRtl, t } = useI18n();
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [phone, setPhone] = useState('+966 5');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [idType, setIdType] = useState<NationalIdType>('national_id');
  const [idTypeManual, setIdTypeManual] = useState(false);
  const [nationalId, setNationalId] = useState('');
  const [age, setAge] = useState('52');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [bloodType, setBloodType] = useState('O+');
  const [city, setCity] = useState('Riyadh');
  const [weight, setWeight] = useState('78');
  const [height, setHeight] = useState('172');
  const [insuranceProvider, setInsuranceProvider] = useState('Bupa Arabia');
  const [conditions, setConditions] = useState<Condition[]>(['hypertension']);
  const [diabetesType, setDiabetesType] = useState<DiabetesType>('type_2');
  const [allergiesText, setAllergiesText] = useState('');
  const [medName, setMedName] = useState('Lisinopril');
  const [medDosage, setMedDosage] = useState('10mg');
  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('Spouse');
  const [contactPhone, setContactPhone] = useState('');
  const [ramadanMode, setRamadanMode] = useState(false);

  const [bpSys, setBpSys] = useState('132');
  const [bpDia, setBpDia] = useState('84');
  const [glucose, setGlucose] = useState('114');
  const [restingBpm, setRestingBpm] = useState('74');
  const [spo2, setSpo2] = useState('98');
  const [sleepHours, setSleepHours] = useState('6.8');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  function toggleCondition(c: Condition) {
    setConditions((prev) =>
      prev.includes(c) ? prev.filter((item) => item !== c) : [...prev, c]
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const parsedAge = Number(age);
    const parsedWeight = Number(weight) || 75;
    const parsedHeight = Number(height) || 170;

    if (!cleanName) {
      setError(t.addModal.errNameRequired);
      return;
    }
    if (cleanPhone.replace(/[^0-9]/g, '').length < 7) {
      setError(t.addModal.errPhoneInvalid);
      return;
    }
    if (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 125) {
      setError(t.addModal.errAgeInvalid);
      return;
    }

    const asciiSlug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || 'patient';
    const cleanEmail =
      email.trim().toLowerCase() ||
      `${asciiSlug}.${Date.now().toString().slice(-5)}@patient.sa`;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(t.addModal.errEmailInvalid);
      return;
    }

    const cleanPassword = password.trim();
    if (cleanPassword && cleanPassword.length < 8) {
      setError(t.addModal.errPasswordShort);
      return;
    }

    const hasContactInput = Boolean(contactName.trim() || contactPhone.trim());
    if (
      hasContactInput &&
      (!contactName.trim() || contactPhone.replace(/[^0-9]/g, '').length < 6)
    ) {
      setError(t.addModal.errContactIncomplete);
      return;
    }

    const sysNum = Number(bpSys) || 124;
    const diaNum = Number(bpDia) || 80;
    const glNum = Number(glucose) || 105;
    const hrNum = Number(restingBpm) || 72;
    const spo2Num = Number(spo2) || 98;
    const sleepHrs = Math.max(0, Number(sleepHours) || 7.0);
    const durationMinutes = Math.round(sleepHrs * 60);
    const endIso = new Date().toISOString();
    const startIso = new Date(Date.now() - durationMinutes * 60_000).toISOString();

    const parsedContacts =
      contactName.trim() && contactPhone.trim()
        ? [
            {
              name: contactName.trim(),
              relation: contactRelation.trim() || 'Family',
              phone: contactPhone.trim(),
              whatsapp: contactPhone.trim(),
              notifyOn: ['high' as const, 'critical' as const, 'emergency' as const],
            },
          ]
        : [];

    const parsedMeds = medName.trim()
      ? [
          {
            name: medName.trim(),
            dosage: medDosage.trim() || 'Standard',
            frequency: 'once_daily' as const,
            timings: [ramadanMode ? '04:30' : '08:00'],
          },
        ]
      : [];

    const parsedAllergies = allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: CreatePatientPayload = {
      email: cleanEmail,
      ...(cleanPassword ? { password: cleanPassword } : {}),
      name: cleanName,
      nameAr: nameAr.trim() || undefined,
      phone: cleanPhone,
      whatsapp: cleanPhone,
      nationalId: nationalId.trim() || undefined,
      idType: nationalId.trim() ? idType : undefined,
      gender,
      bloodType,
      city: city.trim() || 'Riyadh',
      age: parsedAge,
      weight: parsedWeight,
      height: parsedHeight,
      conditions,
      diabetesType: conditions.includes('diabetes') ? diabetesType : undefined,
      allergies: parsedAllergies,
      insuranceProvider: insuranceProvider.trim() || undefined,
      language: locale,
      medications: parsedMeds,
      emergencyContacts: parsedContacts,
      initialReading: {
        bpSystolic: sysNum,
        bpDiastolic: diaNum,
        bpm: hrNum + 4,
        restingBpm: hrNum,
        glucoseMgDl: glNum,
        spo2: spo2Num,
        steps: 4800,
        fastingStatus: ramadanMode ? 'ramadan_fasting' : 'not_fasting',
      },
      initialSleep: {
        startTime: startIso,
        endTime: endIso,
        durationMinutes,
        efficiencyPercent: sleepHrs >= 6.5 ? 86 : 70,
        score: Math.min(95, Math.max(40, Math.round((sleepHrs / 8) * 90))),
      },
      ramadan: ramadanMode
        ? {
            enabled: true,
            suhoorTime: '04:30',
            iftarTime: '18:35',
            recommended: !(diabetesType === 'type_1' || sysNum >= 160),
            reasoning:
              sysNum >= 160 || (conditions.includes('diabetes') && diabetesType === 'type_1')
                ? t.addModal.ramadanHighRiskNote
                : t.addModal.ramadanSafeNote,
          }
        : undefined,
    };

    setSubmitting(true);
    try {
      await onCreateCustomer(payload);
      setName('');
      setNameAr('');
      setPhone('+966 5');
      setEmail('');
      setPassword('');
      setNationalId('');
      setIdType('national_id');
      setIdTypeManual(false);
      setContactName('');
      setContactPhone('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.addModal.errSubmitFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t.addModal.title}</h2>
              <p className="text-xs text-slate-500">{t.addModal.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-green-700">
              {t.addModal.sec1}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.fullNameEn}</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.addModal.fullNameEnPh}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.fullNameAr}</label>
                <input
                  type="text"
                  dir="rtl"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder={t.addModal.fullNameArPh}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.phoneLabel}</label>
                <div className="relative mt-1">
                  <Phone className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.addModal.phonePh}
                    className="w-full rounded-xl border border-slate-200 py-2 pe-3 ps-9 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-5 gap-2">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-700">
                    {t.addModal.idTypeLabel}
                  </label>
                  <select
                    value={idType}
                    onChange={(e) => handleIdTypeChange(e.target.value as NationalIdType)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                  >
                    <option value="national_id">{t.addModal.idTypeNationalId}</option>
                    <option value="iqama">{t.addModal.idTypeIqama}</option>
                  </select>
                </div>
                <div className="col-span-3">
                  <label className="text-xs font-semibold text-slate-700">
                    {t.addModal.nationalId}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={nationalId}
                    onChange={(e) => handleNationalIdChange(e.target.value)}
                    placeholder={idType === 'iqama' ? t.addModal.iqamaPh : t.addModal.nationalIdPh}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.emailLabel}</label>
                <input
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.addModal.emailPh}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.passwordLabel}</label>
                <input
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.addModal.passwordPh}
                  autoComplete="new-password"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.ageLabel}</label>
                  <input
                    type="number"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.genderLabel}</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-sm focus:border-green-500 focus:outline-none"
                  >
                    <option value="male">{locale === 'ar' ? 'ذكر' : 'Male'}</option>
                    <option value="female">{locale === 'ar' ? 'أنثى' : 'Female'}</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.bloodLabel}</label>
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-sm focus:border-green-500 focus:outline-none"
                  >
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.cityLabel}</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.weightLabel}</label>
                  <input
                    type="number"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">{t.addModal.heightLabel}</label>
                  <input
                    type="number"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-green-700">
              {t.addModal.sec2}
            </h3>
            <div className="flex flex-wrap gap-2">
              {(['hypertension', 'diabetes', 'heart_disease'] as Condition[]).map((c) => {
                const active = conditions.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCondition(c)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                      active
                        ? 'bg-green-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {translateCondition(c, locale)}
                  </button>
                );
              })}

              {conditions.includes('diabetes') && (
                <select
                  value={diabetesType}
                  onChange={(e) => setDiabetesType(e.target.value as DiabetesType)}
                  className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 focus:outline-none"
                >
                  <option value="type_2">{translateDiabetesType('type_2', locale)}</option>
                  <option value="type_1">{translateDiabetesType('type_1', locale)}</option>
                  <option value="prediabetes">{translateDiabetesType('prediabetes', locale)}</option>
                  <option value="gestational">{translateDiabetesType('gestational', locale)}</option>
                </select>
              )}

              <button
                type="button"
                onClick={() => setRamadanMode((v) => !v)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  ramadanMode
                    ? 'bg-amber-500 text-white'
                    : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                🌙 {ramadanMode ? t.addModal.ramadanOn : t.addModal.ramadanOff}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.insuranceLabel}</label>
                <input
                  type="text"
                  value={insuranceProvider}
                  onChange={(e) => setInsuranceProvider(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.primaryMedLabel}</label>
                <input
                  type="text"
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  placeholder={t.addModal.primaryMedPh}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.dosageAllergiesLabel}</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={medDosage}
                    onChange={(e) => setMedDosage(e.target.value)}
                    placeholder={t.addModal.dosagePh}
                    className="w-24 rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                    placeholder={t.addModal.allergiesPh}
                    className="flex-1 rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.familyNameLabel}</label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder={t.addModal.familyNamePh}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.relationLabel}</label>
                <input
                  type="text"
                  value={contactRelation}
                  onChange={(e) => setContactRelation(e.target.value)}
                  placeholder={t.addModal.relationPh}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">{t.addModal.familyPhoneLabel}</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder={t.addModal.familyPhonePh}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-green-700">
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.addModal.sec3}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.bpSys}</label>
                <input
                  type="number"
                  value={bpSys}
                  onChange={(e) => setBpSys(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.bpDia}</label>
                <input
                  type="number"
                  value={bpDia}
                  onChange={(e) => setBpDia(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.glucose}</label>
                <input
                  type="number"
                  value={glucose}
                  onChange={(e) => setGlucose(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.restBpm}</label>
                <input
                  type="number"
                  value={restingBpm}
                  onChange={(e) => setRestingBpm(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.spo2}</label>
                <input
                  type="number"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">{t.addModal.sleepH}</label>
                <input
                  type="number"
                  step="0.1"
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold tabular-nums focus:border-green-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {submitting ? t.addModal.savingBtn : t.addModal.submitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
