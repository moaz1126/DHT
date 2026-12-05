import { useEffect, useState } from '@lynx-js/react';
import type {
  ActivityLevel,
  CheckInConfig,
  Condition,
  DiabetesType,
  EmergencyContact,
  FeatureToggles,
  NationalIdType,
  UserProfile,
} from '@dht/types';
import { IconBadge, MaterialSwitch } from '../components/AndroidUi.js';
import { CollapsibleSection } from '../components/CollapsibleSection.js';
import { strings, type Lang } from '../i18n/translations.js';
import type {
  CheckInConfigPatchPayload,
  PatientProfilePatchPayload,
} from '../services/apiClient.js';

export interface ContactActionOutcome {
  ok: boolean;
  error?: string;
  status?: number;
}

interface Props {
  lang: Lang;
  profile: UserProfile;
  features: FeatureToggles;
  checkInConfig: CheckInConfig;
  currentlySleeping: boolean;
  onOpenSleepRoutine: () => void;
  onToggleFeature: (key: keyof Omit<FeatureToggles, 'userId'>) => void;
  onSaveCheckInConfig: (
    patch: CheckInConfigPatchPayload
  ) => Promise<ContactActionOutcome>;
  onSetLanguage: (lang: Lang) => void;
  onUpdateProfile: (patch: PatientProfilePatchPayload) => Promise<ContactActionOutcome>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<ContactActionOutcome>;
  onAddContact: (
    name: string,
    relation: string,
    phone: string,
    email: string
  ) => Promise<ContactActionOutcome>;
  onRemoveContact: (id: string) => Promise<ContactActionOutcome>;
  onSignOut: () => void;
}

const ALL_CONDITIONS: { id: Condition; labelEn: string; labelAr: string }[] = [
  { id: 'hypertension', labelEn: 'Hypertension', labelAr: 'ارتفاع ضغط الدم' },
  { id: 'diabetes', labelEn: 'Diabetes', labelAr: 'السكري' },
  { id: 'heart_disease', labelEn: 'Heart Disease', labelAr: 'أمراض القلب' },
];

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

const ACTIVITY_LEVELS: ActivityLevel[] = ['low', 'moderate', 'high'];

const DIABETES_TYPES: DiabetesType[] = ['type_1', 'type_2', 'gestational', 'prediabetes'];

const ID_TYPES: NationalIdType[] = ['national_id', 'iqama'];

const CHECKIN_PERIOD_HOURS: (1 | 2 | 4 | 8 | 12)[] = [1, 2, 4, 8, 12];

const GRACE_PERIOD_MINUTES = [5, 10, 15, 30] as const;

function computeBmi(
  weightKg?: number,
  heightCm?: number
): {
  value: number;
  text: string;
  categoryKey: 'underweight' | 'normal' | 'overweight' | 'obese';
} | null {
  if (
    typeof weightKg !== 'number' ||
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    typeof heightCm !== 'number' ||
    !Number.isFinite(heightCm) ||
    heightCm < 30
  ) {
    return null;
  }
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  if (!Number.isFinite(bmi)) return null;
  const categoryKey =
    bmi < 18.5
      ? 'underweight'
      : bmi < 25
        ? 'normal'
        : bmi < 30
          ? 'overweight'
          : 'obese';
  return {
    value: bmi,
    text: bmi.toFixed(1),
    categoryKey,
  };
}

interface SettingMeta {
  key: keyof Omit<FeatureToggles, 'userId'>;
  glyph: string;
  bg: string;
  color: string;
  en: string;
  enSub: string;
  ar: string;
  arSub: string;
}

const HEALTH_AI_SETTINGS: SettingMeta[] = [
  {
    key: 'healthConnectSync',
    glyph: '⇄',
    bg: '#DCFCE7',
    color: '#15803D',
    en: 'Google Health Connect',
    enSub: 'Auto-sync BP, glucose, steps & sleep',
    ar: 'مزامنة Google Health Connect',
    arSub: 'مزامنة تلقائية للضغط والسكر والخطوات والنوم',
  },
  {
    key: 'aiPredictions',
    glyph: '✦',
    bg: '#D1FAE5',
    color: '#047857',
    en: 'AI & 14-Day Personal Twin',
    enSub: 'Predict tomorrow risks from your baseline',
    ar: 'الذكاء الاصطناعي والتوأم الشخصي',
    arSub: 'التنبؤ بمخاطر الغد بناءً على بيانات 14 يوماً',
  },
  {
    key: 'sleepTracking',
    glyph: '☾',
    bg: '#E0E7FF',
    color: '#4338CA',
    en: 'Sleep Stages Tracking',
    enSub: 'Track deep, REM & light sleep recovery',
    ar: 'تتبع مراحل النوم',
    arSub: 'قراءة مراحل النوم العميق والخفيف والحالم',
  },
  {
    key: 'nutritionTracking',
    glyph: '♨',
    bg: '#FEF3C7',
    color: '#B45309',
    en: 'Nutrition & Meal AI',
    enSub: 'Sync food apps or analyze meals via Gemini',
    ar: 'التغذية وتحليل الوجبات',
    arSub: 'ربط تطبيقات التغذية أو تحليل الوجبات بـ Gemini',
  },
  {
    key: 'geminiChat',
    glyph: '💬',
    bg: '#DCFCE7',
    color: '#15803D',
    en: 'Ai Health Companion',
    enSub: 'Ask questions grounded in your daily vitals',
    ar: 'المساعد الصحي Gemini',
    arSub: 'محادثة ذكية مبنية على قراءاتك اليومية',
  },
];

