import { useEffect, useState } from '@lynx-js/react';
import type { ActivityLevel, Condition, NationalIdType } from '@dht/types';
import { strings, type Lang } from '../i18n/translations.js';
import {
  loginDemoPatient,
  loginPatient,
  registerPatient,
  type DemoPatientId,
  type PatientAuthResponse,
} from '../services/apiClient.js';

interface Props {
  lang: Lang;
  onToggleLanguage: () => void;
  onAuthenticated: (auth: PatientAuthResponse) => void;
  startupError?: string;
}

const ALL_CONDITIONS: { id: Condition; labelEn: string; labelAr: string }[] = [
  { id: 'hypertension', labelEn: 'Hypertension (High BP)', labelAr: 'ارتفاع ضغط الدم' },
  { id: 'diabetes', labelEn: 'Diabetes', labelAr: 'السكري' },
  { id: 'heart_disease', labelEn: 'Heart Disease', labelAr: 'أمراض القلب' },
];

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

const ACTIVITY_LEVELS: ActivityLevel[] = ['low', 'moderate', 'high'];

const ID_TYPES: NationalIdType[] = ['national_id', 'iqama'];

type AuthMode = 'signin' | 'register';

export function LoginOnboardingScreen({
  lang,
  onToggleLanguage,
  onAuthenticated,
  startupError = '',
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  const [mode, setMode] = useState<AuthMode>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (startupError) setErrorMsg(startupError);
  }, [startupError]);

  // Sign In state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [idType, setIdType] = useState<NationalIdType>('national_id');
  const [nationalId, setNationalId] = useState('');
  const [ageText, setAgeText] = useState('45');
  const [weightText, setWeightText] = useState('76');
  const [heightText, setHeightText] = useState('172');
  const [gender, setGender] = useState<'male' | 'female' | undefined>(undefined);
  const [bloodType, setBloodType] = useState('');
  const [city, setCity] = useState('');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [pairCode, setPairCode] = useState('');
  const [conditions, setConditions] = useState<Condition[]>(['hypertension']);

  function toggleCondition(c: Condition) {
    setConditions((prev) =>
      prev.includes(c) ? prev.filter((item) => item !== c) : [...prev, c]
    );
  }

  function switchMode(next: AuthMode) {
    if (submitting) return;
    setMode(next);
    setErrorMsg('');
  }

  async function handleSignIn() {
    if (submitting) return;
    if (!identifier.trim() || !loginPassword) {
      setErrorMsg(t.validationMissingLogin);
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const res = await loginPatient(identifier.trim(), loginPassword);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onAuthenticated(res.data);
  }

  async function handleDemoSignIn(patientId: DemoPatientId) {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    const res = await loginDemoPatient(patientId);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onAuthenticated(res.data);
  }

  async function handleRegister() {
    if (submitting) return;
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName || !cleanEmail || regPassword.length < 8) {
      setErrorMsg(t.validationMissingRegister);
      return;
    }

    const parsedAge = Number(ageText);
    const parsedWeight = Number(weightText);
    const parsedHeight = Number(heightText);
    const cleanNationalId = nationalId.trim();

    setSubmitting(true);
    setErrorMsg('');
    const res = await registerPatient({
      name: cleanName,
      nameAr: nameAr.trim() || undefined,
      email: cleanEmail,
      password: regPassword,
      phone: phone.trim() || undefined,
      nationalId: cleanNationalId || undefined,
      idType: cleanNationalId ? idType : undefined,
      age: Number.isFinite(parsedAge) && parsedAge >= 1 && parsedAge <= 129 ? Math.round(parsedAge) : 35,
      weight: Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : 75,
      height: Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : 170,
      activityLevel,
      gender,
      bloodType: bloodType || undefined,
      city: city.trim() || undefined,
      conditions,
      language: lang,
      timezone: 'Asia/Riyadh',
      timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
      pairCode: pairCode.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onAuthenticated(res.data);
  }

  const demoPatients: { id: DemoPatientId; label: string }[] = [
    { id: 'p-101', label: t.demoPatientAhmed },
    { id: 'p-103', label: t.demoPatientOmar },
    { id: 'p-105', label: t.demoPatientHassan },
    { id: 'p-102', label: t.demoPatientFatima },
  ];

  return (
    <scroll-view className="dht-scroll" scroll-orientation="vertical">
      <view className="dht-scroll-inner" style={{ paddingTop: '44px' }}>
        {/* Language Pill at Top */}
        <view
          className="dht-row"
          style={{ marginBottom: '14px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          <text className="dht-section-label" style={{ marginTop: '0px', marginBottom: '0px' }}>
            {t.welcomeBadge}
          </text>
          <view className="dht-lang-chip" bindtap={onToggleLanguage}>
            <text className="dht-lang-chip-text">{lang === 'en' ? 'العربية' : 'English'}</text>
          </view>
        </view>

        <view className="dht-hero-card">
          <text style={{ fontSize: '34px', textAlign: isRtl ? 'right' : 'left' }}>🫀</text>
          <text
            className="dht-hero-title"
            style={{ fontSize: '22px', marginTop: '8px', textAlign: isRtl ? 'right' : 'left' }}
          >
            {t.welcomeTitle}
          </text>
          <text
            className="dht-hero-label"
            style={{ marginTop: '6px', lineHeight: '19px', textAlign: isRtl ? 'right' : 'left' }}
          >
            {t.welcomeSubtitle}
          </text>
        </view>

        {/* Auth Card */}
        <view className="dht-card">
          <view
            className="m3-segmented"
            style={{ marginBottom: '14px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <view
              className={mode === 'signin' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => switchMode('signin')}
            >
              <text className={mode === 'signin' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {t.modeSignIn}
              </text>
            </view>
            <view
              className={mode === 'register' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => switchMode('register')}
            >
              <text className={mode === 'register' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {t.modeCreateAccount}
              </text>
            </view>
          </view>

          {errorMsg ? (
            <view
              className="dht-card-error"
              style={{ marginBottom: '12px', padding: '12px 14px' }}
            >
              <text
                className="dht-body"
                style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ⚠ {errorMsg}
              </text>
            </view>
          ) : null}

          {mode === 'signin' ? (
            <>
              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.identifierLabel}
              </text>
              <input
                key="login-identifier"
                className="dht-input"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
                type="email"
                default-value={identifier}
                placeholder={t.identifierPlaceholder}
                bindinput={(e) => {
                  setIdentifier(e.detail.value);
                  setErrorMsg('');
                }}
              />

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.passwordLabel}
              </text>
              <input
                key="login-password"
                className="dht-input"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
                type="password"
                default-value={loginPassword}
                placeholder={t.passwordPlaceholder}
                bindinput={(e) => {
                  setLoginPassword(e.detail.value);
                  setErrorMsg('');
                }}
              />

              <view
                className="dht-btn-dark"
                style={{ marginTop: '6px', opacity: submitting ? 0.65 : 1 }}
                bindtap={() => void handleSignIn()}
              >
                <text className="dht-btn-text">
                  {submitting ? t.authenticatingBtn : t.signInBtn}
                </text>
              </view>

              <text className="dht-settings-title" style={{ marginTop: '14px' }}>
                {t.demoProfilesTitle}
              </text>
              {demoPatients.map((patient) => (
                <view
                  key={patient.id}
                  className="dht-btn-outline"
                  style={{ marginTop: '8px', opacity: submitting ? 0.65 : 1 }}
                  bindtap={() => void handleDemoSignIn(patient.id)}
                >
                  <text className="dht-btn-outline-text">
                    {submitting ? t.authenticatingBtn : patient.label}
                  </text>
                </view>
              ))}
              <text
                className="dht-muted"
                style={{ marginTop: '6px', textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.demoLoginHint}
              </text>
            </>
          ) : (
            <>
              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.fullNameLabel}
              </text>
              <input
                key="reg-name"
                className="dht-input"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
                default-value={name}
                placeholder={t.fullNamePlaceholder}
                bindinput={(e) => {
                  setName(e.detail.value);
                  setErrorMsg('');
                }}
              />

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.arabicNameLabel}
              </text>
              <input
                key="reg-name-ar"
                className="dht-input"
                style={{ textAlign: 'right' }}
                default-value={nameAr}
                placeholder={t.arabicNamePlaceholder}
                bindinput={(e) => setNameAr(e.detail.value)}
              />

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.emailLabel}
              </text>
              <input
                key="reg-email"
                className="dht-input"
                style={{ textAlign: 'left' }}
                type="email"
                default-value={email}
                placeholder={t.emailPlaceholder}
                bindinput={(e) => {
                  setEmail(e.detail.value);
                  setErrorMsg('');
                }}
              />

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.passwordLabel} ({t.passwordMinHint})
              </text>
              <input
                key="reg-password"
                className="dht-input"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
                type="password"
                default-value={regPassword}
                placeholder={t.passwordPlaceholder}
                bindinput={(e) => {
                  setRegPassword(e.detail.value);
                  setErrorMsg('');
                }}
              />

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.phoneLabel}
              </text>
              <input
                key="reg-phone"
                className="dht-input"
                style={{ textAlign: 'left' }}
                type="tel"
                default-value={phone}
                placeholder={t.phonePlaceholder}
                bindinput={(e) => setPhone(e.detail.value)}
              />

              {/* National ID or Iqama */}
              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
              >
                {t.idTypeOptionalLabel}
              </text>
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                {ID_TYPES.map((kind) => {
                  const active = idType === kind;
                  return (
                    <view
                      key={kind}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      bindtap={() => {
                        setIdType(kind);
                        setErrorMsg('');
                      }}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {active ? '✓ ' : ''}
                        {t.idTypes[kind]}
                      </text>
                    </view>
                  );
                })}
              </view>

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.nationalIdLabel}
              </text>
              <input
                key="reg-national-id"
                className="dht-input"
                style={{ textAlign: 'left' }}
                type="number"
                default-value={nationalId}
                placeholder={idType === 'iqama' ? t.iqamaPlaceholder : t.nationalIdPlaceholder}
                bindinput={(e) => {
                  setNationalId(e.detail.value);
                  setErrorMsg('');
                }}
              />

              {/* Age, Weight, Height */}
              <view
                className="dht-row"
                style={{
                  flexDirection: isRtl ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                }}
              >
                <view className="dht-field-col-third">
                  <text
                    className="dht-settings-sub"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.ageLabel}
                  </text>
                  <input
                    key="reg-age"
                    className="dht-input"
                    style={{ textAlign: 'center' }}
                    type="number"
                    default-value={ageText}
                    bindinput={(e) => setAgeText(e.detail.value)}
                  />
                </view>
                <view className="dht-field-col-third">
                  <text
                    className="dht-settings-sub"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.weightLabel}
                  </text>
                  <input
                    key="reg-weight"
                    className="dht-input"
                    style={{ textAlign: 'center' }}
                    type="number"
                    default-value={weightText}
                    bindinput={(e) => setWeightText(e.detail.value)}
                  />
                </view>
                <view className="dht-field-col-third">
                  <text
                    className="dht-settings-sub"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.heightLabel}
                  </text>
                  <input
                    key="reg-height"
                    className="dht-input"
                    style={{ textAlign: 'center' }}
                    type="number"
                    default-value={heightText}
                    bindinput={(e) => setHeightText(e.detail.value)}
                  />
                </view>
              </view>

              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
              >
                {t.genderOptionalLabel}
              </text>
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                {(['male', 'female'] as const).map((g) => {
                  const active = gender === g;
                  return (
                    <view
                      key={g}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      bindtap={() => setGender((prev) => (prev === g ? undefined : g))}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {active ? '✓ ' : ''}
                        {g === 'male' ? t.genderMale : t.genderFemale}
                      </text>
                    </view>
                  );
                })}
              </view>

              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
              >
                {t.bloodTypeOptionalLabel}
              </text>
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '6px',
                  marginBottom: '8px',
                }}
              >
                {BLOOD_TYPES.map((bt) => {
                  const active = bloodType === bt;
                  return (
                    <view
                      key={bt}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      bindtap={() => setBloodType((prev) => (prev === bt ? '' : bt))}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {bt}
                      </text>
                    </view>
                  );
                })}
              </view>

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.cityOptionalLabel}
              </text>
              <input
                key="reg-city"
                className="dht-input"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
                default-value={city}
                placeholder={t.cityPlaceholder}
                bindinput={(e) => setCity(e.detail.value)}
              />

              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
              >
                {t.activityLevelLabel}
              </text>
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '6px',
                  marginBottom: '8px',
                }}
              >
                {ACTIVITY_LEVELS.map((lvl) => {
                  const active = activityLevel === lvl;
                  return (
                    <view
                      key={lvl}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      bindtap={() => setActivityLevel(lvl)}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {active ? '✓ ' : ''}
                        {t.activityLevels[lvl]}
                      </text>
                    </view>
                  );
                })}
              </view>

              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
              >
                {t.selectConditions}
              </text>
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                {ALL_CONDITIONS.map((item) => {
                  const active = conditions.includes(item.id);
                  return (
                    <view
                      key={item.id}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      bindtap={() => toggleCondition(item.id)}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {active ? '✓ ' : ''}
                        {isRtl ? item.labelAr : item.labelEn}
                      </text>
                    </view>
                  );
                })}
              </view>

              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.hospitalPairCodeLabel}
              </text>
              <input
                key="reg-pair-code"
                className="dht-input"
                style={{ textAlign: 'left', marginBottom: '4px' }}
                default-value={pairCode}
                placeholder={t.hospitalPairCodePlaceholder}
                bindinput={(e) => setPairCode(e.detail.value)}
              />
              <text
                className="dht-muted"
                style={{ marginBottom: '12px', textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.hospitalPairCodeHint}
              </text>

              <view
                className="dht-btn-dark"
                style={{ marginTop: '4px', opacity: submitting ? 0.65 : 1 }}
                bindtap={() => void handleRegister()}
              >
                <text className="dht-btn-text">
                  {submitting ? t.authenticatingBtn : t.createAccountBtn}
                </text>
              </view>
            </>
          )}
        </view>
      </view>
    </scroll-view>
  );
}
