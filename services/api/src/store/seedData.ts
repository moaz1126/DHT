import type {
  ActivityLevel,
  AlertLevel,
  AlertTriggerSource,
  Condition,
  DailyPrediction,
  ExerciseSession,
  ExerciseType,
  FastingStatus,
  HealthReading,
  MealType,
  NationalIdType,
  SleepSession,
} from '@dht/types';
import { hashPassword } from '../services/authService';
import { inferNationalIdType } from '../services/profileHelpers';
import { defaultCheckInConfig, defaultFeatureToggles, getStore, type SqliteStore } from './sqliteStore';

interface DemoExerciseSpec {
  type: ExerciseType;
  title: string;
  durationMinutes: number;
  caloriesBurned: number;
  distanceKm?: number;
  steps?: number;
  avgBpm?: number;
  daysWithSession: number[];
}

interface DemoCustomerSpec {
  id: string;
  email: string;
  password: string;
  name: string;
  nameAr: string;
  phone: string;
  whatsapp: string;
  mrn: string;
  nationalId: string;
  idType?: NationalIdType;
  gender: 'male' | 'female';
  dateOfBirth: string;
  bloodType: string;
  city: string;
  age: number;
  weight: number;
  height: number;
  activityLevel: ActivityLevel;
  conditions: Condition[];
  diabetesType?: 'type_1' | 'type_2' | 'gestational' | 'prediabetes';
  allergies: string[];
  insuranceProvider: string;
  physicianId: string;
  medications: {
    id: string;
    name: string;
    dosage: string;
    frequency: 'once_daily' | 'twice_daily' | 'three_times_daily' | 'as_needed';
    timings: string[];
  }[];
  emergencyContacts: {
    id: string;
    name: string;
    relation: string;
    phone: string;
    whatsapp: string;
    notifyOn: AlertLevel[];
  }[];
  ramadan: {
    enabled: boolean;
    recommended: boolean;
    reason: string;
    reasonAr: string;
    precautions: string[];
    precautionsAr: string[];
  };
  extApp?: string;
  reading: {
    bpSystolic: number;
    bpDiastolic: number;
    bpm: number;
    restingBpm: number;
    glucoseMgDl?: number;
    spo2: number;
    steps: number;
    activeMinutes: number;
    caloriesFactor: number;
    basalCalories: number;
    strideKmFactor: number;
    fastingStatus: FastingStatus;
    exercise: DemoExerciseSpec;
  };
  bpDriftPerDay: number;
  glucoseDriftPerDay: number;
  sleepMin: number;
  sleepEff: number;
  sleepScore: number;
  risk: number;
  score: number;
  phase: 'baseline_gemini' | 'personalized_lstm';
  days: number;
  narrative: string;
  narrativeAr: string;
  actions: string[];
  actionsAr: string[];
  food: {
    mealType: MealType;
    calories: number;
    carbs: number;
    sodium: number;
    sugar: number;
    fat: number;
    item: string;
    aiImpactNote: string;
    aiImpactNoteAr: string;
  };
  alert?: {
    id: string;
    level: AlertLevel;
    type: 'reading_anomaly' | 'missed_checkin' | 'prediction' | 'emergency' | 'ramadan_risk';
    triggerSource?: AlertTriggerSource;
    message: string;
    messageAr: string;
  };
  note?: {
    id: string;
    authorId: string;
    authorName: string;
    text: string;
  };
}

const DEMO_NON_DELIVERABLE_PHONE = '+00000000000';