const SAFETY_SETTINGS: SettingMeta[] = [
  {
    key: 'emergencyCheckin',
    glyph: '♥',
    bg: '#FEE2E2',
    color: '#B91C1C',
    en: 'Sleep-Aware Safety Check-In',
    enSub: 'Check on you when awake; paused while sleeping',
    ar: 'فحص الاطمئنان الذكي',
    arSub: 'يتحقق منك أثناء اليقظة ويتوقف أثناء النوم',
  },
  {
    key: 'familyAlertsWhatsapp',
    glyph: '✆',
    bg: '#DCFCE7',
    color: '#15803D',
    en: 'WhatsApp Family Alerts',
    enSub: 'Send WhatsApp alert on critical risk or miss',
    ar: 'تنبيهات واتساب للعائلة',
    arSub: 'إرسال رسالة واتساب للعائلة عند الخطر أو عدم الرد',
  },
  {
    key: 'familyAlertsEmail',
    glyph: '✉',
    bg: '#DBEAFE',
    color: '#1D4ED8',
    en: 'Email Family Backup',
    enSub: 'Send a backup email if WhatsApp is unavailable',
    ar: 'البريد الإلكتروني الاحتياطي للعائلة',
    arSub: 'إرسال بريد إلكتروني احتياطي عند تعذر واتساب',
  },
  {
    key: 'hospitalSharing',
    glyph: '✚',
    bg: '#ECFDF5',
    color: '#047857',
    en: 'Hospital & Care Sharing',
    enSub: 'Share live risk alerts with your doctor',
    ar: 'مشاركة البيانات مع المستشفى',
    arSub: 'مشاركة المؤشرات والتنبيهات مع طبيبك والمستشفى',
  },
  {
    key: 'hospitalAlertsWhatsapp',
    glyph: '🏥',
    bg: '#F1F5F9',
    color: '#334155',
    en: 'Hospital WhatsApp Alerts',
    enSub: 'Notify hospital desk via WhatsApp on urgent risk',
    ar: 'تنبيهات واتساب للمستشفى',
    arSub: 'إشعار المستشفى عبر واتساب في الحالات الحرجة',
  },
];

const LIFESTYLE_SETTINGS: SettingMeta[] = [
  {
    key: 'ramadanMode',
    glyph: '🌙',
    bg: '#FEF3C7',
    color: '#B45309',
    en: 'Ramadan Fasting Mode',
    enSub: 'Suhoor/Iftar schedules & fasting safety checks',
    ar: 'وضع الصيام في رمضان',
    arSub: 'مواعيد السحور والإفطار وتقييم أمان الصيام',
  },
  {
    key: 'dailyReminders',
    glyph: '⏰',
    bg: '#DCFCE7',
    color: '#15803D',
    en: 'Daily Vitals & Med Reminders',
    enSub: 'Gentle reminders for logs & medications',
    ar: 'تذكيرات القراءات والأدوية',
    arSub: 'تنبيهات يومية لتسجيل القراءات ومواعيد الدواء',
  },
];

function SettingSection({
  title,
  items,
  lang,
  features,
  checkInEnabled,
  sleepWindow,
  onToggle,
}: {
  title: string;
  items: SettingMeta[];
  lang: Lang;
  features: FeatureToggles;
  checkInEnabled: boolean;
  sleepWindow: string;
  onToggle: (key: keyof Omit<FeatureToggles, 'userId'>) => void;
}) {
  const isRtl = lang === 'ar';

  return (
    <CollapsibleSection title={title} glyph="⚙" isRtl={isRtl}>
      <view className="dht-settings-group" style={{ marginBottom: '0px', marginTop: '10px' }}>
        {items.map((item, idx) => {
          const enabled =
            item.key === 'emergencyCheckin'
              ? features.emergencyCheckin && checkInEnabled
              : features[item.key];
          const label = isRtl ? item.ar : item.en;
          const baseSub = isRtl ? item.arSub : item.enSub;
          const subtitle =
            item.key === 'emergencyCheckin' ? `${baseSub} (${sleepWindow})` : baseSub;

          return (
            <view
              key={item.key}
              style={{ display: 'flex', flexDirection: 'column', width: '100%' }}
            >
              {idx > 0 && <view className="dht-settings-divider" />}
              <view
                className="dht-settings-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
                bindtap={() => onToggle(item.key)}
              >
                <IconBadge glyph={item.glyph} bgColor={item.bg} textColor={item.color} />
                <view className="dht-flex-text-col">
                  <text
                    className="dht-settings-title"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {label}
                  </text>
                  <text
                    className="dht-settings-sub"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {subtitle}
                  </text>
                </view>
                <MaterialSwitch checked={enabled} isRtl={isRtl} />
              </view>
            </view>
          );
        })}
      </view>
    </CollapsibleSection>
  );
}

