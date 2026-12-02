import type { Locale } from './messages';

const EXACT_AR: Record<string, string> = {
  // Cities & Facilities
  Riyadh: 'الرياض',
  Jeddah: 'جدة',
  Dammam: 'الدمام',
  Makkah: 'مكة المكرمة',
  Khobar: 'الخبر',
  'King Faisal Specialist Hospital': 'مستشفى الملك فيصل التخصصي',
  'DHT Partner Hospital': 'مستشفى شريك لمنصة التوأم الصحي الرقمي',

  // Staff names, titles, departments
  'Attending Physician': 'الطبيب المعالج',
  'Dr. Nadia Kareem': 'د. نادية كريم',
  'Chief Cardiologist': 'استشارية أولى أمراض القلب',
  'Dr. Lina Al-Harbi': 'د. لينا الحربي',
  'Chief Medical Information Officer': 'الرئيسة التنفيذية للمعلوماتية الصحية',
  'Hospital Administration': 'إدارة المستشفى',
  'Cardiology & Chronic Care': 'أمراض القلب والرعاية المزمنة',
  'Dr. Tariq Al-Otaibi': 'د. طارق العتيبي',
  'Endocrinology Consultant': 'استشاري الغدد الصماء والسكري',
  'Diabetes & Ramadan Metabolism': 'السكري واضطرابات التمثيل الغذائي في رمضان',
  'Sara Al-Dosari, RN': 'سارة الدوسري، ممرضة مسجلة',
  'Senior Triage Coordinator': 'منسقة الفرز السريري الأولى',
  'Remote Patient Monitoring': 'المراقبة الطبية عن بُعد',

  // Patient fallback names (used when nameAr is absent)
  'Ahmed Al-Mansoor': 'أحمد المنصور',
  'Fatima Al-Zahra': 'فاطمة الزهراء',
  'Omar Al-Harbi': 'عمر الحربي',
  'Salma Al-Qahtani': 'سلمى القحطاني',
  'Hassan Al-Zahrani': 'حسن الزهراني',
  'Nadia Al-Subaie': 'نادية السبيعي',

  // Relations, Insurance & Allergies
  Wife: 'الزوجة',
  Husband: 'الزوج',
  Son: 'الابن',
  Daughter: 'الابنة',
  Sister: 'الأخت',
  Brother: 'الأخ',
  Father: 'الأب',
  Mother: 'الأم',
  Spouse: 'الزوج/الزوجة',
  Family: 'قريب / عائلة',
  'None known': 'لا توجد حساسية معروفة',
  Penicillin: 'البنسلين',
  'Sulfa drugs': 'أدوية السلفا',
  'Aspirin sensitivity': 'حساسية الأسبرين',
  Latex: 'اللاتكس',
  'Bupa Arabia VIP': 'بوبا العربية VIP',
  'Bupa Arabia Gold': 'بوبا العربية الذهبي',
  'Bupa Arabia Silver': 'بوبا العربية الفضي',
  'Bupa Arabia Standard': 'بوبا العربية القياسي',
  'Bupa Arabia': 'بوبا العربية',
  'Tawuniya VIP': 'التعاونية لكبار الشخصيات',
  'Tawuniya Silver': 'التعاونية الفضي',
  'MedGulf Senior': 'ميدغلف لكبار السن',
  'MedGulf Care': 'رعاية ميدغلف',
  'Al Rajhi Takaful': 'تكافل الراجحي',

  // Patient clinical narratives, alerts & guidance
  'Unstable Stage 2 blood pressure and diuretic schedule make daytime fasting high risk.':
    'عدم استقرار ضغط الدم (المرحلة الثانية) وجدول مدرات البول يجعلان الصيام خلال النهار عالي الخطورة.',
  'Stage 2 hypertension and diuretic schedule increase fasting dehydration risk.':
    'ارتفاع ضغط الدم من المرحلة الثانية وتناول مدرات البول يزيدان من خطر الجفاف أثناء الصيام.',
  'Type 2 diabetes well-managed on adjusted Metformin; watch mid-afternoon glucose dips.':
    'السكري من النوع الثاني مضبوط مع تعديل جرعة الميتفورمين؛ يجب مراقبة هبوط السكر عصراً.',
  'Type 1 diabetes on basal-bolus insulin carries high DKA and hypoglycemia risk during prolonged fasting.':
    'السكري من النوع الأول المعتمد على الأنسولين يحمل خطورة عالية لهبوط السكر الحاد والحماض الكيتوني أثناء الصيام.',
  'Borderline blood pressure and prediabetes respond well to hydration-focused Suhoor and 6k+ daily evening steps.':
    'ضغط الدم الحدي وما قبل السكري يستجيبان جيداً لترطيب السحور والمشي المسائي لأكثر من 6000 خطوة.',
  'Glycemic stability supports safe fasting if enrolled in Ramadan mode.':
    'استقرار سكر الدم يدعم إمكانية الصيام بأمان عند تفعيل وضع رمضان.',
  'Combined heart disease, SGLT2 inhibitor therapy, and nocturnal hypoxemia make fasting high-risk.':
    'اجتماع أمراض القلب وعلاج مثبطات SGLT2 وانخفاض الأكسجين الليلي يجعل الصيام عالي الخطورة.',
  'Moderate essential hypertension controlled on evening Valsartan.':
    'ارتفاع ضغط دم أولي متوسط ومضبوط على جرعة فالسارتان المسائية.',
  'Well-controlled blood glucose and strong sleep hygiene.':
    'مستوى السكر منتظم وجودة النوم ممتازة وتدعم الصيام الآمن.',

  'Hold daytime fasting until systolic BP remains <140 mmHg for 7 consecutive days.':
    'تأجيل الصيام النهاري حتى استقرار الضغط الانقباضي أقل من 140 ملم زئبق لمدة 7 أيام متتالية.',
  'Avoid prolonged daytime fluid restriction while on Furosemide.':
    'تجنّب الامتناع الطويل عن السوائل نهاراً أثناء تناول دواء فوروسيميد.',
  'Consult Dr. Nadia Kareem before resuming fasting.':
    'استشر د. نادية كريم قبل استئناف الصيام.',
  'Re-time Furosemide only with cardiologist sign-off.':
    'عدم تعديل وقت جرعة الفوروسيميد إلا بعد موافقة طبيب القلب.',
  'Check capillary glucose at 15:00 daily.': 'قياس سكر الدم يومياً عند الساعة 15:00 عصراً.',
  'Check capillary glucose at 15:00 and immediately if shaky/sweating.':
    'قياس سكر الدم الساعة 3:00 عصراً وفوراً عند الشعور برعشة أو تعرق.',
  'Break fast immediately if glucose drops below 70 mg/dL.':
    'الإفطار فوراً إذا انخفض مستوى سكر الدم عن 70 ملجم/دل.',
  'Maintain 2L hydration between Iftar and Suhoor.':
    'الحفاظ على شرب لترين من الماء بين الإفطار والسحور.',
  'Do not fast; maintain strict fluid balance and morning weight checks.':
    'عدم الصيام مع الالتزام بتوازن السوائل وقياس الوزن صباحاً يومياً.',
  'Take Valsartan at Iftar and avoid high-sodium pickles at Suhoor.':
    'تناول فالسارتان عند الإفطار وتجنّب المخللات عالية الصوديوم في السحور.',
  'Keep post-meal walks at 20 minutes daily.':
    'المواظبة على المشي لمدة 20 دقيقة يومياً بعد الوجبة.',
  'Clinically advised not to fast (Type 1 high-risk tier).':
    'يُنصح طبياً بعدم الصيام (تصنيف عالي الخطورة لمرضى النوع الأول).',
  'Carry rapid-acting glucose tabs whenever glucose trends <90 mg/dL.':
    'حمل أقراص جلوكوز سريعة المفعول دائماً عند نزول السكر عن 90 ملجم/دل.',

  '19-day personal LSTM detects a strong upward BP + resting BPM trajectory triggered by 4.3h fragmented sleep and high-sodium Suhoor.':
    'رصد نموذج LSTM الشخصي (19 يوماً) ارتفاعاً متصاعداً في الضغط ونبض الراحة مرتبطاً بنوم متقطع 4.3 ساعات وسحور عالي الصوديوم.',
  'SpO2 dipped to 92% alongside 3.9h sleep and a missed awake check-in. Family son Faisal alerted automatically via WhatsApp.':
    'انخفض تشبع الأكسجين إلى 92% مع نوم 3.9 ساعات وعدم الرد على الفحص اليومي. تم إشعار الابن فيصل تلقائياً عبر واتساب.',
  'Pre-Iftar glucose drifted down to 76 mg/dL (Ramadan borderline hypoglycemia threshold <80 mg/dL).':
    'انخفض سكر ما قبل الإفطار إلى 76 ملجم/دل (قريب من حد الهبوط في رمضان <80 ملجم/دل).',
  'Post-dinner glycemic excursion reached 214 mg/dL. Reinforced medical guidance against daytime fasting due to Type 1 glycemic variability.':
    'ارتفع السكر بعد العشاء إلى 214 ملجم/دل. تم تأكيد التوجيه الطبي بعدم الصيام نظراً لتذبذب السكر في النوع الأول.',
  'Day 11/14 baseline tracking: mild systolic elevation around Iftar (138/86 mmHg). 3 more days needed to train personal LSTM.':
    'متابعة الأساس (اليوم 11 من 14): ارتفاع طفيف في الضغط وقت الإفطار (138/86). تتبقى 3 أيام لتدريب نموذج LSTM الشخصي.',
  'Day 9/14 baseline tracking: excellent glycemic control, 7.7h restorative sleep, and 8,420 daily steps.':
    'متابعة الأساس (اليوم 9 من 14): تحكم ممتاز بسكر الدم، نوم مريح 7.7 ساعات، و8,420 خطوة يومياً.',
  'Critical multi-metric deterioration: SpO2 dropped to 91%, BP surged to 172/102 mmHg, and glucose rose to 214 mg/dL with missed check-in.':
    'تدهور حرج في عدة مؤشرات: انخفض الأكسجين إلى 91% وارتفع الضغط إلى 172/102 ملم زئبق وسكر الدم إلى 214 ملغ/ديسيلتر مع تفويت فحص الاطمئنان.',
  'Mild evening BP elevation (141/89 mmHg) following salty Iftar meals; sleep recovery steady at 6.3h.':
    'ارتفاع طفيف في ضغط الدم مساءً (141/89 ملم زئبق) بعد وجبات إفطار مالحة، مع ثبات التعافي النومي عند 6.3 ساعة.',
  'Day 11/14 baseline: steady glucose (98 mg/dL), healthy blood pressure (116/74 mmHg), and 7.4h restorative sleep.':
    'اليوم 11 من 14 في مرحلة التأسيس: استقرار سكر الدم (98 ملغ/ديسيلتر) وضغط دم صحي (116/74 ملم زئبق) ونوم مريح لمدة 7.4 ساعة.',

  'Schedule physician tele-check today': 'جدولة استشارة طبية هاتفية اليوم',
  'Advise against fasting tomorrow until BP stabilizes <140/90':
    'النصح بعدم صيام الغد حتى يستقر الضغط أقل من 140/90',
  'Reduce dietary sodium below 1,500mg/day': 'خفض الصوديوم الغذائي لأقل من 1,500 ملجم يومياً',
  'Call patient or son Faisal (+966 50 774 3319) immediately to verify respiratory comfort':
    'الاتصال بالمريضة أو الابن فيصل (+966 50 774 3319) فوراً للاطمئنان على التنفس',
  'Assess ankle edema or nocturnal dyspnea triggers': 'فحص احتباس السوائل أو ضيق التنفس الليلي',
  'Advise complex carbs + protein at Suhoor': 'التوصية بكربوهيدرات معقدة وبروتين في السحور',
  'Set extra 15:00 glucose check alert': 'ضبط تنبيه إضافي لفحص السكر الساعة 3:00 عصراً',
  'Confirm pre-dinner Aspart bolus timing': 'مراجعة توقيت جرعة أنسولين Aspart قبل العشاء',
  'Reinforce physician fasting exemption counseling': 'تأكيد الإعفاء الطبي من الصيام وتثقيف المريضة',
  'Limit fried appetizers at Iftar': 'تقليل المقليات في وجبة الإفطار',
  'Continue evening Taraweeh walk routine': 'الاستمرار في المشي المسائي المنتظم',
  'Continue Health Connect sync for 5 more days to unlock personal LSTM model':
    'متابعة مزامنة Health Connect لـ 5 أيام إضافية لتفعيل النموذج الشخصي LSTM',
  'Immediate triage outreach & family verification':
    'التواصل العاجل مع المريضة وأفراد العائلة للتحقق الفوري',
  'Assess for acute fluid overload or nocturnal hypoxia':
    'تقييم احتمالية احتباس السوائل الحاد أو نقص الأكسجة الليلي',
  'Shift Suhoor toward potassium-rich greens':
    'تضمين الخضروات الغنية بالبوتاسيوم في وجبة السحور',
  'Repeat resting BP at 21:30': 'إعادة قياس ضغط الدم وقت الراحة الساعة 21:30',
  'Maintain 7,500+ daily steps and evening hydration':
    'الحفاظ على أكثر من 7,500 خطوة يومياً والترطيب الكافي مساءً',

  // Food items & impact notes
  'Spiced Kabsa Leftovers & Pickled Labneh': 'بقايا كبسة متبلة مع لبنة ومخللات',
  'Kabsa leftovers & pickled labneh': 'بقايا كبسة ومخللات لبنة',
  'High sodium load (1350mg) likely amplified morning systolic pressure.':
    'ارتفاع الصوديوم (1350 ملجم) ساهم على الأرجح في ارتفاع الضغط الصباحي.',
  'High sodium load (1350 mg) at Suhoor likely contributed to morning systolic BP spike.':
    'ارتفاع الصوديوم (1350 ملغ) في السحور ساهم على الأرجح في ارتفاع الضغط الانقباضي صباحاً.',
  'Chicken Mandi & Salted Yogurt': 'مندي دجاج مع لبن مملح',
  'Dates (3), Lentil Soup & Grilled Chicken Salad': 'تمر (3 حبات) وشوربة عدس وسلطة دجاج مشوي',
  'Dates, lentil soup & grilled chicken': 'تمر وشوربة عدس ودجاج مشوي',
  'Balanced post-Iftar refeed; avoid simple sugars at Suhoor to stabilize afternoon dip.':
    'وجبة إفطار متوازنة؛ تجنب السكريات البسيطة في السحور لتفادي الهبوط عصراً.',
  'Balanced post-fasting Iftar meal with moderate glycemic load; pair dates with protein.':
    'وجبة إفطار متوازنة بحمل سكري معتدل؛ يُفضل موازنة التمر مع البروتين لتفادي تذبذب السكر.',
  'Brown Rice Bowl & Grilled Vegetables': 'طبق أرز بني مع خضار مشوية',
  'Grilled Salmon with Quinoa & Kale Salad': 'سلمون مشوي مع الكينوا وسلطة الكيل',
  'Grilled salmon with quinoa & greens': 'سلمون مشوي مع الكينوا والخضروات',
  'Optimal low-glycemic, low-sodium meal.': 'وجبة مثالية منخفضة المؤشر الجلايسيمي والصوديوم.',
  'Low-sodium, fiber-rich meal supports post-meal glucose stability and vascular health.':
    'وجبة غنية بالألياف ومنخفضة الصوديوم تدعم استقرار سكر الدم وصحة الأوعية الدموية.',
  'Salted broth, white rice & pastries': 'مرق مملح وأرز أبيض ومعجنات',
  'Excess sodium (1480 mg) and refined carbs exacerbate hypertension and hyperglycemia.':
    'ارتفاع الصوديوم (1480 ملغ) والكربوهيدرات المكررة يفاقمان ارتفاع الضغط وسكر الدم.',
  'Sambosa, grilled kebab & fattoush': 'سمبوسة وكباب مشوي وفتوش',
  'Moderate-high sodium (980 mg) in Iftar may cause transient evening blood pressure rise.':
    'الصوديوم المتوسط إلى المرتفع (980 ملغ) في الإفطار قد يسبب ارتفاعاً مؤقتاً في الضغط مساءً.',
  'Herb baked chicken breast with roasted vegetables':
    'صدر دجاج مشوي بالأعشاب مع خضار محمصة',
  'Clean high-protein lunch with low sodium and minimal simple sugars supports steady glycemia.':
    'وجبة غداء غنية بالبروتين ومنخفضة الصوديوم والسكريات البسيطة وتدعم استقرار سكر الدم.',

  // Exercise session titles
  'Light Evening Walk': 'مشي مسائي خفيف',
  'Post-Iftar Neighborhood Walk': 'مشي بعد الإفطار',
  'Morning Zone-2 Jog': 'جري صباحي خفيف (النطاق 2)',
  'Stationary Cycling': 'دراجة ثابتة',
  'Gentle Seated Mobility': 'تمارين مرونة خفيفة أثناء الجلوس',
  'Corniche Brisk Walk': 'مشي سريع على الكورنيش',
  'Resistance & Core Training': 'تمارين مقاومة وتقوية الجذع',
  'Post-Lunch Brisk Walk': 'مشي سريع بعد الغداء',

  // Alerts
  'Missed awake safety check-in + SpO2 dropped to 92% after 3.9h sleep.':
    'عدم الرد على فحص الاطمئنان أثناء اليقظة + هبوط الأكسجين إلى 92% بعد 3.9 ساعات نوم.',
  'Next-day hypertensive spike predicted (84% risk) after 4.3h sleep & elevated resting HR.':
    'توقع ارتفاع حاد لضغط الدم غداً (احتمال 84%) بعد نوم 4.3 ساعات وارتفاع نبض الراحة.',
  'Ramadan fasting glucose dipped to 76 mg/dL before Iftar.':
    'انخفاض سكر الصيام في رمضان إلى 76 ملجم/دل قبل الإفطار.',
  'Ahmed Al-Mansoor: Next-day hypertensive spike predicted (84% risk).':
    'أحمد المنصور: توقع ارتفاع حاد بضغط الدم غداً (84% خطر).',
  'Ahmed Al-Mansoor: Sustained BP elevation (164/98 mmHg) with resting HR 92 bpm and 4.3h fragmented sleep.':
    'أحمد المنصور: ارتفاع مستمر في ضغط الدم (164/98) مع تسارع نبض الراحة وقلة النوم.',
  'Noura Al-Qahtani: Missed awake safety check-in + SpO2 dropped to 92%.':
    'نورة القحطاني: لم ترد على فحص الأمان + انخفاض الأكسجين إلى 92%.',
  'Fatima Al-Zahra: Ramadan fasting glucose dipped to 76 mg/dL.':
    'فاطمة الزهراء: انخفاض سكر الصيام إلى 76 ملجم/دل.',
  'Fatima Al-Zahra: Pre-Iftar glucose drifted to 76 mg/dL during Ramadan fast.':
    'فاطمة الزهراء: انخفاض السكر قبل الإفطار إلى 76 ملغ/ديسيلتر أثناء الصيام.',
  'Salma Al-Qahtani: SpO2 91%, BP 172/102 mmHg, and safety check-in overdue during awake hours.':
    'سلمى القحطاني: انخفاض الأكسجين إلى 91% مع ارتفاع الضغط وعدم الاستجابة لفحص الاطمئنان.',

  // Notes
  'Reviewed 19-day twin trend. Contacted wife Noura via WhatsApp; scheduling Lisinopril dose review.':
    'تمت مراجعة مسار التوأم لمدة 19 يوماً والتواصل مع الزوجة نورة عبر واتساب لمراجعة جرعة Lisinopril.',
  'WhatsApp alert dispatched to Faisal (son) following missed 18:00 check-in.':
    'تم إرسال تنبيه واتساب للابن فيصل بعد فوات فحص الساعة 6:00 مساءً.',
  'Advised suspending fasting until systolic BP stabilizes below 140 mmHg; reduced dietary sodium reviewed with wife.':
    'تم التوجيه بإيقاف الصيام مؤقتاً حتى استقرار الضغط الانقباضي دون 140 ملم زئبق ومراجعة خفض الصوديوم الغذائي مع الزوجة.',
  'Shifted Metformin XR evening dose to Iftar and recommended slow-release oats at Suhoor.':
    'تم تعديل جرعة ميتفورمين ممتد المفعول المسائية إلى وقت الإفطار مع التوصية بالشوفان بطيء الامتصاص في السحور.',
  'Escalated to urgent cardiology triage queue; son contacted for immediate home oximeter recheck.':
    'تم التصعيد إلى قائمة فرز القلب العاجلة والتواصل مع الابن لإعادة قياس الأكسجين منزلياً فوراً.',
  'Mild post-Iftar BP rise consistent with dietary sodium; continue evening Valsartan 160mg.':
    'ارتفاع طفيف في الضغط بعد الإفطار متوافق مع الصوديوم الغذائي؛ الاستمرار على فالسارتان 160 ملغ مساءً.',
};

export function localizeText(text: string | undefined, locale: Locale): string {
  if (!text) return '';
  if (locale === 'en') return text;
  const trimmed = text.trim();
  return EXACT_AR[text] ?? EXACT_AR[trimmed] ?? text;
}

export function localizePatientName(
  patient: { name: string; nameAr?: string },
  locale: Locale
): string {
  if (locale === 'ar') {
    return patient.nameAr || localizeText(patient.name, 'ar');
  }
  return patient.name;
}