const DEMO_CUSTOMERS: DemoCustomerSpec[] = [
  {
    id: 'p-101',
    email: 'patient1@example.invalid',
    password: 'Patient2026!',
    name: 'Ahmed Al-Mansoor',
    nameAr: 'أحمد المنصور',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p101',
    nationalId: 'DEMO-ID-p101',
    gender: 'male',
    dateOfBirth: '1964-03-14',
    bloodType: 'O+',
    city: 'Riyadh',
    age: 62,
    weight: 86,
    height: 175,
    activityLevel: 'low',
    conditions: ['hypertension', 'heart_disease'],
    allergies: ['Penicillin', 'Sulfa drugs'],
    insuranceProvider: 'Bupa Arabia Gold',
    physicianId: 'staff-1',
    medications: [
      {
        id: 'm-101a',
        name: 'Lisinopril',
        dosage: '20mg',
        frequency: 'once_daily',
        timings: ['08:00'],
      },
      {
        id: 'm-101b',
        name: 'Furosemide',
        dosage: '40mg',
        frequency: 'once_daily',
        timings: ['09:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-101a',
        name: 'Noura Al-Mansoor',
        relation: 'Wife',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['high', 'critical', 'emergency'],
      },
      {
        id: 'ec-101b',
        name: 'Khalid Al-Mansoor',
        relation: 'Son',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: true,
      recommended: false,
      reason: 'Stage 2 hypertension and diuretic schedule increase fasting dehydration risk.',
      reasonAr:
        'ارتفاع ضغط الدم من المرحلة الثانية وتناول مدرات البول يزيدان من خطر الجفاف أثناء الصيام.',
      precautions: [
        'Avoid prolonged daytime fluid restriction while on Furosemide.',
        'Consult Dr. Nadia Kareem before resuming fasting.',
      ],
      precautionsAr: [
        'تجنّب الامتناع الطويل عن السوائل نهاراً أثناء تناول دواء فوروسيميد.',
        'استشر د. نادية كريم قبل استئناف الصيام.',
      ],
    },
    extApp: 'MyFitnessPal (Health Connect)',
    reading: {
      bpSystolic: 164,
      bpDiastolic: 98,
      bpm: 94,
      restingBpm: 92,
      spo2: 95,
      steps: 2150,
      activeMinutes: 16,
      caloriesFactor: 0.048,
      basalCalories: 1780,
      strideKmFactor: 0.00072,
      fastingStatus: 'ramadan_fasting',
      exercise: {
        type: 'walking',
        title: 'Light Evening Walk',
        durationMinutes: 15,
        caloriesBurned: 55,
        distanceKm: 0.9,
        steps: 1150,
        avgBpm: 98,
        daysWithSession: [0, 2, 4],
      },
    },
    bpDriftPerDay: 4,
    glucoseDriftPerDay: 0,
    sleepMin: 260,
    sleepEff: 68,
    sleepScore: 52,
    risk: 0.84,
    score: 16,
    phase: 'personalized_lstm',
    days: 19,
    narrative:
      '19-day personal LSTM detects a strong upward BP + resting BPM trajectory triggered by 4.3h fragmented sleep and high-sodium Suhoor.',
    narrativeAr:
      'رصد نموذج التعلّم الشخصي (19 يوماً) ارتفاعاً ملحوظاً في ضغط الدم ونبض الراحة نتيجة نوم متقطع لمدة 4.3 ساعة ووجبة سحور عالية الصوديوم.',
    actions: [
      'Schedule physician tele-check today',
      'Advise against fasting tomorrow until BP stabilizes <140/90',
    ],
    actionsAr: [
      'جدولة استشارة طبية عن بُعد مع الطبيب اليوم',
      'تأجيل الصيام غداً حتى يستقر ضغط الدم دون 140/90 ملم زئبق',
    ],
    food: {
      mealType: 'suhoor',
      calories: 780,
      carbs: 82,
      sodium: 1350,
      sugar: 14,
      fat: 22,
      item: 'Kabsa leftovers & pickled labneh',
      aiImpactNote:
        'High sodium load (1350 mg) at Suhoor likely contributed to morning systolic BP spike.',
      aiImpactNoteAr:
        'ارتفاع الصوديوم (1350 ملغ) في السحور ساهم على الأرجح في ارتفاع الضغط الانقباضي صباحاً.',
    },
    alert: {
      id: 'al-101',
      level: 'critical',
      type: 'prediction',
      triggerSource: 'clinical_ai',
      message:
        'Ahmed Al-Mansoor: Sustained BP elevation (164/98 mmHg) with resting HR 92 bpm and 4.3h fragmented sleep.',
      messageAr:
        'أحمد المنصور: ارتفاع مستمر في ضغط الدم (164/98) مع تسارع نبض الراحة وقلة النوم.',
    },
    note: {
      id: 'note-101',
      authorId: 'staff-1',
      authorName: 'Dr. Nadia Kareem',
      text: 'Advised suspending fasting until systolic BP stabilizes below 140 mmHg; reduced dietary sodium reviewed with wife.',
    },
  },
  {
    id: 'p-102',
    email: 'patient2@example.invalid',
    password: 'Patient2026!',
    name: 'Fatima Al-Zahra',
    nameAr: 'فاطمة الزهراء',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p102',
    nationalId: 'DEMO-ID-p102',
    gender: 'female',
    dateOfBirth: '1977-08-22',
    bloodType: 'A+',
    city: 'Jeddah',
    age: 49,
    weight: 71,
    height: 162,
    activityLevel: 'moderate',
    conditions: ['diabetes', 'hypertension'],
    diabetesType: 'type_2',
    allergies: ['None known'],
    insuranceProvider: 'Tawuniya VIP',
    physicianId: 'staff-2',
    medications: [
      {
        id: 'm-102a',
        name: 'Metformin XR',
        dosage: '1000mg',
        frequency: 'twice_daily',
        timings: ['04:15', '18:50'],
      },
      {
        id: 'm-102b',
        name: 'Amlodipine',
        dosage: '5mg',
        frequency: 'once_daily',
        timings: ['19:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-102a',
        name: 'Tariq Al-Ghamdi',
        relation: 'Husband',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['high', 'critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: true,
      recommended: true,
      reason:
        'Type 2 diabetes well-managed on adjusted Metformin; watch mid-afternoon glucose dips.',
      reasonAr:
        'السكري من النوع الثاني مضبوط مع تعديل جرعات الميتفورمين؛ يُنصح بمراقبة هبوط السكر عصراً.',
      precautions: [
        'Check capillary glucose at 15:00 daily.',
        'Break fast immediately if glucose drops below 70 mg/dL.',
      ],
      precautionsAr: [
        'قياس سكر الدم يومياً عند الساعة 15:00 عصراً.',
        'الإفطار فوراً إذا انخفض سكر الدم عن 70 ملغ/ديسيلتر.',
      ],
    },
    extApp: 'Samsung Health (Health Connect)',
    reading: {
      bpSystolic: 132,
      bpDiastolic: 82,
      bpm: 78,
      restingBpm: 74,
      glucoseMgDl: 76,
      spo2: 98,
      steps: 4900,
      activeMinutes: 32,
      caloriesFactor: 0.044,
      basalCalories: 1520,
      strideKmFactor: 0.0007,
      fastingStatus: 'ramadan_fasting',
      exercise: {
        type: 'walking',
        title: 'Post-Iftar Neighborhood Walk',
        durationMinutes: 25,
        caloriesBurned: 105,
        distanceKm: 1.8,
        steps: 2400,
        avgBpm: 96,
        daysWithSession: [0, 2, 5],
      },
    },
    bpDriftPerDay: 1,
    glucoseDriftPerDay: -3,
    sleepMin: 390,
    sleepEff: 84,
    sleepScore: 78,
    risk: 0.65,
    score: 35,
    phase: 'personalized_lstm',
    days: 15,
    narrative:
      'Pre-Iftar glucose drifted down to 76 mg/dL (Ramadan borderline hypoglycemia threshold <80 mg/dL).',
    narrativeAr:
      'انخفض سكر الدم قبل الإفطار إلى 76 ملغ/ديسيلتر، وهو قريب من عتبة هبوط السكر أثناء الصيام (أقل من 80 ملغ/ديسيلتر).',
    actions: [
      'Advise complex carbs + protein at Suhoor',
      'Set extra 15:00 glucose check alert',
    ],
    actionsAr: [
      'التركيز على الكربوهيدرات المعقدة والبروتين في وجبة السحور',
      'تفعيل تنبيه إضافي لفحص السكر عند الساعة 15:00 عصراً',
    ],
    food: {
      mealType: 'iftar',
      calories: 610,
      carbs: 68,
      sodium: 640,
      sugar: 26,
      fat: 15,
      item: 'Dates, lentil soup & grilled chicken',
      aiImpactNote:
        'Balanced post-fasting Iftar meal with moderate glycemic load; pair dates with protein.',
      aiImpactNoteAr:
        'وجبة إفطار متوازنة بحمل سكري معتدل؛ يُفضل موازنة التمر مع البروتين لتفادي تذبذب السكر.',
    },
    alert: {
      id: 'al-102',
      level: 'high',
      type: 'ramadan_risk',
      triggerSource: 'clinical_ai',
      message:
        'Fatima Al-Zahra: Pre-Iftar glucose drifted to 76 mg/dL during Ramadan fast.',
      messageAr:
        'فاطمة الزهراء: انخفاض السكر قبل الإفطار إلى 76 ملغ/ديسيلتر أثناء الصيام.',
    },
    note: {
      id: 'note-102',
      authorId: 'staff-2',
      authorName: 'Dr. Tariq Al-Otaibi',
      text: 'Shifted Metformin XR evening dose to Iftar and recommended slow-release oats at Suhoor.',
    },
  },
  {
    id: 'p-103',
    email: 'patient3@example.invalid',
    password: 'Patient2026!',
    name: 'Omar Al-Harbi',
    nameAr: 'عمر الحربي',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p103',
    nationalId: 'DEMO-ID-p103',
    gender: 'male',
    dateOfBirth: '1988-01-09',
    bloodType: 'B+',
    city: 'Riyadh',
    age: 38,
    weight: 79,
    height: 179,
    activityLevel: 'high',
    conditions: ['diabetes'],
    diabetesType: 'type_2',
    allergies: ['Latex'],
    insuranceProvider: 'MedGulf Care',
    physicianId: 'staff-2',
    medications: [
      {
        id: 'm-103a',
        name: 'Metformin',
        dosage: '500mg',
        frequency: 'once_daily',
        timings: ['08:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-103a',
        name: 'Reem Al-Harbi',
        relation: 'Sister',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: false,
      recommended: true,
      reason: 'Glycemic stability supports safe fasting if enrolled in Ramadan mode.',
      reasonAr: 'استقرار سكر الدم يدعم إمكانية الصيام بأمان عند تفعيل وضع رمضان.',
      precautions: ['Maintain 2L hydration between Iftar and Suhoor.'],
      precautionsAr: ['الحفاظ على شرب لترين من الماء بين الإفطار والسحور.'],
    },
    reading: {
      bpSystolic: 118,
      bpDiastolic: 76,
      bpm: 66,
      restingBpm: 62,
      glucoseMgDl: 104,
      spo2: 99,
      steps: 8420,
      activeMinutes: 54,
      caloriesFactor: 0.052,
      basalCalories: 1760,
      strideKmFactor: 0.00076,
      fastingStatus: 'fasting',
      exercise: {
        type: 'running',
        title: 'Morning Zone-2 Jog',
        durationMinutes: 35,
        caloriesBurned: 290,
        distanceKm: 4.4,
        steps: 4800,
        avgBpm: 132,
        daysWithSession: [0, 1, 3, 5],
      },
    },
    bpDriftPerDay: 0,
    glucoseDriftPerDay: -1,
    sleepMin: 460,
    sleepEff: 92,
    sleepScore: 91,
    risk: 0.18,
    score: 82,
    phase: 'baseline_gemini',
    days: 9,
    narrative:
      'Day 9/14 baseline tracking: excellent glycemic control, 7.7h restorative sleep, and 8,420 daily steps.',
    narrativeAr:
      'اليوم 9 من 14 في مرحلة التأسيس: تحكم ممتاز في سكر الدم مع 7.7 ساعة نوم مريح و8,420 خطوة يومياً.',
    actions: ['Continue Health Connect sync for 5 more days to unlock personal LSTM model'],
    actionsAr: ['مواصلة مزامنة Health Connect لمدة 5 أيام إضافية لتفعيل النموذج الشخصي'],
    food: {
      mealType: 'lunch',
      calories: 490,
      carbs: 42,
      sodium: 410,
      sugar: 5,
      fat: 12,
      item: 'Grilled salmon with quinoa & greens',
      aiImpactNote:
        'Low-sodium, fiber-rich meal supports post-meal glucose stability and vascular health.',
      aiImpactNoteAr:
        'وجبة غنية بالألياف ومنخفضة الصوديوم تدعم استقرار سكر الدم وصحة الأوعية الدموية.',
    },
  },
  {
    id: 'p-104',
    email: 'patient4@example.invalid',
    password: 'Patient2026!',
    name: 'Salma Al-Qahtani',
    nameAr: 'سلمى القحطاني',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p104',
    nationalId: 'DEMO-ID-p104',
    gender: 'female',
    dateOfBirth: '1959-11-03',
    bloodType: 'AB+',
    city: 'Riyadh',
    age: 67,
    weight: 74,
    height: 158,
    activityLevel: 'low',
    conditions: ['heart_disease', 'hypertension', 'diabetes'],
    diabetesType: 'type_2',
    allergies: ['Aspirin sensitivity'],
    insuranceProvider: 'Bupa Arabia VIP',
    physicianId: 'staff-1',
    medications: [
      {
        id: 'm-104a',
        name: 'Carvedilol',
        dosage: '12.5mg',
        frequency: 'twice_daily',
        timings: ['07:00', '19:00'],
      },
      {
        id: 'm-104b',
        name: 'Empagliflozin',
        dosage: '10mg',
        frequency: 'once_daily',
        timings: ['08:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-104a',
        name: 'Fahad Al-Qahtani',
        relation: 'Son',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['high', 'critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: true,
      recommended: false,
      reason:
        'Combined heart disease, SGLT2 inhibitor therapy, and nocturnal hypoxemia make fasting high-risk.',
      reasonAr:
        'اجتماع أمراض القلب وعلاج مثبطات SGLT2 وانخفاض الأكسجين الليلي يجعل الصيام عالي الخطورة.',
      precautions: ['Do not fast; maintain strict fluid balance and morning weight checks.'],
      precautionsAr: [
        'عدم الصيام مع الالتزام بتوازن السوائل وقياس الوزن صباحاً يومياً.',
      ],
    },
    extApp: 'Cronometer (Health Connect)',
    reading: {
      bpSystolic: 172,
      bpDiastolic: 102,
      bpm: 104,
      restingBpm: 98,
      glucoseMgDl: 214,
      spo2: 91,
      steps: 1120,
      activeMinutes: 10,
      caloriesFactor: 0.042,
      basalCalories: 1440,
      strideKmFactor: 0.00066,
      fastingStatus: 'not_fasting',
      exercise: {
        type: 'yoga',
        title: 'Gentle Seated Mobility',
        durationMinutes: 10,
        caloriesBurned: 24,
        avgBpm: 88,
        daysWithSession: [3],
      },
    },
    bpDriftPerDay: 5,
    glucoseDriftPerDay: 9,
    sleepMin: 225,
    sleepEff: 62,
    sleepScore: 44,
    risk: 0.89,
    score: 11,
    phase: 'personalized_lstm',
    days: 24,
    narrative:
      'Critical multi-metric deterioration: SpO2 dropped to 91%, BP surged to 172/102 mmHg, and glucose rose to 214 mg/dL with missed check-in.',
    narrativeAr:
      'تدهور حرج في عدة مؤشرات: انخفض الأكسجين إلى 91% وارتفع الضغط إلى 172/102 ملم زئبق وسكر الدم إلى 214 ملغ/ديسيلتر مع تفويت فحص الاطمئنان.',
    actions: [
      'Immediate triage outreach & family verification',
      'Assess for acute fluid overload or nocturnal hypoxia',
    ],
    actionsAr: [
      'التواصل العاجل مع المريضة وأفراد العائلة للتحقق الفوري',
      'تقييم احتمالية احتباس السوائل الحاد أو نقص الأكسجة الليلي',
    ],
    food: {
      mealType: 'dinner',
      calories: 820,
      carbs: 96,
      sodium: 1480,
      sugar: 31,
      fat: 26,
      item: 'Salted broth, white rice & pastries',
      aiImpactNote:
        'Excess sodium (1480 mg) and refined carbs exacerbate hypertension and hyperglycemia.',
      aiImpactNoteAr:
        'ارتفاع الصوديوم (1480 ملغ) والكربوهيدرات المكررة يفاقمان ارتفاع الضغط وسكر الدم.',
    },
    alert: {
      id: 'al-104',
      level: 'emergency',
      type: 'missed_checkin',
      triggerSource: 'auto_missed_checkin',
      message:
        'Salma Al-Qahtani: SpO2 91%, BP 172/102 mmHg, and safety check-in overdue during awake hours.',
      messageAr:
        'سلمى القحطاني: انخفاض الأكسجين إلى 91% مع ارتفاع الضغط وعدم الاستجابة لفحص الاطمئنان.',
    },
    note: {
      id: 'note-104',
      authorId: 'staff-1',
      authorName: 'Dr. Nadia Kareem',
      text: 'Escalated to urgent cardiology triage queue; son contacted for immediate home oximeter recheck.',
    },
  },
  {
    id: 'p-105',
    email: 'patient5@example.invalid',
    password: 'Patient2026!',
    name: 'Hassan Al-Zahrani',
    nameAr: 'حسن الزهراني',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p105',
    nationalId: 'DEMO-ID-p105',
    gender: 'male',
    dateOfBirth: '1972-05-19',
    bloodType: 'O-',
    city: 'Dammam',
    age: 54,
    weight: 88,
    height: 176,
    activityLevel: 'moderate',
    conditions: ['hypertension'],
    allergies: ['None known'],
    insuranceProvider: 'Tawuniya Silver',
    physicianId: 'staff-1',
    medications: [
      {
        id: 'm-105a',
        name: 'Valsartan',
        dosage: '160mg',
        frequency: 'once_daily',
        timings: ['20:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-105a',
        name: 'Mona Al-Zahrani',
        relation: 'Wife',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: true,
      recommended: true,
      reason: 'Moderate essential hypertension controlled on evening Valsartan.',
      reasonAr: 'ارتفاع ضغط دم أولي متوسط ومضبوط على جرعة فالسارتان المسائية.',
      precautions: ['Take Valsartan at Iftar and avoid high-sodium pickles at Suhoor.'],
      precautionsAr: ['تناول فالسارتان عند الإفطار وتجنّب المخللات عالية الصوديوم في السحور.'],
    },
    reading: {
      bpSystolic: 141,
      bpDiastolic: 89,
      bpm: 76,
      restingBpm: 72,
      spo2: 97,
      steps: 5300,
      activeMinutes: 35,
      caloriesFactor: 0.05,
      basalCalories: 1840,
      strideKmFactor: 0.00073,
      fastingStatus: 'ramadan_fasting',
      exercise: {
        type: 'walking',
        title: 'Corniche Brisk Walk',
        durationMinutes: 30,
        caloriesBurned: 145,
        distanceKm: 2.3,
        steps: 3100,
        avgBpm: 104,
        daysWithSession: [0, 2, 4],
      },
    },
    bpDriftPerDay: 1,
    glucoseDriftPerDay: 0,
    sleepMin: 375,
    sleepEff: 81,
    sleepScore: 73,
    risk: 0.46,
    score: 54,
    phase: 'personalized_lstm',
    days: 16,
    narrative:
      'Mild evening BP elevation (141/89 mmHg) following salty Iftar meals; sleep recovery steady at 6.3h.',
    narrativeAr:
      'ارتفاع طفيف في ضغط الدم مساءً (141/89 ملم زئبق) بعد وجبات إفطار مالحة، مع ثبات التعافي النومي عند 6.3 ساعة.',
    actions: ['Shift Suhoor toward potassium-rich greens', 'Repeat resting BP at 21:30'],
    actionsAr: [
      'تضمين الخضروات الغنية بالبوتاسيوم في وجبة السحور',
      'إعادة قياس ضغط الدم وقت الراحة الساعة 21:30',
    ],
    food: {
      mealType: 'iftar',
      calories: 690,
      carbs: 72,
      sodium: 980,
      sugar: 18,
      fat: 19,
      item: 'Sambosa, grilled kebab & fattoush',
      aiImpactNote:
        'Moderate-high sodium (980 mg) in Iftar may cause transient evening blood pressure rise.',
      aiImpactNoteAr:
        'الصوديوم المتوسط إلى المرتفع (980 ملغ) في الإفطار قد يسبب ارتفاعاً مؤقتاً في الضغط مساءً.',
    },
    note: {
      id: 'note-105',
      authorId: 'staff-1',
      authorName: 'Dr. Nadia Kareem',
      text: 'Mild post-Iftar BP rise consistent with dietary sodium; continue evening Valsartan 160mg.',
    },
  },
  {
    id: 'p-106',
    email: 'patient6@example.invalid',
    password: 'Patient2026!',
    name: 'Nadia Al-Subaie',
    nameAr: 'نادية السبيعي',
    phone: DEMO_NON_DELIVERABLE_PHONE,
    whatsapp: DEMO_NON_DELIVERABLE_PHONE,
    mrn: 'DEMO-MRN-p106',
    nationalId: 'DEMO-ID-p106',
    gender: 'female',
    dateOfBirth: '1984-07-12',
    bloodType: 'A-',
    city: 'Riyadh',
    age: 42,
    weight: 66,
    height: 164,
    activityLevel: 'high',
    conditions: ['diabetes'],
    diabetesType: 'type_2',
    allergies: ['None known'],
    insuranceProvider: 'Bupa Arabia Silver',
    physicianId: 'staff-2',
    medications: [
      {
        id: 'm-106a',
        name: 'Metformin XR',
        dosage: '750mg',
        frequency: 'once_daily',
        timings: ['19:00'],
      },
    ],
    emergencyContacts: [
      {
        id: 'ec-106a',
        name: 'Sultan Al-Subaie',
        relation: 'Brother',
        phone: DEMO_NON_DELIVERABLE_PHONE,
        whatsapp: DEMO_NON_DELIVERABLE_PHONE,
        notifyOn: ['critical', 'emergency'],
      },
    ],
    ramadan: {
      enabled: false,
      recommended: true,
      reason: 'Well-controlled blood glucose and strong sleep hygiene.',
      reasonAr: 'مستوى السكر منتظم وجودة النوم ممتازة وتدعم الصيام الآمن.',
      precautions: ['Keep post-meal walks at 20 minutes daily.'],
      precautionsAr: ['المواظبة على المشي لمدة 20 دقيقة يومياً بعد الوجبة.'],
    },
    extApp: 'Samsung Health (Health Connect)',
    reading: {
      bpSystolic: 116,
      bpDiastolic: 74,
      bpm: 70,
      restingBpm: 65,
      glucoseMgDl: 98,
      spo2: 99,
      steps: 7850,
      activeMinutes: 46,
      caloriesFactor: 0.047,
      basalCalories: 1460,
      strideKmFactor: 0.00072,
      fastingStatus: 'not_fasting',
      exercise: {
        type: 'strength',
        title: 'Resistance & Core Training',
        durationMinutes: 32,
        caloriesBurned: 185,
        avgBpm: 116,
        daysWithSession: [0, 2, 4, 6],
      },
    },
    bpDriftPerDay: 0,
    glucoseDriftPerDay: 0,
    sleepMin: 445,
    sleepEff: 90,
    sleepScore: 88,
    risk: 0.24,
    score: 76,
    phase: 'baseline_gemini',
    days: 11,
    narrative:
      'Day 11/14 baseline: steady glucose (98 mg/dL), healthy blood pressure (116/74 mmHg), and 7.4h restorative sleep.',
    narrativeAr:
      'اليوم 11 من 14 في مرحلة التأسيس: استقرار سكر الدم (98 ملغ/ديسيلتر) وضغط دم صحي (116/74 ملم زئبق) ونوم مريح لمدة 7.4 ساعة.',
    actions: ['Maintain 7,500+ daily steps and evening hydration'],
    actionsAr: ['الحفاظ على أكثر من 7,500 خطوة يومياً والترطيب الكافي مساءً'],
    food: {
      mealType: 'lunch',
      calories: 440,
      carbs: 38,
      sodium: 360,
      sugar: 4,
      fat: 10,
      item: 'Herb baked chicken breast with roasted vegetables',
      aiImpactNote:
        'Clean high-protein lunch with low sodium and minimal simple sugars supports steady glycemia.',
      aiImpactNoteAr:
        'وجبة غداء غنية بالبروتين ومنخفضة الصوديوم والسكريات البسيطة وتدعم استقرار سكر الدم.',
    },
  },
];

function computeDayMovementStats(
  c: DemoCustomerSpec,
  dayOffset: number,
  dayStartDate: Date
): {
  steps: number;
  activeMinutes: number;
  activeCaloriesKcal: number;
  totalCaloriesKcal: number;
  distanceKm: number;
  exerciseSessions: ExerciseSession[];
} {
  const steps = Math.max(800, c.reading.steps + dayOffset * 280);
  const activeCaloriesKcal = Math.round(steps * c.reading.caloriesFactor);
  const totalCaloriesKcal = c.reading.basalCalories + activeCaloriesKcal;
  const distanceKm = Number((steps * c.reading.strideKmFactor).toFixed(2));
  const activeMinutes = Math.max(8, c.reading.activeMinutes + (dayOffset % 2 === 0 ? 4 : 0));

  const exerciseSessions: ExerciseSession[] = [];
  if (c.reading.exercise.daysWithSession.includes(dayOffset)) {
    const sessionStart = new Date(dayStartDate);
    sessionStart.setUTCHours(17, 30, 0, 0);
    const useWalkOverride = c.id === 'p-106' && dayOffset === 0;
    const useCycleOverride = c.id === 'p-103' && dayOffset % 2 === 1;
    exerciseSessions.push({
      id: `ex-${c.id}-d${dayOffset}`,
      type: useWalkOverride ? 'walking' : useCycleOverride ? 'cycling' : c.reading.exercise.type,
      title: useWalkOverride
        ? 'Post-Lunch Brisk Walk'
        : useCycleOverride
          ? 'Stationary Cycling'
          : c.reading.exercise.title,
      startTime: sessionStart.toISOString(),
      durationMinutes: c.reading.exercise.durationMinutes,
      caloriesBurned: c.reading.exercise.caloriesBurned,
      distanceKm: useWalkOverride
        ? 2.5
        : useCycleOverride
          ? 11.2
          : c.reading.exercise.distanceKm,
      steps: useWalkOverride
        ? 3300
        : useCycleOverride
          ? undefined
          : c.reading.exercise.steps,
      avgBpm: c.reading.exercise.avgBpm,
      intensity: c.activityLevel,
      source: 'health_connect',
    });
  }

  return {
    steps,
    activeMinutes,
    activeCaloriesKcal,
    totalCaloriesKcal,
    distanceKm,
    exerciseSessions,
  };
}

function buildDemoHistoryDay(
  customer: DemoCustomerSpec,
  dayOffset: number,
  dayTimestamp: Date
): { reading: HealthReading; sleep: SleepSession; prediction: DailyPrediction } {
  const timestamp = dayTimestamp.toISOString();
  const systolic = Math.max(
    95,
    Math.round(customer.reading.bpSystolic - dayOffset * customer.bpDriftPerDay)
  );
  const diastolic = Math.max(
    60,
    Math.round(
      customer.reading.bpDiastolic -
        dayOffset * Math.round(customer.bpDriftPerDay * 0.5)
    )
  );
  const glucose =
    customer.reading.glucoseMgDl !== undefined
      ? Math.max(
          62,
          Math.round(customer.reading.glucoseMgDl - dayOffset * customer.glucoseDriftPerDay)
        )
      : undefined;
  const restingBpm = Math.max(
    54,
    customer.reading.restingBpm - Math.round(dayOffset * 1.2)
  );
  const movement = computeDayMovementStats(customer, dayOffset, dayTimestamp);
  const sleepDuration = Math.max(
    200,
    customer.sleepMin + (dayOffset > 2 ? 35 : 0)
  );
  const sleepEnd = new Date(dayTimestamp);
  sleepEnd.setUTCHours(4, 0, 0, 0);
  const sleepStart = new Date(sleepEnd.getTime() - sleepDuration * 60_000);
  const dayRisk =
    dayOffset === 0
      ? customer.risk
      : Math.max(
          0.12,
          Math.min(0.95, Number((customer.risk - dayOffset * 0.03).toFixed(2)))
        );

  return {
    reading: {
      id: `r-${customer.id}-d${dayOffset}`,
      userId: customer.id,
      timestamp,
      source: 'health_connect',
      bpSystolic: systolic,
      bpDiastolic: diastolic,
      bpm: restingBpm + 4,
      restingBpm,
      glucoseMgDl: glucose,
      spo2: Math.min(100, customer.reading.spo2 + (dayOffset > 2 ? 1 : 0)),
      steps: movement.steps,
      activeMinutes: movement.activeMinutes,
      activeCaloriesKcal: movement.activeCaloriesKcal,
      totalCaloriesKcal: movement.totalCaloriesKcal,
      distanceKm: movement.distanceKm,
      exerciseSessions:
        movement.exerciseSessions.length > 0 ? movement.exerciseSessions : undefined,
      medicationTaken: true,
      fastingStatus: customer.reading.fastingStatus,
    },
    sleep: {
      id: `s-${customer.id}-d${dayOffset}`,
      userId: customer.id,
      startTime: sleepStart.toISOString(),
      endTime: sleepEnd.toISOString(),
      durationMinutes: sleepDuration,
      efficiencyPercent: Math.min(
        96,
        customer.sleepEff + (dayOffset > 2 ? 4 : 0)
      ),
      score: Math.min(96, customer.sleepScore + (dayOffset > 2 ? 5 : 0)),
      stages: [],
      source: 'health_connect',
    },
    prediction: {
      id: `pr-${customer.id}-d${dayOffset}`,
      userId: customer.id,
      predictedFor: timestamp.slice(0, 10),
      phase: customer.phase,
      trainingDaysCount: Math.max(1, customer.days - dayOffset),
      overallRiskScore: dayRisk,
      healthScore: Math.max(5, Math.min(98, Math.round((1 - dayRisk) * 100))),
      metricScores: {},
      geminiNarrative: customer.narrative,
      geminiNarrativeAr: customer.narrativeAr,
      recommendedActions: customer.actions,
      recommendedActionsAr: customer.actionsAr,
      createdAt: timestamp,
    },
  };
}

function seedMissingDemoHistory(
  store: SqliteStore,
  customer: DemoCustomerSpec,
  fallbackNowMs: number
): void {
  const readings = store.listReadings(customer.id);
  const offsetPattern = new RegExp(`^r-${customer.id}-d(\\d+)$`);
  const seededReading = readings.find((reading) => offsetPattern.test(reading.id));
  const seededOffset = seededReading?.id.match(offsetPattern)?.[1];
  const seededTimestamp = seededReading ? Date.parse(seededReading.timestamp) : Number.NaN;
  const historyBaseMs =
    seededOffset !== undefined && Number.isFinite(seededTimestamp)
      ? seededTimestamp + Number(seededOffset) * 86_400_000
      : fallbackNowMs;
  const existingReadingIds = new Set(readings.map((reading) => reading.id));
  const existingSleepIds = new Set(
    store.listSleepSessions(customer.id).map((session) => session.id)
  );
  const existingPredictionIds = new Set(
    store.listPredictions(customer.id).map((prediction) => prediction.id)
  );

  for (let dayOffset = customer.days - 1; dayOffset >= 0; dayOffset--) {
    const historyDay = buildDemoHistoryDay(
      customer,
      dayOffset,
      new Date(historyBaseMs - dayOffset * 86_400_000)
    );
    if (!existingReadingIds.has(historyDay.reading.id)) {
      store.addReading(historyDay.reading);
    }
    if (!existingSleepIds.has(historyDay.sleep.id)) {
      store.addSleepSession(historyDay.sleep);
    }
    if (!existingPredictionIds.has(historyDay.prediction.id)) {
      store.addPrediction(historyDay.prediction);
    }
  }
}

/**
 * Non-destructively fills missing bilingual (AR) and movement telemetry fields on existing
 * seeded demo patient records (`p-101`..`p-106`) when upgrading an existing SQLite database.
 */
export function backfillDemoSeedFieldsIfMissing(store: SqliteStore = getStore()): void {
  store.runInTransaction(() => {
    if (!store.getStaffByEmail('director@example.invalid')) {
      const hospital = store.getHospital('h1');
      if (hospital) {
        store.createStaffAccount({
          id: 'staff-0',
          email: 'director@example.invalid',
          passwordHash: hashPassword('DhtDirector2026!'),
          name: 'Dr. Lina Al-Harbi',
          title: 'Chief Medical Information Officer',
          department: 'Hospital Administration',
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          role: 'super_admin',
          active: true,
          createdBy: 'system',
        });
      }
    }

    for (const c of DEMO_CUSTOMERS) {
      const existingProfile = store.getProfile(c.id);
      if (!existingProfile) continue;
      const inferredIdType = existingProfile.nationalId
        ? (inferNationalIdType(existingProfile.nationalId) ?? c.idType)
        : undefined;
      if (
        !existingProfile.activityLevel ||
        (existingProfile.nationalId && !existingProfile.idType && inferredIdType)
      ) {
        store.saveProfile(
          {
            ...existingProfile,
            activityLevel: existingProfile.activityLevel ?? c.activityLevel,
            idType: existingProfile.idType ?? inferredIdType,
          },
          { fallbackWhatsappToPhone: false }
        );
      }

      if (c.alert?.triggerSource) {
        const existingAlert = store.getAlertById(c.alert.id);
        if (existingAlert && !existingAlert.triggerSource) {
          store.updateAlert({
            ...existingAlert,
            triggerSource: c.alert.triggerSource,
          });
        }
      }

      for (const reading of store.listReadings(c.id)) {
        const match = reading.id.match(new RegExp(`^r-${c.id}-d(\\d+)$`));
        if (!match) continue;
        const dayOffset = Number(match[1]);
        const computed = computeDayMovementStats(c, dayOffset, new Date(reading.timestamp));
        const needsBackfill =
          reading.activeMinutes === undefined ||
          reading.activeCaloriesKcal === undefined ||
          reading.totalCaloriesKcal === undefined ||
          reading.distanceKm === undefined ||
          (reading.exerciseSessions === undefined && computed.exerciseSessions.length > 0);

        if (needsBackfill) {
          store.addReading({
            ...reading,
            activeMinutes: reading.activeMinutes ?? computed.activeMinutes,
            activeCaloriesKcal: reading.activeCaloriesKcal ?? computed.activeCaloriesKcal,
            totalCaloriesKcal: reading.totalCaloriesKcal ?? computed.totalCaloriesKcal,
            distanceKm: reading.distanceKm ?? computed.distanceKm,
            exerciseSessions:
              reading.exerciseSessions ??
              (computed.exerciseSessions.length > 0 ? computed.exerciseSessions : undefined),
          });
        }
      }

      for (const pred of store.listPredictions(c.id)) {
        if (!pred.id.startsWith(`pr-${c.id}-d`)) continue;
        if (!pred.geminiNarrativeAr || !pred.recommendedActionsAr?.length) {
          store.addPrediction({
            ...pred,
            geminiNarrativeAr: pred.geminiNarrativeAr || c.narrativeAr,
            recommendedActionsAr: pred.recommendedActionsAr?.length
              ? pred.recommendedActionsAr
              : c.actionsAr,
          });
        }
      }

      const ramadan = store.getRamadanSettings(c.id);
      if (
        ramadan?.fastingRecommendation &&
        (!ramadan.fastingRecommendation.reasoningAr ||
          !ramadan.fastingRecommendation.precautionsAr?.length)
      ) {
        store.saveRamadanSettings({
          ...ramadan,
          fastingRecommendation: {
            ...ramadan.fastingRecommendation,
            reasoningAr: ramadan.fastingRecommendation.reasoningAr || c.ramadan.reasonAr,
            precautionsAr: ramadan.fastingRecommendation.precautionsAr?.length
              ? ramadan.fastingRecommendation.precautionsAr
              : c.ramadan.precautionsAr,
          },
        });
      }

      for (const food of store.listFoodLogs(c.id)) {
        if (food.id !== `f-${c.id}-1`) continue;
        if (!food.aiImpactNote || !food.aiImpactNoteAr) {
          store.addFoodLog({
            ...food,
            aiImpactNote: food.aiImpactNote || c.food.aiImpactNote,
            aiImpactNoteAr: food.aiImpactNoteAr || c.food.aiImpactNoteAr,
          });
        }
      }

      const checkInConfig = store.getCheckInConfig(c.id);
      if (
        checkInConfig &&
        (checkInConfig.sleepRoutinePreset === undefined ||
          checkInConfig.targetSleepHours === undefined)
      ) {
        store.saveCheckInConfig({
          ...checkInConfig,
          sleepRoutinePreset: checkInConfig.sleepRoutinePreset ?? 'standard',
          targetSleepHours: checkInConfig.targetSleepHours ?? 8,
        });
      }

      seedMissingDemoHistory(store, c, Date.now());
    }
  });
}

/**
 * Seeds DHT Hospital, staff accounts (scrypt hashed),
 * 6 demo patients (p-101..p-106) with presentation-ready histories, alerts, and notes if empty,
 * or non-destructively backfills missing bilingual/movement fields on existing demo data.
 */
export function seedDemoHospitalDataIfEmpty(store: SqliteStore = getStore()): void {
  if (
    store.countHospitals() > 0 ||
    store.countProfiles() > 0 ||
    store.countStaffAccounts() > 0
  ) {
    backfillDemoSeedFieldsIfMissing(store);
    return;
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  store.runInTransaction(() => {
    store.saveHospital({
      id: 'h1',
      name: 'DHT Hospital',
      nameAr: 'مستشفى DHT',
      type: 'hospital',
      country: 'SA',
      city: 'Riyadh',
      contactEmail: 'care-team@example.invalid',
      contactWhatsapp: DEMO_NON_DELIVERABLE_PHONE,
      pairCode: 'KFSH-2026',
      createdAt: now,
    });

    const staffAccounts = [
      {
        id: 'staff-0',
        email: 'director@example.invalid',
        passwordHash: hashPassword('DhtDirector2026!'),
        name: 'Dr. Lina Al-Harbi',
        title: 'Chief Medical Information Officer',
        department: 'Hospital Administration',
        hospitalId: 'h1',
        hospitalName: 'DHT Hospital',
        role: 'super_admin' as const,
        active: true,
        createdBy: 'system',
        createdAt: now,
      },
      {
        id: 'staff-1',
        email: 'physician1@example.invalid',
        passwordHash: hashPassword('DhtHospital2026!'),
        name: 'Dr. Nadia Kareem',
        title: 'Chief Cardiologist',
        department: 'Cardiology & Chronic Care',
        hospitalId: 'h1',
        hospitalName: 'DHT Hospital',
        role: 'physician' as const,
        createdAt: now,
      },
      {
        id: 'staff-2',
        email: 'physician2@example.invalid',
        passwordHash: hashPassword('DhtDoctor2026!'),
        name: 'Dr. Tariq Al-Otaibi',
        title: 'Endocrinology Consultant',
        department: 'Diabetes & Ramadan Metabolism',
        hospitalId: 'h1',
        hospitalName: 'DHT Hospital',
        role: 'physician' as const,
        createdAt: now,
      },
      {
        id: 'staff-3',
        email: 'nurse@example.invalid',
        passwordHash: hashPassword('DhtNurse2026!'),
        name: 'Sara Al-Dosari, RN',
        title: 'Senior Triage Coordinator',
        department: 'Remote Patient Monitoring',
        hospitalId: 'h1',
        hospitalName: 'DHT Hospital',
        role: 'hospital_admin' as const,
        createdAt: now,
      },
    ];

    for (const staff of staffAccounts) {
      store.saveStaffAccount(staff);
    }

    const demoPatientPasswordHash = hashPassword('Patient2026!');

    for (const c of DEMO_CUSTOMERS) {
      store.saveProfile(
        {
          id: c.id,
          email: c.email,
          role: 'patient',
          name: c.name,
          nameAr: c.nameAr,
          phone: c.phone,
          whatsapp: c.whatsapp,
          mrn: c.mrn,
          nationalId: c.nationalId,
          idType: c.idType ?? inferNationalIdType(c.nationalId),
          gender: c.gender,
          dateOfBirth: c.dateOfBirth,
          bloodType: c.bloodType,
          city: c.city,
          timezone: 'Asia/Riyadh',
          timezoneOffsetMinutes: 180,
          age: c.age,
          weight: c.weight,
          height: c.height,
          activityLevel: c.activityLevel,
          conditions: c.conditions,
          diabetesType: c.diabetesType,
          allergies: c.allergies,
          insuranceProvider: c.insuranceProvider,
          medications: c.medications,
          emergencyContacts: c.emergencyContacts,
          language: 'en',
          onboardingCompleted: true,
          createdAt: new Date(nowMs - 10 * 86_400_000).toISOString(),
        },
        demoPatientPasswordHash
      );

      store.saveFeatureToggles({
        ...defaultFeatureToggles(c.id),
        ramadanMode: c.ramadan.enabled,
      });

      store.saveCheckInConfig({
        ...defaultCheckInConfig(c.id),
        timezone: 'Asia/Riyadh',
        timezoneOffsetMinutes: 180,
      });

      store.linkHospitalPatient({
        hospitalId: 'h1',
        patientId: c.id,
        physicianId: c.physicianId,
        assignedAt: new Date(nowMs - 10 * 86_400_000).toISOString(),
        active: true,
      });

      if (c.extApp) {
        store.setExternalNutritionApp(c.id, c.extApp);
      }

      seedMissingDemoHistory(store, c, nowMs);

      store.addFoodLog({
        id: `f-${c.id}-1`,
        userId: c.id,
        timestamp: now,
        mealType: c.food.mealType,
        items: [
          {
            name: c.food.item,
            servingSize: 280,
            calories: c.food.calories,
            carbs: c.food.carbs,
            sodium: c.food.sodium,
            sugar: c.food.sugar,
            saturatedFat: c.food.fat,
          },
        ],
        totalCalories: c.food.calories,
        totalCarbs: c.food.carbs,
        totalSodium: c.food.sodium,
        totalSugar: c.food.sugar,
        totalSaturatedFat: c.food.fat,
        source: c.extApp ? 'health_connect' : 'manual',
        sourceApp: c.extApp,
        aiImpactNote: c.food.aiImpactNote,
        aiImpactNoteAr: c.food.aiImpactNoteAr,
      });

      store.saveRamadanSettings({
        userId: c.id,
        enabled: c.ramadan.enabled,
        suhoorTime: '04:30',
        iftarTime: '18:35',
        hydrationReminderEnabled: true,
        medicationRemindersAdjusted: true,
        fastingRecommendation: {
          recommended: c.ramadan.recommended,
          riskLevel: c.ramadan.recommended ? 'moderate' : 'high',
          reasoning: c.ramadan.reason,
          reasoningAr: c.ramadan.reasonAr,
          precautions: c.ramadan.precautions,
          precautionsAr: c.ramadan.precautionsAr,
          conditions: c.conditions,
          generatedAt: now,
        },
      });

      if (c.alert) {
        store.addAlert({
          id: c.alert.id,
          userId: c.id,
          level: c.alert.level,
          type: c.alert.type,
          triggerSource: c.alert.triggerSource,
          message: c.alert.message,
          messageAr: c.alert.messageAr,
          channels: ['push'],
          hospitalNotified: true,
          familyNotified: false,
          createdAt: now,
        });
      }

      if (c.note) {
        store.addPhysicianNote({
          id: c.note.id,
          hospitalId: 'h1',
          patientId: c.id,
          authorId: c.note.authorId,
          authorName: c.note.authorName,
          note: c.note.text,
          createdAt: now,
        });
      }
    }
  });
}