export function SettingsScreen({
  lang,
  profile,
  features,
  checkInConfig,
  currentlySleeping,
  onOpenSleepRoutine,
  onToggleFeature,
  onSaveCheckInConfig,
  onSetLanguage,
  onUpdateProfile,
  onChangePassword,
  onAddContact,
  onRemoveContact,
  onSignOut,
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';
  const displayName = lang === 'ar' && profile.nameAr ? profile.nameAr : profile.name;
  const secondaryName =
    lang === 'ar'
      ? profile.nameAr && profile.nameAr !== profile.name
        ? profile.name
        : ''
      : profile.nameAr || '';
  const initial = (displayName.trim()[0] || 'A').toUpperCase();
  const emergencyContacts: EmergencyContact[] = profile.emergencyContacts;

  // Profile & Body Metrics editor state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileFormKey, setProfileFormKey] = useState(0);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  const [draftName, setDraftName] = useState(profile.name);
  const [draftNameAr, setDraftNameAr] = useState(profile.nameAr ?? '');
  const [draftPhone, setDraftPhone] = useState(profile.phone ?? '');
  const [draftWhatsapp, setDraftWhatsapp] = useState(profile.whatsapp ?? '');
  const [draftIdType, setDraftIdType] = useState<NationalIdType>(
    profile.idType ?? 'national_id'
  );
  const [draftNationalId, setDraftNationalId] = useState(profile.nationalId ?? '');
  const [draftAgeText, setDraftAgeText] = useState(String(profile.age));
  const [draftWeightText, setDraftWeightText] = useState(String(profile.weight));
  const [draftHeightText, setDraftHeightText] = useState(String(profile.height));
  const [draftGender, setDraftGender] = useState<'male' | 'female' | undefined>(profile.gender);
  const [draftBloodType, setDraftBloodType] = useState(profile.bloodType ?? '');
  const [draftCity, setDraftCity] = useState(profile.city ?? '');
  const [draftActivityLevel, setDraftActivityLevel] = useState<ActivityLevel | undefined>(
    profile.activityLevel
  );
  const [draftInsurance, setDraftInsurance] = useState(profile.insuranceProvider ?? '');
  const [draftConditions, setDraftConditions] = useState<Condition[]>(profile.conditions);
  const [draftDiabetesType, setDraftDiabetesType] = useState<DiabetesType | undefined>(
    profile.diabetesType
  );
  const [draftAllergiesText, setDraftAllergiesText] = useState(
    (profile.allergies ?? []).join(', ')
  );

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwFormKey, setPwFormKey] = useState(0);
  const [savingPassword, setSavingPassword] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  // SOS & Emergency Check-In Schedule state
  const [draftIntervalHours, setDraftIntervalHours] = useState<1 | 2 | 4 | 8 | 12>(
    checkInConfig.intervalHours
  );
  const [draftGraceMinutes, setDraftGraceMinutes] = useState<number>(
    checkInConfig.gracePeriodMinutes
  );
  const [draftNotifyFamily, setDraftNotifyFamily] = useState(
    checkInConfig.notifyFamilyOnMiss
  );
  const [draftNotifyHospital, setDraftNotifyHospital] = useState(
    checkInConfig.notifyHospitalOnMiss
  );
  const [draftWhatsappAlert, setDraftWhatsappAlert] = useState(
    checkInConfig.whatsappAlertEnabled
  );
  const [savingSosSchedule, setSavingSosSchedule] = useState(false);
  const [sosScheduleError, setSosScheduleError] = useState('');
  const [sosScheduleSuccess, setSosScheduleSuccess] = useState('');

  useEffect(() => {
    setDraftIntervalHours(checkInConfig.intervalHours);
    setDraftGraceMinutes(checkInConfig.gracePeriodMinutes);
    setDraftNotifyFamily(checkInConfig.notifyFamilyOnMiss);
    setDraftNotifyHospital(checkInConfig.notifyHospitalOnMiss);
    setDraftWhatsappAlert(checkInConfig.whatsappAlertEnabled);
  }, [
    checkInConfig.intervalHours,
    checkInConfig.gracePeriodMinutes,
    checkInConfig.notifyFamilyOnMiss,
    checkInConfig.notifyHospitalOnMiss,
    checkInConfig.whatsappAlertEnabled,
  ]);

  const sosMonitoringOn = features.emergencyCheckin && checkInConfig.enabled;

  // Family contact state
  const [cName, setCName] = useState('');
  const [cRelation, setCRelation] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState('');

  const summaryBmi = computeBmi(profile.weight, profile.height);
  const draftBmi = computeBmi(Number(draftWeightText), Number(draftHeightText));

  function openProfileEditor() {
    setDraftName(profile.name);
    setDraftNameAr(profile.nameAr ?? '');
    setDraftPhone(profile.phone ?? '');
    setDraftWhatsapp(profile.whatsapp ?? '');
    setDraftIdType(profile.idType ?? 'national_id');
    setDraftNationalId(profile.nationalId ?? '');
    setDraftAgeText(String(profile.age));
    setDraftWeightText(String(profile.weight));
    setDraftHeightText(String(profile.height));
    setDraftGender(profile.gender);
    setDraftBloodType(profile.bloodType ?? '');
    setDraftCity(profile.city ?? '');
    setDraftActivityLevel(profile.activityLevel);
    setDraftInsurance(profile.insuranceProvider ?? '');
    setDraftConditions([...profile.conditions]);
    setDraftDiabetesType(profile.diabetesType);
    setDraftAllergiesText((profile.allergies ?? []).join(isRtl ? '، ' : ', '));
    setProfileError('');
    setProfileSuccess('');
    setProfileFormKey((k) => k + 1);
    setEditingProfile(true);
  }

  function cancelProfileEditor() {
    if (savingProfile) return;
    setEditingProfile(false);
    setProfileError('');
  }

  function toggleDraftCondition(c: Condition) {
    setProfileError('');
    setDraftConditions((prev) =>
      prev.includes(c) ? prev.filter((item) => item !== c) : [...prev, c]
    );
  }

  async function handleSaveProfile() {
    if (savingProfile) return;
    const cleanName = draftName.trim();
    if (!cleanName) {
      setProfileError(t.valNameRequired);
      return;
    }

    const parsedAge = Number(draftAgeText.trim());
    if (!Number.isFinite(parsedAge) || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setProfileError(t.valAgeRange);
      return;
    }

    const parsedWeight = Number(draftWeightText.trim());
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 500) {
      setProfileError(t.valWeightRange);
      return;
    }

    const parsedHeight = Number(draftHeightText.trim());
    if (!Number.isFinite(parsedHeight) || parsedHeight < 30 || parsedHeight > 280) {
      setProfileError(t.valHeightRange);
      return;
    }

    const parsedAllergies = draftAllergiesText
      .split(/[,،]/)
      .map((item) => item.trim())
      .filter(Boolean);

    const cleanNationalId = draftNationalId.trim();

    setSavingProfile(true);
    setProfileError('');
    setProfileSuccess('');

    const outcome = await onUpdateProfile({
      name: cleanName,
      nameAr: draftNameAr.trim() || null,
      phone: draftPhone.trim() || null,
      whatsapp: draftWhatsapp.trim() || null,
      nationalId: cleanNationalId || null,
      idType: cleanNationalId ? draftIdType : null,
      age: parsedAge,
      weight: parsedWeight,
      height: parsedHeight,
      activityLevel: draftActivityLevel ?? null,
      gender: draftGender ?? null,
      bloodType: draftBloodType.trim() || null,
      city: draftCity.trim() || null,
      insuranceProvider: draftInsurance.trim() || null,
      conditions: draftConditions,
      diabetesType: draftConditions.includes('diabetes')
        ? draftDiabetesType ?? null
        : null,
      allergies: parsedAllergies,
    });

    setSavingProfile(false);
    if (!outcome.ok) {
      setProfileError(outcome.error || t.profileUpdateError);
      return;
    }

    setEditingProfile(false);
    setProfileSuccess(t.profileUpdatedSuccess);
  }

  async function handleSaveSosSchedule() {
    if (savingSosSchedule) return;
    setSavingSosSchedule(true);
    setSosScheduleError('');
    setSosScheduleSuccess('');

    const outcome = await onSaveCheckInConfig({
      enabled: sosMonitoringOn,
      intervalHours: draftIntervalHours,
      gracePeriodMinutes: draftGraceMinutes,
      notifyFamilyOnMiss: draftNotifyFamily,
      notifyHospitalOnMiss: draftNotifyHospital,
      whatsappAlertEnabled: draftWhatsappAlert,
    });

    setSavingSosSchedule(false);
    if (!outcome.ok) {
      setSosScheduleError(outcome.error || t.sosScheduleSaveError);
      return;
    }
    setSosScheduleSuccess(
      `${t.sosScheduleSavedSuccess} (${t.periodChips[draftIntervalHours]} • ${draftGraceMinutes} ${t.graceMinSuffix})`
    );
  }

  async function handleSubmitPassword() {
    if (savingPassword) return;
    setPwError('');
    setPwSuccess('');

    if (!currentPassword) {
      setPwError(t.pwMissingCurrent);
      return;
    }
    if (newPassword.length < 8) {
      setPwError(t.pwTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t.pwMismatch);
      return;
    }

    setSavingPassword(true);
    const outcome = await onChangePassword(currentPassword, newPassword);
    setSavingPassword(false);

    if (!outcome.ok) {
      setPwError(
        outcome.status === 401
          ? t.pwIncorrectError
          : outcome.error || t.pwUpdateError
      );
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwFormKey((k) => k + 1);
    setPwSuccess(t.pwUpdatedSuccess);
  }

  const formattedConditions =
    profile.conditions.length > 0
      ? profile.conditions
          .map((c) => {
            const meta = ALL_CONDITIONS.find((item) => item.id === c);
            const label = meta ? (isRtl ? meta.labelAr : meta.labelEn) : c;
            if (c === 'diabetes' && profile.diabetesType) {
              return `${label} (${t.diabetesTypes[profile.diabetesType]})`;
            }
            return label;
          })
          .join(isRtl ? '، ' : ', ')
      : t.noneLabel;

  async function submitContact() {
    if (!cName.trim() || savingContact) return;
    if (!cPhone.trim() && !cEmail.trim()) {
      setContactError(t.contactAddressRequired);
      return;
    }
    setSavingContact(true);
    setContactError('');
    const outcome = await onAddContact(
      cName.trim(),
      cRelation.trim() || (isRtl ? 'العائلة' : 'Family'),
      cPhone.trim(),
      cEmail.trim()
    );
    setSavingContact(false);
    if (!outcome.ok) {
      setContactError(outcome.error || t.contactSaveError);
      return;
    }
    setCName('');
    setCRelation('');
    setCPhone('');
    setCEmail('');
    setFormKey((k) => k + 1);
  }

  async function removeContact(id: string) {
    if (savingContact) return;
    setSavingContact(true);
    setContactError('');
    const outcome = await onRemoveContact(id);
    setSavingContact(false);
    if (!outcome.ok) {
      setContactError(outcome.error || t.contactRemoveError);
    }
  }

  return (
    <scroll-view className="dht-scroll" scroll-orientation="vertical">
      <view className="dht-scroll-inner">
        <view className="dht-card">
          <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            ⚙ {t.settingsTitle}
          </text>
          <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.settingsOverviewHint}
          </text>
        </view>

        {/* Personal & Body Profile Section */}
        <CollapsibleSection
          title={t.profileSection}
          subtitle={displayName}
          glyph="👤"
          isRtl={isRtl}
        >
        <view className="dht-card-soft-green" style={{ marginTop: '10px' }}>
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: '12px' }}
          >
            <view
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '48px',
                height: '48px',
                borderRadius: '24px',
                backgroundColor: '#15803D',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <text style={{ color: '#FFFFFF', fontSize: '20px', fontWeight: '700' }}>
                {initial}
              </text>
            </view>
            <view className="dht-flex-text-col">
              <text
                className="dht-card-title"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {displayName}
              </text>
              {secondaryName ? (
                <text
                  className="dht-muted"
                  style={{ textAlign: isRtl ? 'right' : 'left', fontWeight: '600' }}
                >
                  {secondaryName}
                </text>
              ) : null}
              <text
                className="dht-muted"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.connectedHospitalBadge} • {profile.conditions.length}{' '}
                {t.conditionsCountSuffix}
              </text>
              {profile.email || profile.mrn ? (
                <text
                  className="dht-muted"
                  style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '2px' }}
                >
                  {[profile.mrn, profile.email].filter(Boolean).join(' • ')}
                </text>
              ) : null}
            </view>
          </view>

          {/* Body Metrics & Live BMI 2x2 Grid */}
          <view
            className="dht-grid-row"
            style={{ marginTop: '14px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.weightLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {profile.weight} {t.kgUnit}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.heightLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {profile.height} {t.cmUnit}
              </text>
            </view>
          </view>

          <view
            className="dht-grid-row"
            style={{ marginBottom: '10px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.ageLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {profile.age} {t.yearsSuffix}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.bmiLabel}
              </text>
              <text
                className="dht-mini-stat-val"
                style={{
                  textAlign: isRtl ? 'right' : 'left',
                  color:
                    summaryBmi?.categoryKey === 'normal'
                      ? '#15803D'
                      : summaryBmi
                        ? '#B45309'
                        : '#0F172A',
                }}
              >
                {summaryBmi
                  ? `${summaryBmi.text} • ${t.bmiCategories[summaryBmi.categoryKey]}`
                  : '--'}
              </text>
            </view>
          </view>

          {/* Clinical & Personal Metadata Summary */}
          <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
            <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.genderLabel}:{' '}
              {profile.gender
                ? profile.gender === 'male'
                  ? t.genderMale
                  : t.genderFemale
                : t.notSetLabel}{' '}
              • {t.bloodTypeLabel}: {profile.bloodType || t.notSetLabel} • {t.cityLabel}:{' '}
              {profile.city || t.notSetLabel}
            </text>
            {profile.phone || profile.whatsapp || profile.insuranceProvider ? (
              <text
                className="dht-muted"
                style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '3px' }}
              >
                {[
                  profile.phone ? `📞 ${profile.phone}` : '',
                  profile.whatsapp && profile.whatsapp !== profile.phone
                    ? `💬 ${profile.whatsapp}`
                    : '',
                  profile.insuranceProvider ? `🛡 ${profile.insuranceProvider}` : '',
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </text>
            ) : null}
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '3px' }}
            >
              {profile.idType ? t.idTypes[profile.idType] : t.nationalIdOrIqamaLabel}:{' '}
              {profile.nationalId || t.notSetLabel}
            </text>
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '3px' }}
            >
              {t.activityLevelLabel}:{' '}
              {profile.activityLevel ? t.activityLevels[profile.activityLevel] : t.notSetLabel}
            </text>
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '3px' }}
            >
              {t.selectConditions}: {formattedConditions}
            </text>
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '3px' }}
            >
              {t.allergiesLabel}:{' '}
              {profile.allergies && profile.allergies.length > 0
                ? profile.allergies.join(isRtl ? '، ' : ', ')
                : t.noneLabel}
            </text>
          </view>

          {!editingProfile && profileSuccess ? (
            <view
              className="dht-card"
              style={{ marginTop: '10px', marginBottom: '0px', padding: '10px 12px', borderColor: '#86EFAC' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ✓ {profileSuccess}
              </text>
            </view>
          ) : null}

          {!editingProfile ? (
            <view
              className="dht-btn-outline"
              style={{ marginTop: '12px' }}
              bindtap={openProfileEditor}
            >
              <text className="dht-btn-outline-text">✎ {t.editProfileBtn}</text>
            </view>
          ) : null}
        </view>

        {/* Inline Edit Profile Form */}
        {editingProfile ? (
          <view className="dht-card">
            <text
              className="dht-card-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '10px' }}
            >
              {t.editProfileBtn}
            </text>

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.fullNameLabel}
            </text>
            <input
              key={`prof-name-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value={draftName}
              placeholder={t.fullNamePlaceholder}
              bindinput={(e) => {
                setDraftName(e.detail.value);
                setProfileError('');
              }}
            />

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.arabicNameLabel}
            </text>
            <input
              key={`prof-namear-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: 'right' }}
              default-value={draftNameAr}
              placeholder={t.arabicNamePlaceholder}
              bindinput={(e) => setDraftNameAr(e.detail.value)}
            />

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.phoneEditLabel}
            </text>
            <input
              key={`prof-phone-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: 'left' }}
              type="tel"
              default-value={draftPhone}
              placeholder={t.phonePlaceholder}
              bindinput={(e) => {
                setDraftPhone(e.detail.value);
                setProfileError('');
              }}
            />

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.whatsappLabel}
            </text>
            <input
              key={`prof-wa-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: 'left' }}
              type="tel"
              default-value={draftWhatsapp}
              placeholder={t.phonePlaceholder}
              bindinput={(e) => {
                setDraftWhatsapp(e.detail.value);
                setProfileError('');
              }}
            />

            {/* ID Type & National ID / Iqama Number */}
            <text
              className="dht-settings-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              {t.idTypeLabel}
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
                const active = draftIdType === kind;
                return (
                  <view
                    key={kind}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    bindtap={() => {
                      setDraftIdType(kind);
                      setProfileError('');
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
              key={`prof-nid-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: 'left' }}
              type="number"
              default-value={draftNationalId}
              placeholder={draftIdType === 'iqama' ? t.iqamaPlaceholder : t.nationalIdPlaceholder}
              bindinput={(e) => {
                setDraftNationalId(e.detail.value);
                setProfileError('');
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
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.ageLabel}
                </text>
                <input
                  key={`prof-age-${profileFormKey}`}
                  className="dht-input"
                  style={{ textAlign: 'center', marginBottom: '8px' }}
                  type="number"
                  default-value={draftAgeText}
                  bindinput={(e) => {
                    setDraftAgeText(e.detail.value);
                    setProfileError('');
                  }}
                />
              </view>
              <view className="dht-field-col-third">
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.weightLabel}
                </text>
                <input
                  key={`prof-weight-${profileFormKey}`}
                  className="dht-input"
                  style={{ textAlign: 'center', marginBottom: '8px' }}
                  type="number"
                  default-value={draftWeightText}
                  bindinput={(e) => {
                    setDraftWeightText(e.detail.value);
                    setProfileError('');
                  }}
                />
              </view>
              <view className="dht-field-col-third">
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.heightLabel}
                </text>
                <input
                  key={`prof-height-${profileFormKey}`}
                  className="dht-input"
                  style={{ textAlign: 'center', marginBottom: '8px' }}
                  type="number"
                  default-value={draftHeightText}
                  bindinput={(e) => {
                    setDraftHeightText(e.detail.value);
                    setProfileError('');
                  }}
                />
              </view>
            </view>

            {/* Live BMI Preview */}
            <view
              className="dht-card-soft-green"
              style={{ padding: '10px 12px', marginBottom: '12px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.bmiLabel}:{' '}
                {draftBmi
                  ? `${draftBmi.text} (${t.bmiCategories[draftBmi.categoryKey]})`
                  : '--'}
              </text>
            </view>

            {/* Gender Pills */}
            <text
              className="dht-settings-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              {t.genderLabel}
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
                const active = draftGender === g;
                return (
                  <view
                    key={g}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    bindtap={() => setDraftGender((prev) => (prev === g ? undefined : g))}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {active ? '✓ ' : ''}
                      {g === 'male' ? t.genderMale : t.genderFemale}
                    </text>
                  </view>
                );
              })}
            </view>

            {/* Blood Type Pills */}
            <text
              className="dht-settings-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              {t.bloodTypeLabel}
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
                const active = draftBloodType === bt;
                return (
                  <view
                    key={bt}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    bindtap={() => setDraftBloodType((prev) => (prev === bt ? '' : bt))}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {bt}
                    </text>
                  </view>
                );
              })}
            </view>

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.cityLabel}
            </text>
            <input
              key={`prof-city-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value={draftCity}
              placeholder={t.cityPlaceholder}
              bindinput={(e) => setDraftCity(e.detail.value)}
            />

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.insuranceLabel}
            </text>
            <input
              key={`prof-ins-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value={draftInsurance}
              placeholder={t.insurancePlaceholder}
              bindinput={(e) => setDraftInsurance(e.detail.value)}
            />

            {/* Daily Activity Level Pills */}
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
                const active = draftActivityLevel === lvl;
                return (
                  <view
                    key={lvl}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    bindtap={() => {
                      setDraftActivityLevel(lvl);
                      setProfileError('');
                    }}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {active ? '✓ ' : ''}
                      {t.activityLevels[lvl]}
                    </text>
                  </view>
                );
              })}
            </view>

            {/* Chronic Conditions */}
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
                const active = draftConditions.includes(item.id);
                return (
                  <view
                    key={item.id}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    bindtap={() => toggleDraftCondition(item.id)}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {active ? '✓ ' : ''}
                      {isRtl ? item.labelAr : item.labelEn}
                    </text>
                  </view>
                );
              })}
            </view>

            {/* Diabetes Type when Diabetes selected */}
            {draftConditions.includes('diabetes') ? (
              <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                <text
                  className="dht-settings-title"
                  style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
                >
                  {t.diabetesTypeLabel}
                </text>
                <view
                  className="dht-grid"
                  style={{
                    justifyContent: isRtl ? 'flex-end' : 'flex-start',
                    gap: '6px',
                    marginBottom: '8px',
                  }}
                >
                  {DIABETES_TYPES.map((dt) => {
                    const active = draftDiabetesType === dt;
                    return (
                      <view
                        key={dt}
                        className={active ? 'dht-pill-active' : 'dht-pill'}
                        bindtap={() =>
                          setDraftDiabetesType((prev) => (prev === dt ? undefined : dt))
                        }
                      >
                        <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                          {active ? '✓ ' : ''}
                          {t.diabetesTypes[dt]}
                        </text>
                      </view>
                    );
                  })}
                </view>
              </view>
            ) : null}

            <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.allergiesLabel}
            </text>
            <input
              key={`prof-allergies-${profileFormKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value={draftAllergiesText}
              placeholder={t.allergiesPlaceholder}
              bindinput={(e) => setDraftAllergiesText(e.detail.value)}
            />

            {profileError ? (
              <view
                className="dht-card-error"
                style={{ marginBottom: '10px', padding: '10px 12px' }}
              >
                <text
                  className="dht-muted"
                  style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ⚠ {profileError}
                </text>
              </view>
            ) : null}

            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginTop: '4px' }}
            >
              <view
                className="dht-btn-outline"
                style={{ width: '35%', marginTop: '0px', opacity: savingProfile ? 0.65 : 1 }}
                bindtap={cancelProfileEditor}
              >
                <text className="dht-btn-outline-text">{t.cancelEditBtn}</text>
              </view>
              <view
                className="dht-btn-dark"
                style={{ width: '62%', marginTop: '0px', opacity: savingProfile ? 0.65 : 1 }}
                bindtap={() => void handleSaveProfile()}
              >
                <text className="dht-btn-text">
                  {savingProfile ? t.savingProfileBtn : t.saveProfileBtn}
                </text>
              </view>
            </view>
          </view>
        ) : null}
        </CollapsibleSection>

        {/* Language Segmented Selector */}
        <CollapsibleSection
          title={t.languageSection}
          subtitle={lang === 'ar' ? 'العربية' : 'English'}
          glyph="🌐"
          isRtl={isRtl}
        >
        <view className="dht-card" style={{ marginBottom: '0px', marginTop: '10px' }}>
          <text
            className="dht-settings-title"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '10px' }}
          >
            {t.languageLabel}
          </text>
          <view
            className="m3-segmented"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <view
              className={lang === 'en' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => onSetLanguage('en')}
            >
              <text className={lang === 'en' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {lang === 'en' ? '✓ English' : 'English'}
              </text>
            </view>
            <view
              className={lang === 'ar' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => onSetLanguage('ar')}
            >
              <text className={lang === 'ar' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {lang === 'ar' ? '✓ العربية' : 'العربية'}
              </text>
            </view>
          </view>
        </view>
        </CollapsibleSection>

        {/* Family & Emergency Contacts (WhatsApp / email) */}
        <CollapsibleSection
          title={t.familySection}
          subtitle={`${emergencyContacts.length} ${t.familyContactCountSuffix ?? ''}`.trim()}
          glyph="👨‍👩‍👧"
          isRtl={isRtl}
        >
        <view className="dht-card" style={{ marginBottom: '0px', marginTop: '10px' }}>
          <text
            className="dht-muted"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '10px' }}
          >
            {t.familySubtitle}
          </text>

          {emergencyContacts.map((contact, idx) => (
            <view
              key={contact.id}
              style={{ display: 'flex', flexDirection: 'column', width: '100%' }}
            >
              {idx > 0 && <view className="dht-settings-divider" />}
              <view
                className="dht-settings-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
              >
                <IconBadge glyph="✆" bgColor="#DCFCE7" textColor="#15803D" />
                <view className="dht-flex-text-col">
                  <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                    {contact.name} ({contact.relation})
                  </text>
                  <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                    {[
                      contact.whatsapp || contact.phone,
                      contact.email,
                      t.whatsappReadyBadge,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </text>
                </view>
                <view
                  className="dht-pill"
                  style={{
                    flexShrink: 0,
                    marginBottom: '0px',
                    borderColor: '#FECACA',
                    backgroundColor: '#FEF2F2',
                  }}
                  bindtap={() => void removeContact(contact.id)}
                >
                  <text style={{ color: '#DC2626', fontSize: '11px', fontWeight: '700' }}>
                    {t.removeBtn}
                  </text>
                </view>
              </view>
            </view>
          ))}

          {contactError ? (
            <view
              className="dht-card-error"
              style={{ marginTop: '8px', marginBottom: '8px', padding: '10px 12px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ⚠ {contactError}
              </text>
            </view>
          ) : null}

          <view
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid #F1F5F9',
            }}
          >
            <input
              key={`cn-${formKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value=""
              placeholder={t.contactNamePlaceholder}
              bindinput={(e) => {
                setCName(e.detail.value);
                setContactError('');
              }}
            />
            <input
              key={`cr-${formKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value=""
              placeholder={t.contactRelationPlaceholder}
              bindinput={(e) => setCRelation(e.detail.value)}
            />
            <input
              key={`ce-${formKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              type="email"
              default-value=""
              placeholder={t.contactEmailPlaceholder}
              bindinput={(e) => {
                setCEmail(e.detail.value);
                setContactError('');
              }}
            />
            <input
              key={`cp-${formKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              type="tel"
              default-value=""
              placeholder={t.contactPhonePlaceholder}
              bindinput={(e) => {
                setCPhone(e.detail.value);
                setContactError('');
              }}
            />
            <view
              className="dht-btn-dark"
              style={{ marginTop: '2px', opacity: savingContact ? 0.65 : 1 }}
              bindtap={() => void submitContact()}
            >
              <text className="dht-btn-text">
                {savingContact ? t.addingContactBtn : t.addFamilyBtn}
              </text>
            </view>
          </view>
        </view>
        </CollapsibleSection>

        <SettingSection
          title={t.sectionHealthAi}
          items={HEALTH_AI_SETTINGS}
          lang={lang}
          features={features}
          checkInEnabled={checkInConfig.enabled}
          sleepWindow={`${checkInConfig.sleepStart}–${checkInConfig.sleepEnd}`}
          onToggle={onToggleFeature}
        />

        <SettingSection
          title={t.sectionSafetyAlerts}
          items={SAFETY_SETTINGS}
          lang={lang}
          features={features}
          checkInEnabled={checkInConfig.enabled}
          sleepWindow={`${checkInConfig.sleepStart}–${checkInConfig.sleepEnd}`}
          onToggle={onToggleFeature}
        />

        {/* Configurable Emergency Check-In & SOS Schedule */}
        <CollapsibleSection
          title={t.sosScheduleTitle}
          subtitle={`${t.periodChips[checkInConfig.intervalHours]} • ${checkInConfig.sleepStart}–${checkInConfig.sleepEnd}`}
          glyph="🆘"
          isRtl={isRtl}
        >
        <view className="dht-card" style={{ marginBottom: '12px', marginTop: '10px' }}>
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '8px' }}
          >
            <IconBadge glyph="🆘" bgColor="#FEE2E2" textColor="#DC2626" />
            <view className="dht-flex-text-col">
              <text
                className="dht-card-title"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.sosScheduleTitle}
              </text>
              <text
                className="dht-muted"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {sosMonitoringOn
                  ? `${t.periodChips[checkInConfig.intervalHours]} • ${checkInConfig.gracePeriodMinutes} ${t.graceMinSuffix}`
                  : t.sosMonitoringOffSub}
              </text>
            </view>
            <view
              className="dht-vital-status"
              style={{
                backgroundColor: sosMonitoringOn ? '#DCFCE7' : '#FEE2E2',
                padding: '4px 10px',
              }}
            >
              <text
                style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  color: sosMonitoringOn ? '#15803D' : '#DC2626',
                }}
              >
                ● {sosMonitoringOn ? t.statusOn : t.statusOff}
              </text>
            </view>
          </view>

          {/* Synchronized ON/OFF Switch Row */}
          <view
            className="dht-settings-row"
            style={{
              flexDirection: isRtl ? 'row-reverse' : 'row',
              paddingTop: '8px',
              paddingBottom: '10px',
              borderTop: '1px solid #F1F5F9',
              borderBottom: '1px solid #F1F5F9',
              marginBottom: '10px',
            }}
            bindtap={() => {
              setSosScheduleError('');
              setSosScheduleSuccess('');
              onToggleFeature('emergencyCheckin');
            }}
          >
            <view
              className="dht-flex-text-col"
              style={{
                marginLeft: isRtl ? '10px' : '0px',
                marginRight: isRtl ? '0px' : '10px',
              }}
            >
              <text
                className="dht-settings-title"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.sosMonitoringToggleLabel}
              </text>
              <text
                className="dht-settings-sub"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {sosMonitoringOn ? t.sosMonitoringOnSub : t.sosMonitoringOffSub}
              </text>
            </view>
            <MaterialSwitch checked={sosMonitoringOn} isRtl={isRtl} />
          </view>

          {!sosMonitoringOn ? (
            <view
              className="dht-card-warn"
              style={{ padding: '10px 12px', marginBottom: '10px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#92400E', fontWeight: '600', textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.sosOffHint}
              </text>
            </view>
          ) : null}

          {/* Check-In Period Pill Chips */}
          <text
            className="dht-settings-title"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
          >
            {t.checkInPeriodLabel}
          </text>
          <view
            className="dht-grid"
            style={{
              justifyContent: isRtl ? 'flex-end' : 'flex-start',
              gap: '6px',
              marginBottom: '8px',
            }}
          >
            {CHECKIN_PERIOD_HOURS.map((hrs) => {
              const active = draftIntervalHours === hrs;
              return (
                <view
                  key={hrs}
                  className={active ? 'dht-pill-active' : 'dht-pill'}
                  style={{ marginBottom: '4px' }}
                  bindtap={() => {
                    setDraftIntervalHours(hrs);
                    setSosScheduleError('');
                    setSosScheduleSuccess('');
                  }}
                >
                  <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                    {active ? '✓ ' : ''}
                    {t.periodChips[hrs]}
                  </text>
                </view>
              );
            })}
          </view>

          {/* Response Grace Window Pill Chips */}
          <text
            className="dht-settings-title"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
          >
            {t.graceWindowLabel}
          </text>
          <view
            className="dht-grid"
            style={{
              justifyContent: isRtl ? 'flex-end' : 'flex-start',
              gap: '6px',
              marginBottom: '8px',
            }}
          >
            {GRACE_PERIOD_MINUTES.map((mins) => {
              const active = draftGraceMinutes === mins;
              return (
                <view
                  key={mins}
                  className={active ? 'dht-pill-active' : 'dht-pill'}
                  style={{ marginBottom: '4px' }}
                  bindtap={() => {
                    setDraftGraceMinutes(mins);
                    setSosScheduleError('');
                    setSosScheduleSuccess('');
                  }}
                >
                  <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                    {active ? '✓ ' : ''}
                    {t.graceChips[mins]}
                  </text>
                </view>
              );
            })}
          </view>

          {/* Alert Targets on Missed Check-In */}
          <text
            className="dht-settings-title"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
          >
            {t.missedEscalationLabel}
          </text>
          <view
            className="dht-grid"
            style={{
              justifyContent: isRtl ? 'flex-end' : 'flex-start',
              gap: '6px',
              marginBottom: '10px',
            }}
          >
            <view
              className={draftNotifyFamily ? 'dht-pill-active' : 'dht-pill'}
              style={{ marginBottom: '4px' }}
              bindtap={() => {
                setDraftNotifyFamily((v) => !v);
                setSosScheduleError('');
                setSosScheduleSuccess('');
              }}
            >
              <text className={draftNotifyFamily ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {draftNotifyFamily ? '✓ ' : ''}
                {t.notifyFamilyMissedPill}
              </text>
            </view>
            <view
              className={draftNotifyHospital ? 'dht-pill-active' : 'dht-pill'}
              style={{ marginBottom: '4px' }}
              bindtap={() => {
                setDraftNotifyHospital((v) => !v);
                setSosScheduleError('');
                setSosScheduleSuccess('');
              }}
            >
              <text className={draftNotifyHospital ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {draftNotifyHospital ? '✓ ' : ''}
                {t.notifyHospitalMissedPill}
              </text>
            </view>
            <view
              className={draftWhatsappAlert ? 'dht-pill-active' : 'dht-pill'}
              style={{ marginBottom: '4px' }}
              bindtap={() => {
                setDraftWhatsappAlert((v) => !v);
                setSosScheduleError('');
                setSosScheduleSuccess('');
              }}
            >
              <text className={draftWhatsappAlert ? 'dht-pill-text-active' : 'dht-pill-text'}>
                {draftWhatsappAlert ? '✓ ' : ''}
                {t.whatsappMissedPill}
              </text>
            </view>
          </view>

          {sosScheduleError ? (
            <view
              className="dht-card-error"
              style={{ padding: '10px 12px', marginBottom: '10px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ⚠ {sosScheduleError}
              </text>
            </view>
          ) : null}

          {sosScheduleSuccess ? (
            <view
              className="dht-card-soft-green"
              style={{ padding: '10px 12px', marginBottom: '10px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ✓ {sosScheduleSuccess}
              </text>
            </view>
          ) : null}

          <view
            className="dht-btn-dark"
            style={{ marginTop: '2px', opacity: savingSosSchedule ? 0.65 : 1 }}
            bindtap={() => void handleSaveSosSchedule()}
          >
            <text className="dht-btn-text">
              {savingSosSchedule ? t.savingSosScheduleBtn : t.saveSosScheduleBtn}
            </text>
          </view>
        </view>

        {/* Active Sleep Routine Summary */}
        <view className="dht-card-soft-green">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <IconBadge glyph="☾" bgColor="#E0E7FF" textColor="#4338CA" />
            <view className="dht-flex-text-col">
              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.sleepRoutineSummaryTitle}
              </text>
              <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.sleepPresets[checkInConfig.sleepRoutinePreset ?? 'standard']} •{' '}
                {checkInConfig.sleepStart}–{checkInConfig.sleepEnd}
                {checkInConfig.targetSleepHours !== undefined
                  ? ` (${checkInConfig.targetSleepHours.toFixed(1)} ${t.hrsUnit})`
                  : ''}
              </text>
              <text
                className="dht-muted"
                style={{
                  color: checkInConfig.sleepAware ? '#15803D' : '#64748B',
                  fontWeight: '600',
                  marginTop: '2px',
                  textAlign: isRtl ? 'right' : 'left',
                }}
              >
                {checkInConfig.sleepAware ? `✓ ${t.sleepProtectionOn}` : t.sleepProtectionOff}
                {currentlySleeping ? ` • 😴 ${t.sleepingNowBadge}` : ''}
              </text>
            </view>
            <view className="dht-pill-compact" bindtap={onOpenSleepRoutine}>
              <text className="dht-pill-text-active">{t.customizeSleepBtn}</text>
            </view>
          </view>
        </view>
        </CollapsibleSection>

        <SettingSection
          title={t.sectionLifestyle}
          items={LIFESTYLE_SETTINGS}
          lang={lang}
          features={features}
          checkInEnabled={checkInConfig.enabled}
          sleepWindow={`${checkInConfig.sleepStart}–${checkInConfig.sleepEnd}`}
          onToggle={onToggleFeature}
        />

        {/* Account Security / Change Password */}
        <CollapsibleSection title={t.securitySection} glyph="🔐" isRtl={isRtl}>
        <view className="dht-card" style={{ marginBottom: '0px', marginTop: '10px' }}>
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '12px' }}
          >
            <IconBadge glyph="🔐" bgColor="#DCFCE7" textColor="#15803D" />
            <view className="dht-flex-text-col">
              <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.changePasswordTitle}
              </text>
            </view>
          </view>

          <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.currentPasswordLabel}
          </text>
          <input
            key={`pw-cur-${pwFormKey}`}
            className="dht-input"
            style={{ textAlign: isRtl ? 'right' : 'left' }}
            type="password"
            default-value=""
            placeholder={t.currentPasswordPlaceholder}
            bindinput={(e) => {
              setCurrentPassword(e.detail.value);
              setPwError('');
              setPwSuccess('');
            }}
          />

          <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.newPasswordLabel}
          </text>
          <input
            key={`pw-new-${pwFormKey}`}
            className="dht-input"
            style={{ textAlign: isRtl ? 'right' : 'left' }}
            type="password"
            default-value=""
            placeholder={t.newPasswordPlaceholder}
            bindinput={(e) => {
              setNewPassword(e.detail.value);
              setPwError('');
              setPwSuccess('');
            }}
          />

          <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.confirmPasswordLabel}
          </text>
          <input
            key={`pw-cfm-${pwFormKey}`}
            className="dht-input"
            style={{ textAlign: isRtl ? 'right' : 'left' }}
            type="password"
            default-value=""
            placeholder={t.confirmPasswordPlaceholder}
            bindinput={(e) => {
              setConfirmPassword(e.detail.value);
              setPwError('');
              setPwSuccess('');
            }}
          />

          {pwError ? (
            <view
              className="dht-card-error"
              style={{ marginBottom: '10px', padding: '10px 12px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ⚠ {pwError}
              </text>
            </view>
          ) : null}

          {pwSuccess ? (
            <view
              className="dht-card-soft-green"
              style={{ marginBottom: '10px', padding: '10px 12px' }}
            >
              <text
                className="dht-muted"
                style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
              >
                ✓ {pwSuccess}
              </text>
            </view>
          ) : null}

          <view
            className="dht-btn-dark"
            style={{ marginTop: '2px', opacity: savingPassword ? 0.65 : 1 }}
            bindtap={() => void handleSubmitPassword()}
          >
            <text className="dht-btn-text">
              {savingPassword ? t.updatingPasswordBtn : t.updatePasswordBtn}
            </text>
          </view>
        </view>
        </CollapsibleSection>

        {/* Sign Out */}
        <view
          className="dht-btn-danger-outline"
          style={{ marginTop: '6px', marginBottom: '8px' }}
          bindtap={onSignOut}
        >
          <text
            className="dht-btn-outline-text"
            style={{ color: '#DC2626' }}
          >
            {t.signOutBtn}
          </text>
        </view>
      </view>
    </scroll-view>
  );
}
