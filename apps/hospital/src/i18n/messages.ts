import type {
  ActivityLevel,
  AlertLevel,
  AlertTriggerSource,
  Condition,
  DiabetesType,
  ExerciseType,
  HospitalStaffSession,
  MealType,
  Medication,
  NationalIdType,
  NotificationChannel,
  PredictionPhase,
} from '@dht/types';

export type Locale = 'en' | 'ar';

const en = {
  common: {
    brandTitle: 'DHT Digital Health Twin',
    brandShort: 'DHT Clinical',
    careTeamBadge: 'Hospital Care Team',
    hospitalPortalSubtitle: 'Hospital Clinical Command Center',
    languageLabel: 'العربية',
    switchLanguageTooltip: 'Switch language to Arabic (العربية)',
    loadingPortal: 'Loading DHT Hospital Portal...',
    cancel: 'Cancel',
    dismiss: 'Dismiss',
    close: 'Close',
    save: 'Save',
    select: 'Select',
    yes: 'Yes',
    no: 'No',
    none: 'None',
    noneKnown: 'None known',
    standard: 'Standard',
    ack: 'Ack',
    acknowledge: 'Acknowledge',
    acknowledgeAlert: 'Acknowledge Alert',
    reviewed: 'Reviewed',
    viewAll: 'View all',
    openProfile: 'Open Profile',
    personProfile: 'Person Profile',
    fullPersonProfile: 'Full Person Profile',
    aiReport: 'AI Report',
    pdf: 'PDF',
    exportPdfReport: 'Export PDF Report',
    instantPdf: 'Instant PDF',
    noPhoneOnFile: 'No phone on file',
    familyContactCount: 'family contact(s)',
    riskSuffix: 'Risk',
    daysUnit: 'd',
    hoursUnit: 'h',
    hrsUnit: 'hrs',
    mmHg: 'mmHg',
    mgDl: 'mg/dL',
    bpm: 'bpm',
    stepsUnit: 'steps',
    kcal: 'kcal',
    kmUnit: 'km',
    minUnit: 'min',
    gramUnit: 'g',
    mgUnit: 'mg',
    retry: 'Retry',
    clear: 'Clear',
  },
  login: {
    networkBadge: 'DHT Hospital • Connected Care Network',
    heroTitle: 'Predictive Chronic Care, Built for Clinical Teams.',
    heroSubtitle:
      'Monitor patient vitals, 14-day personalized LSTM twins, sleep-aware emergency check-ins, and Ramadan fasting safety from a single unified workstation.',
    featureAiTitle: 'AI Clinical Summaries',
    featureAiDesc: 'Synthesize vitals, sleep & diet into structured physician insights.',
    featurePdfTitle: 'Instant PDF Medical Reports',
    featurePdfDesc: 'Turn any patient twin record into a clinical PDF in one click.',
    rbacFooter: 'Role-Based Hospital Access Control',
    liveSyncFooter: 'Live Sync • Telemetry & WhatsApp Escalation',
    mobilePortalName: 'DHT Hospital Portal',
    mobilePortalSub: 'Clinical Monitoring & Reporting',
    staffSignInPill: 'Hospital Staff Sign In',
    title: 'Clinical Portal Login',
    subtitle:
      'Access customer health records, risk triage, AI clinical reports, and PDF exports.',
    facilityIdLabel: 'Hospital Facility ID',
    emailLabel: 'Clinician / Staff Email',
    emailPlaceholder: 'name@example.invalid',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter staff password',
    togglePasswordAria: 'Toggle password visibility',
    rememberMe: 'Session is stored for this browser tab',
    submitBtn: 'Sign In to Hospital Dashboard',
    verifyingBtn: 'Verifying Hospital Credentials...',
    demoAccountsTitle: 'One-Click Dev Staff Sign-In',
    signingInDemoBtn: 'Signing in...',
    errMissingCreds: 'Please enter both your hospital staff email and password.',
    errInvalidCreds:
      'Invalid hospital email or password. Please verify your credentials and try again.',
    errApiUnreachable:
      'Unable to reach the hospital API server. Verify the backend is running and try again.',
    errDemoDisabled:
      'One-click dev authentication is disabled by the server. Sign in with your staff password.',
  },
  nav: {
    overview: 'Clinical Overview',
    customers: 'Customers & Search',
    profile: 'Person Profile',
    reports: 'AI Reports & PDF',
    alerts: 'Live Alerts',
    aiAssistant: 'AI Assistant',
    team: 'Team & Permissions',
    messages: 'Care Messages',
    account: 'My Account',
    accountShort: 'Account & Security',
    activePersonProfile: 'Active Person Profile',
    signOut: 'Sign out',
    openNavAria: 'Open navigation',
  },
  roleBadges: {
    super_admin: 'Super Admin',
    hospital_admin: 'Hospital Admin',
    physician: 'Physician',
    care_agent: 'Care Agent',
  },
  noteSources: {
    clinician: 'Clinician note',
    ai_patient_chat: 'AI chat capture',
  },
  permissionLabels: {
    manage_staff: 'Manage team',
    edit_patient_clinical: 'Edit clinical data',
    edit_patient_basic: 'Edit patient basics',
    manage_alerts: 'Manage alerts',
    generate_reports: 'Generate reports',
    run_ai_commands: 'Run AI commands',
  },
  panel: {
    removeFromPanel: 'Remove from panel',
    removeTitle: 'Remove patient from your panel?',
    removeBody:
      'This unlinks the patient from your hospital. Their records stay intact and they can be re-added later.',
    removeConfirm: 'Remove patient',
    removing: 'Removing...',
    removeSuccess: 'Patient removed from your panel.',
    removeError: 'Unable to remove this patient from the panel.',
    adminOnly: 'Only hospital admins can remove a patient from the panel.',
  },
  team: {
    pageTitle: 'Team & Permissions',
    pageSubtitle:
      'Control who can access this hospital, their clinical scope, and their account status.',
    whatsappTitle: 'Hospital WhatsApp SOS Recipient',
    whatsappDescription:
      'Used as the recipient for patient SOS WhatsApp alerts. Enter the full international number (for example, +9665…). Leave blank to disable hospital WhatsApp delivery. The Meta sending account is configured on the API server.',
    whatsappNumber: 'Hospital WhatsApp number',
    whatsappPlaceholder: '+9665XXXXXXXX',
    whatsappLoadError: 'Unable to load the hospital WhatsApp number.',
    whatsappSave: 'Save WhatsApp Number',
    whatsappSaving: 'Saving number...',
    whatsappSaved: 'Hospital WhatsApp number updated.',
    whatsappInvalid: 'Enter a valid international WhatsApp number.',
    whatsappSaveError: 'Unable to save the hospital WhatsApp number.',
    addMember: 'Add Team Member',
    editMember: 'Edit Team Member',
    lockedTitle: 'Administrator access required',
    lockedBody:
      'Only a super admin can view or manage hospital staff accounts. Contact your hospital director if you need access changed.',
    memberCount: 'team members',
    activeCount: 'active',
    name: 'Full name',
    title: 'Role title',
    department: 'Department',
    email: 'Email',
    role: 'Access role',
    permissions: 'Permissions',
    status: 'Status',
    active: 'Active',
    inactive: 'Inactive',
    password: 'Temporary password',
    passwordHint: 'Minimum 8 characters. Share it securely with the team member.',
    newPasswordOptional: 'New password (optional)',
    saveMember: 'Save Member',
    creatingMember: 'Creating...',
    savingMember: 'Saving...',
    deactivate: 'Deactivate',
    deactivating: 'Deactivating...',
    confirmDeactivateTitle: 'Deactivate this team member?',
    confirmDeactivateBody:
      'They will be signed out and lose access immediately. Their account and history are preserved.',
    selfDeactivateBlocked: 'You cannot deactivate your own account.',
    lastSuperAdminBlocked: 'At least one active super admin must remain.',
    loadError: 'Unable to load the hospital team.',
    saveError: 'Unable to save this team member.',
    emailConflict: 'A staff account with this email already exists.',
    createdSuccess: 'Team member created.',
    updatedSuccess: 'Team member updated.',
    deactivatedSuccess: 'Team member deactivated.',
    permissionsHint:
      'Permissions follow the selected role. Manage staff is reserved for super admins.',
    noMembers: 'No team members yet.',
    edit: 'Edit',
    loading: 'Loading team...',
  },
  aiCommands: {
    run: 'Run action',
    running: 'Running...',
    open: 'Open',
    done: 'Done',
    executed: 'Executed',
    blocked: 'Your role cannot run this action',
    requires: 'Requires',
    failed: 'Command failed',
    temporaryPassword: 'Temporary password',
  },
  careChat: {
    pageTitle: 'Care Messages',
    pageSubtitle: 'Direct, secure messaging between your care team and linked patients.',
    threads: 'Conversations',
    noThreads: 'No linked patients to message yet.',
    selectThread: 'Select a conversation to start messaging.',
    noMessages: 'No messages yet. Send the first update.',
    placeholder: 'Write a message to the patient...',
    send: 'Send',
    sending: 'Sending...',
    unread: 'new',
    you: 'Care team',
    patient: 'Patient',
    loadError: 'Unable to load care messages.',
    sendError: 'Unable to send this message.',
    patientOffline: 'Messages are delivered when the patient opens the app.',
    searchPlaceholder: 'Search patients...',
  },
  header: {
    searchPlaceholder:
      'Search customer by name, Arabic name, phone (+966...), MRN, National ID, or family contact...',
    noSearchMatch: 'No customer matched',
    addNewCustomerCta: '+ Add New Customer',
    liveTelemetry: 'Live Telemetry',
    wsStandby: 'Stream Standby',
    autoSyncActive: 'Auto Sync',
    syncedAtPrefix: 'Synced',
    refreshData: 'Refresh',
    syncingData: 'Syncing live hospital records...',
    apiSyncError: 'Failed to sync live data from hospital API:',
    retryBtn: 'Retry',
    addCustomerBtn: 'Add Customer',
  },
  sosBanner: {
    badge: 'LIVE SOS EMERGENCY',
    triggeredBy: 'Emergency triggered by',
    openMap: 'Open GPS Map',
    openProfile: 'Open Profile',
    dismiss: 'Dismiss',
    unknownPatient: 'Monitored Patient',
  },
  checkIn: {
    sosOn: 'SOS Check-In On',
    sosOff: 'SOS Check-In Off',
    everyPrefix: 'Every',
    graceSuffix: 'grace',
    minShort: 'm',
    enabledLabel: 'SOS Safety Check-In',
    intervalLabel: 'Check-In Interval & Grace',
  },
  overview: {
    registeredCustomers: 'Registered Customers',
    highRiskWatchSub: 'high-risk patients needing close watch',
    unacknowledgedAlerts: 'Unacknowledged Alerts',
    alertsSub: 'Check-in misses & critical vitals warnings',
    lstmActive: '14d+ Personal LSTM',
    lstmSub: 'Per-customer predictive AI baselines active',
    ramadanMonitored: 'Ramadan Mode Monitored',
    ramadanSub: 'Fasting safety & Suhoor/Iftar glucose watch',
    priorityAlertsTitle: 'Priority Alerts Feed',
    triageQueueTitle: 'Triage Queue',
    directoryLink: 'Directory →',
    healthScoreLabel: 'Health Score',
    aiNarrativeTitle: 'AI Narrative',
    bloodPressure: 'Blood Pressure',
    restingHr: 'Resting HR',
    glucose: 'Glucose',
    sleep: 'Sleep',
    steps: 'Steps',
    activeCalories: 'Active Burn',
    walkingDistance: 'Distance',
    activeMinutes: 'Active Time',
    twinPhaseLabel: 'Twin Phase',
    checkInLabel: 'Check-In',
    sleepWindowLabel: 'Sleep Window',
    noPatientsTitle: 'No patients linked to this hospital yet',
    noPatientsSub: 'Add a new patient/customer or pair an existing account with your hospital code.',
    selectPatientSpotlightTitle: 'Select a patient to view clinical spotlight',
    selectPatientSpotlightSub:
      'Choose a patient from the Triage Queue on the left, or browse the Customer Directory to open vitals, trajectories, and AI reports.',
    browseDirectoryBtn: 'Browse Customer Directory',
    noAlertsSub: 'No active clinical alerts right now.',
  },
  directory: {
    title: 'Customer & Patient Directory',
    subtitle:
      'Search instantly by name, Arabic name, phone number, MRN, National ID, city, or emergency family phone.',
    registerBtn: 'Register New Customer',
    filterAll: 'All',
    filterHighRisk: 'High Risk',
    filterRamadan: 'Ramadan Mode',
    filterMissed: 'Missed Check-in',
    allConditions: 'All Conditions',
    sortHighestRisk: 'Sort: Highest Risk',
    sortLowestScore: 'Sort: Lowest Health Score',
    sortNameAsc: 'Sort: Name (A–Z)',
    emptyTitle: 'No customers match your current search or filters',
    emptySubtitle: 'Try searching a partial phone number (e.g. 050), MRN, or reset filters.',
    clearFilters: 'Clear Filters',
    bpShort: 'BP',
    glucoseShort: 'Glucose',
    sleepShort: 'Sleep',
    doNotFastBadge: 'Do Not Fast',
    ramadanBadge: 'Ramadan',
  },
  addModal: {
    title: 'Add New Customer / Patient',
    subtitle:
      'Create a searchable Digital Health Twin profile with baseline vitals & family alerts.',
    sec1: '1. Customer Identity & Contact Details',
    fullNameEn: 'Full Name (English) *',
    fullNameEnPh: 'e.g. Tariq Al-Zahrani',
    fullNameAr: 'Full Name (Arabic)',
    fullNameArPh: 'الاسم بالعربية',
    phoneLabel: 'Phone / WhatsApp *',
    phonePh: '+00000000000',
    idTypeLabel: 'ID Type',
    idTypeNationalId: 'National ID',
    idTypeIqama: 'Iqama',
    nationalId: 'National ID / Iqama Number',
    nationalIdPh: '10xxxxxxxx',
    iqamaPh: '2xxxxxxxxx',
    emailLabel: 'Email *',
    emailPh: 'patient@example.com',
    passwordLabel: 'Patient Password (optional)',
    passwordPh: 'Min 8 chars or leave blank',
    ageLabel: 'Age *',
    genderLabel: 'Gender',
    bloodLabel: 'Blood',
    cityLabel: 'City',
    weightLabel: 'Weight (kg)',
    heightLabel: 'Height (cm)',
    sec2: '2. Chronic Conditions, Medications & Family Alert Contact',
    ramadanOn: 'Ramadan Monitoring ON',
    ramadanOff: 'Enable Ramadan Mode',
    insuranceLabel: 'Insurance Provider',
    primaryMedLabel: 'Primary Medication',
    primaryMedPh: 'e.g. Metformin',
    dosageAllergiesLabel: 'Dosage & Allergies',
    dosagePh: '10mg',
    allergiesPh: 'Allergies (comma)',
    familyNameLabel: 'Family Contact Name',
    familyNamePh: 'e.g. Khalid Al-Zahrani',
    relationLabel: 'Relation',
    relationPh: 'Son / Wife',
    familyPhoneLabel: 'Family WhatsApp / Phone',
    familyPhonePh: '+966 55 ...',
    sec3: '3. Intake Vitals Snapshot',
    bpSys: 'BP Sys',
    bpDia: 'BP Dia',
    glucose: 'Glucose',
    restBpm: 'Rest BPM',
    spo2: 'SpO2 %',
    sleepH: 'Sleep (h)',
    submitBtn: 'Save Customer & Open Profile',
    savingBtn: 'Registering on Hospital Server...',
    errNameRequired: 'Customer full name is required.',
    errEmailInvalid: 'Please enter a valid email address.',
    errPasswordShort: 'Password must be at least 8 characters if provided.',
    errPhoneInvalid: 'Please enter a valid customer phone number (at least 7 digits).',
    errAgeInvalid: 'Please enter a valid age between 1 and 125.',
    errContactIncomplete:
      'Enter both a family contact name and a valid phone number (at least 6 digits).',
    errSubmitFailed: 'Unable to register customer on hospital server.',
    noteCreatedPrefix: 'Customer record created in hospital portal',
    ramadanHighRiskNote:
      'High-risk fasting baseline flagged on enrollment; physician review advised before fasting.',
    ramadanSafeNote:
      'Enrolled with Ramadan monitoring active; maintain Suhoor hydration and regular checks.',
    intakeNarrativePrefix: 'Newly enrolled customer twin (Day 1/14 baseline). Intake BP',
    actionConnectHc: 'Connect Android Google Health Connect app for continuous telemetry',
    actionCollect14d: 'Collect 14 daily check-ins to unlock personalized LSTM predictions',
    admissionAlertSuffix: 'High-risk baseline vitals detected on admission',
  },
  profile: {
    backToDirectory: 'Back to Customer Directory',
    agePrefix: 'Age',
    fastingNotAdvised: 'Fasting Not Advised',
    ramadanActive: 'Ramadan Active',
    aiNextDayRisk: 'AI Next-Day Risk',
    twinHealthScore: 'Twin Health Score',
    drPrefix: 'Dr:',
    tabOverview: 'Clinical Overview & Charts',
    tabSleepNutrition: 'Sleep, Diet & Movement',
    tabIdentityContacts: 'Demographics, Meds & Family',
    tabAlertsHistory: 'Alerts & Telemetry Log',
    tabAiAssistant: 'AI Clinical Assistant',
    askAiPatientBtn: 'Ask AI about Patient',
    bloodPressure: 'Blood Pressure',
    bloodGlucose: 'Blood Glucose',
    restingHeartRate: 'Resting Heart Rate',
    spo2: 'SpO2',
    oxygenSat: 'Oxygen sat.',
    lastNightSleep: 'Last Night Sleep',
    scoreWord: 'Score',
    dailySteps: 'Daily Steps',
    movementWord: 'Movement',
    movementCardTitle: 'Health Connect Movement & Activity',
    activeCaloriesBurned: 'Active Calories Burned',
    totalCaloriesLabel: 'Total Burn',
    walkingDistance: 'Walking Distance',
    activeMinutesLabel: 'Active Minutes',
    exerciseSessionsTitle: 'Exercise & Workout Sessions',
    noExerciseSessions: 'No exercise sessions synced from Health Connect yet.',
    sessionDuration: 'Duration',
    sessionCalories: 'Calories Burned',
    sessionDistance: 'Distance',
    sessionAvgBpm: 'Avg HR',
    sessionSteps: 'Steps',
    trajectoryTitle: 'Digital Twin Trajectory',
    chartAll: 'Combined View',
    chartBp: 'Blood Pressure',
    chartGlucoseRisk: 'Glucose & AI Risk',
    chartSleep: 'Sleep Hours',
    chartMovement: 'Steps & Burn',
    geminiAssessmentTitle: 'AI Clinical Assessment',
    fullReportStudioLink: 'Full Report Studio →',
    physicianNotesTitle: 'Physician Clinical Notes',
    notePlaceholder: 'Document clinical impression, Rx change, or follow-up...',
    addNoteBtn: 'Add Note',
    noNotes: 'No clinical notes recorded for this patient yet.',
    noteSaveError: 'Failed to save physician note.',
    contactSaveError: 'Failed to save emergency contact.',
    contactValidationError: 'Enter a contact name and either a valid email address or phone number.',
    sendingPing: 'Sending...',
    pingSentSuccess: 'Accepted by provider; delivery is unconfirmed',
    pingDeliveredSuccess: 'Delivery confirmed',
    pingUnconfiguredNotice: 'WhatsApp/email provider unconfigured — simulated only',
    pingFailedNotice: 'Delivery failed',
    pingNoDeliveries: 'No family contacts or alert channels enabled for this patient.',
    openWhatsappWeb: 'Open WhatsApp Web',
    pingError: 'Failed to send family wellness check-in.',
    whatsappQueued: 'WhatsApp wellness escalation queued for',
    whatsappSnapshotSuffix: 'with latest telemetry snapshot.',
    sleepCardTitle: 'Sleep Recovery & Check-In Guardrail',
    sleepDuration: 'Duration',
    sleepEfficiency: 'Sleep Efficiency',
    sleepWindowLabel: 'Sleep-Aware Check-In Window',
    checkinStatusLabel: 'Safety Check-In Status',
    nutritionCardTitle: 'Nutrition & Food Connect',
    noFoodLogs: 'No nutrition logs captured in current window.',
    loggedMealFallback: 'Logged meal',
    carbs: 'Carbs',
    sodium: 'Sodium',
    sugar: 'Sugar',
    aiNotePrefix: 'AI Note:',
    ramadanCardTitle: 'Ramadan Fasting Clinical Guardrail',
    ramadanInactive: 'Ramadan Mode Inactive',
    ramadanNotRecommended: 'Fasting NOT Recommended',
    ramadanPermitted: 'Fasting Permitted with Monitoring',
    ramadanNoAssessment: 'No active Ramadan assessment flagged for this patient.',
    demographicsTitle: 'Customer Demographics & Medical Chart',
    mrnLabel: 'Medical Record #',
    nationalIdLabel: 'National ID',
    iqamaLabel: 'Iqama Number',
    phoneLabel: 'Phone',
    whatsappLabel: 'WhatsApp Alerts',
    emailLabel: 'Email',
    bmiLabel: 'Weight / Height (BMI)',
    insuranceLabel: 'Insurance',
    allergiesLabel: 'Allergies',
    prescribedMeds: 'Prescribed Medications',
    noMeds: 'No active prescriptions listed.',
    familyContactsTitle: 'Family Emergency Contacts (WhatsApp / email)',
    noFamilyContacts:
      'No emergency family contacts linked yet. Add a phone number or email for automatic alerts.',
    whatsappPhonePrefix: 'WhatsApp / Phone:',
    alertsOnPrefix: 'Alerts on:',
    sendCheckinPing: 'Send Check-In Ping',
    addNewFamilyTitle: '+ Link New Family Contact',
    contactNamePh: 'Contact Name',
    contactRelationPh: 'Relation (e.g. Son)',
    contactPhonePh: 'WhatsApp number (optional)',
    contactEmailPh: 'Email address (optional)',
    saveFamilyBtn: 'Save Family Contact',
    alertHistoryTitle: 'Patient Alert History',
    zeroAlerts: 'Zero unacknowledged clinical alerts for',
    channelsPrefix: 'Channels:',
    familyNotifiedPrefix: 'Family Notified:',
    dailyTelemetryTitle: 'Daily Telemetry Table',
    colDate: 'Date',
    colBp: 'BP (mmHg)',
    colGlucose: 'Glucose',
    colRestingHr: 'Resting HR',
    colSleep: 'Sleep',
    colSteps: 'Steps',
    colActiveKcal: 'Active Burn',
    colDistance: 'Distance',
    colAiRisk: 'AI Risk',
    editPatientInfoBtn: 'Edit Patient Info',
    dobLabel: 'Date of Birth',
    cityLabel: 'City',
    genderAgeLabel: 'Age & Gender',
    diabetesTypeLabel: 'Diabetes Type',
    choosePatientTitle: 'Choose a patient to continue',
    choosePatientSub:
      'Select a linked patient from the list below or return to the Customer Directory.',
    activityLevelLabel: 'Activity Level',
    activityLevelUnspecified: 'Unspecified',
    workoutIntensityLabel: 'Intensity',
  },
  editPatient: {
    title: 'Edit Patient Profile & Clinical Info',
    subtitle:
      'Update demographics, contact numbers, chronic conditions, allergies, Ramadan mode, and medications.',
    secIdentity: 'Identity & Contact Details',
    nameEnLabel: 'Full Name (English) *',
    nameArLabel: 'Full Name (Arabic)',
    phoneLabel: 'Phone (E.164 or local)',
    phonePh: '+00000000000',
    whatsappLabel: 'WhatsApp Number',
    whatsappPh: '+00000000000',
    idTypeLabel: 'ID Type',
    idTypeNationalId: 'National ID',
    idTypeIqama: 'Iqama',
    nationalIdLabel: 'National ID / Iqama Number',
    nationalIdPh: '10xxxxxxxx',
    iqamaPh: '2xxxxxxxxx',
    cityLabel: 'City',
    insuranceLabel: 'Insurance Provider',
    secVitalsBio: 'Biometrics & Demographics',
    ageLabel: 'Age *',
    weightLabel: 'Weight (kg) *',
    heightLabel: 'Height (cm) *',
    genderLabel: 'Gender',
    genderUnspecified: 'Unspecified',
    genderMale: 'Male',
    genderFemale: 'Female',
    dobLabel: 'Date of Birth',
    bloodTypeLabel: 'Blood Type',
    bloodTypeUnspecified: 'Unspecified',
    secClinical: 'Chronic Conditions, Allergies & Ramadan Mode',
    conditionsLabel: 'Chronic Conditions',
    diabetesTypeLabel: 'Diabetes Type (optional)',
    diabetesTypeNone: 'Not specified',
    activityLevelLabel: 'Daily Activity Level',
    activityLevelUnspecified: 'Unspecified',
    allergiesLabel: 'Allergies (comma-separated)',
    allergiesPh: 'e.g. Penicillin, Sulfa drugs',
    ramadanLabel: 'Ramadan Fasting Mode',
    ramadanOnDesc: 'Active — monitor Suhoor/Iftar fasting safety & alerts',
    ramadanOffDesc: 'Inactive — standard daily monitoring',
    secMeds: 'Prescribed Medications',
    addMedBtn: 'Add Medication',
    noMedsHint: 'No active medications listed. Click "Add Medication" to prescribe one.',
    medNameLabel: 'Medication Name *',
    medNamePh: 'e.g. Metformin',
    medDosageLabel: 'Dosage *',
    medDosagePh: 'e.g. 500mg',
    medFreqLabel: 'Frequency',
    medTimingsLabel: 'Timings (comma-separated)',
    medTimingsPh: '08:00, 20:00',
    removeMedAria: 'Remove medication',
    saveBtn: 'Save Patient Changes',
    savingBtn: 'Saving Changes...',
    errNameRequired: 'Patient full name (English) is required.',
    errAgeInvalid: 'Age must be a whole number between 1 and 120.',
    errWeightInvalid: 'Weight must be a valid number greater than 0 and up to 500 kg.',
    errHeightInvalid: 'Height must be a valid number between 30 and 280 cm.',
    errPhoneInvalid: 'Phone number must contain at least 7 digits.',
    errWhatsappInvalid: 'WhatsApp number must contain at least 7 digits.',
    errMedIncomplete: 'Every medication entry requires both a medication name and dosage.',
    errSaveFailed: 'Failed to update patient profile.',
  },
  account: {
    pageTitle: 'Staff Account & Security',
    pageSubtitle: 'Manage your clinical profile details, hospital email, and password credentials.',
    rolePhysician: 'Physician',
    roleHospitalAdmin: 'Hospital Admin',
    hospitalLabel: 'Assigned Facility',
    facilityIdLabel: 'Facility ID',
    profileSectionTitle: 'Staff Profile Information',
    profileSectionSubtitle:
      'Update your display name, clinical title, department, and sign-in email.',
    nameLabel: 'Full Name',
    namePlaceholder: 'e.g. Dr. Nadia Kareem',
    titleLabel: 'Clinical Title',
    titlePlaceholder: 'e.g. Chief Cardiologist',
    departmentLabel: 'Department',
    departmentPlaceholder: 'e.g. Cardiology & Chronic Care',
    emailLabel: 'Hospital Email',
    emailPlaceholder: 'name@example.invalid',
    saveProfileBtn: 'Save Profile Changes',
    savingProfileBtn: 'Saving Profile...',
    profileSaveSuccess: 'Profile updated and session token refreshed.',
    errProfileFieldsRequired: 'Full name, clinical title, and department are required.',
    errEmailInvalid: 'Please enter a valid hospital email address.',
    errEmailConflict: 'Another staff account already uses this email address.',
    errProfileSaveFailed: 'Unable to update staff profile.',
    securitySectionTitle: 'Change Password & Security',
    securitySectionSubtitle:
      'Update your staff password. Minimum 8 characters required; passwords are never stored in browser storage.',
    currentPasswordLabel: 'Current Password',
    currentPasswordPlaceholder: 'Enter current password',
    newPasswordLabel: 'New Password',
    newPasswordPlaceholder: 'Minimum 8 characters',
    confirmPasswordLabel: 'Confirm New Password',
    confirmPasswordPlaceholder: 'Re-enter new password',
    passwordHint: 'Use at least 8 characters (up to 128).',
    togglePasswordAria: 'Toggle password visibility',
    changePasswordBtn: 'Update Password',
    changingPasswordBtn: 'Updating Password...',
    passwordChangeSuccess: 'Password updated successfully.',
    errCurrentPasswordRequired: 'Please enter your current password.',
    errNewPasswordShort: 'New password must be at least 8 characters.',
    errNewPasswordLong: 'New password must be 128 characters or fewer.',
    errPasswordsMismatch: 'New password and confirmation do not match.',
    errWrongCurrentPassword: 'Current password is incorrect.',
    errPasswordChangeFailed: 'Unable to change password.',
    syncingAccount: 'Refreshing staff account details...',
  },
  reports: {
    studioTitle: 'AI Clinical Report & PDF Export Center',
    studioSubtitle:
      'Synthesize longitudinal AI findings, customize notes, and export an official clinical PDF.',
    regenerateBtn: 'Regenerate with AI',
    synthesizingBtn: 'Synthesizing AI Report...',
    downloadPdfBtn: 'Download PDF File',
    printBtn: 'Print / Bilingual PDF',
    scopeFull: 'Full Comprehensive Twin Report',
    scopeExecutive: 'Executive Physician Brief',
    scopeRamadan: 'Ramadan & Nutrition Safety Report',
    engineLabel: 'Engine:',
    liveAiBadge: '(Live AI)',
    heuristicBadge: '(Heuristic Fallback)',
    reportFallbackNotice: 'Live AI service unavailable — generated using local telemetry synthesis.',
    reportErrorNotice: 'Failed to generate report from hospital API.',
    noPatientsNotice: 'No patients are currently linked to this hospital.',
    selectPatientTitle: 'Select a Patient for AI Report Studio',
    selectPatientSubtitle:
      'Choose any linked patient below to generate an AI clinical synthesis and export an official PDF.',
    choosePatientContinueTitle: 'Choose a patient to continue',
    choosePatientContinueSub:
      'Select a linked patient below to open their AI Report Studio, or return to the directory.',
    searchPickerPlaceholder: 'Filter patients by name, MRN, or phone...',
    openReportStudioBtn: 'Open Report Studio',
    downloadSuccessPrefix: 'Downloaded DHT-Clinical-Report PDF for',
    reportIdLabel: 'Report ID:',
    generatedLabel: 'Generated:',
    attendingClinician: 'Attending Clinician',
    riskTierLabel: 'Clinical Risk Tier',
    twinHealthScoreLabel: 'Twin Health Score',
    sec1Title: '1. Patient Demographics & Contact Verification',
    sec2Title: '2. Latest Telemetry Snapshot',
    sec3Title: '3. AI Clinical Narrative (Editable Prior to Export)',
    sec4Title: '4. Key Risk Drivers & Trends',
    sec5Title: '5. Recommended Clinical Plan',
    sleepTelemetryPrefix: 'Sleep & Check-In Telemetry:',
    nutritionImpactPrefix: 'Nutrition Impact:',
    ramadanSafetyPrefix: 'Ramadan Fasting Safety:',
    preparedForPrefix: 'Prepared for',
    ehRecordSuffix: 'Electronic Hospital Record',
    signedPrefix: 'Signed:',
    nameLabel: 'Name:',
    mrnLabel: 'MRN:',
    phoneLabel: 'Phone:',
    ageGenderLabel: 'Age / Gender:',
    conditionsLabel: 'Conditions:',
    bloodTypeLabel: 'Blood Type:',
    allergiesLabel: 'Allergies:',
    cityLabel: 'City:',
    bpLabel: 'BP',
    glucoseLabel: 'Glucose',
    restingHrLabel: 'Resting HR',
    spo2Label: 'SpO2',
    sleepLabel: 'Sleep',
    stepsLabel: 'Steps',
  },
  alerts: {
    title: 'Hospital Emergency & Risk Escalations',
    subtitle:
      'Real-time check-in escalation alerts, critical AI predictions, and WhatsApp family dispatches.',
    activeCountSuffix: 'Active',
    familyWhatsappDispatched: 'Family WhatsApp Dispatched',
    channelsPrefix: 'Channels:',
    emptyTitle: 'No alerts recorded for this hospital yet.',
    emptyFilteredTitle: 'No alerts match your current filter.',
    resetFiltersBtn: 'Reset View Filters',
    showingCount: 'Showing',
    ofTotal: 'of',
    sortByLabel: 'Sort by',
    groupByLabel: 'Group by',
    filterLabel: 'Filter',
    sortOptions: {
      time_desc: 'Newest First',
      time_asc: 'Oldest First',
      severity_desc: 'Severity (Emergency → Info)',
      type: 'Emergency / Alert Type',
      user: 'Patient Name (A–Z)',
      family_pending: 'Family Not Notified First',
      unacked_first: 'Unacknowledged First',
    },
    groupOptions: {
      none: 'Flat List (No Grouping)',
      type: 'By Alert / Emergency Type',
      user: 'By Patient',
      severity: 'By Severity Level',
      status: 'By Status (Active vs Reviewed)',
    },
    filterOptions: {
      all: 'All Alerts',
      sos_and_checkin: 'SOS & Missed Check-In',
      unacknowledged: 'Unacknowledged',
      family_not_notified: 'Family Not Notified',
    },
    groupStatusActive: 'Active / Unacknowledged',
    groupStatusReviewed: 'Reviewed / Acknowledged',
    sourceManualSos: 'Pressed SOS Button',
    sourceAutoMissedCheckin: 'Auto Missed Check-In',
    sourceClinicalAi: 'Clinical AI Anomaly',
    sourceManualHospitalPing: 'Care Team Outreach',
    familyNotifiedBadge: 'Family Notified',
    familyNotNotifiedBadge: 'Family Not Notified',
    notifiedByPrefix: 'By',
    notifyFamilyBtn: 'Notify Family',
    renotifyFamilyBtn: 'Re-notify Family',
    notifyingFamilyBtn: 'Notifying...',
    deliverySentBadge: 'Delivered',
    deliveryPending: 'Accepted by provider; recipient delivery is unconfirmed.',
    deliveryDetails: 'Delivery details:',
    deliveryUnconfigured:
      'WhatsApp/email providers unconfigured — open WhatsApp Web or confirm manual dispatch.',
    deliveryFailed:
      'Automated delivery failed — open WhatsApp Web or confirm manual dispatch.',
    noContactsOnFile: 'No emergency family contacts on file for this patient.',
    openWhatsappWeb: 'Open WhatsApp Web',
    markManualNotifiedBtn: 'Mark Manual Notified',
    markingManualBtn: 'Marking...',
    manualNotifiedSaved: 'Marked as manually notified',
  },
  charts: {
    bpSys: 'BP Systolic (mmHg)',
    bpDia: 'BP Diastolic (mmHg)',
    glucose: 'Glucose (mg/dL)',
    restingBpm: 'Resting BPM',
    aiRisk: 'AI Risk %',
    sleepHours: 'Sleep (Hours)',
    steps: 'Daily Steps',
    activeCalories: 'Active Burn (kcal)',
  },
  aiChat: {
    pageTitle: 'Hospital Clinician AI Assistant',
    pageSubtitle:
      'Ask cross-cohort clinical questions across all linked patients, triage high-risk alerts, and review Ramadan safety.',
    globalTitle: 'Medical Copilot',
    globalSubtitle: 'Grounded across all linked hospital patient twins & live alerts',
    patientTitle: 'Patient Twin Clinical Copilot',
    patientSubtitle: 'Grounded strictly on this patient’s vitals, movement, sleep, food & notes',
    liveAiBadge: 'Live AI',
    offlineEngineBadge: 'Local Clinical Engine',
    proposedActionsLabel: 'Proposed actions',
    clearChatBtn: 'Clear Chat',
    cohortCountLabel: 'Linked Patients',
    highRiskCountLabel: 'High / Critical Risk',
    activeAlertsCountLabel: 'Active Alerts',
    ramadanCountLabel: 'Ramadan Mode',
    emptyGlobalHint:
      'Ask about high-risk triage priorities, active alerts, Ramadan fasting safety, or sleep & movement trends across your hospital cohort.',
    emptyPatientHint:
      'Ask about this patient’s BP & glucose trajectory, medication adherence, Health Connect exercise load, nutrition impact, or Ramadan safety.',
    suggestedPromptsLabel: 'Suggested clinical prompts',
    followUpsLabel: 'Suggested follow-ups',
    referencedPatientsLabel: 'Referenced patients',
    opensInNewTab: 'Opens in new tab',
    placeholderGlobal: 'Ask about your hospital cohort (e.g. Which high-risk patients need outreach today?)',
    placeholderPatient: 'Ask about this patient’s twin telemetry, medications, or Ramadan safety...',
    sendBtn: 'Send',
    sendingBtn: 'Analyzing...',
    analyzingText: 'Synthesizing clinical twin telemetry...',
    loadingHistory: 'Loading saved conversation history...',
    historyLoadError: 'Unable to load saved AI chat history.',
    clearErrorDefault: 'Unable to clear saved AI chat history.',
    errorDefault: 'Unable to reach the hospital AI assistant right now.',
    retryBtn: 'Retry',
    youLabel: 'Clinician',
    assistantLabel: 'DHT Clinical AI',
    globalPrompts: [
      'Which critical-risk patients need immediate outreach today?',
      'Summarize unacknowledged alerts and missed safety check-ins.',
      'Review Ramadan fasting safety across active patients.',
      'Which patients show low movement or poor sleep recovery?',
    ],
    patientPrompts: [
      'Summarize this patient’s latest BP, glucose, and risk trajectory.',
      'Is Ramadan fasting clinically safe for this patient right now?',
      'Analyze Health Connect movement, calories burned, and exercise load.',
      'Review recent food sodium/carb impact and sleep recovery.',
    ],
  },
};

export type Messages = typeof en;

const ar: Messages = {
  common: {
    brandTitle: 'التوأم الصحي الرقمي DHT',
    brandShort: 'بوابة DHT السريرية',
    careTeamBadge: 'فريق الرعاية بالمستشفى',
    hospitalPortalSubtitle: 'مركز القيادة السريرية بالمستشفى',
    languageLabel: 'English',
    switchLanguageTooltip: 'التبديل إلى الإنجليزية (English)',
    loadingPortal: 'جاري تحميل بوابة المستشفى DHT...',
    cancel: 'إلغاء',
    dismiss: 'إغلاق',
    close: 'إغلاق',
    save: 'حفظ',
    select: 'اختيار',
    yes: 'نعم',
    no: 'لا',
    none: 'لا يوجد',
    noneKnown: 'لا توجد حساسية معروفة',
    standard: 'قياسي',
    ack: 'اعتماد',
    acknowledge: 'اعتماد التنبيه',
    acknowledgeAlert: 'اعتماد ومعالجة التنبيه',
    reviewed: 'تمت المراجعة',
    viewAll: 'عرض الكل',
    openProfile: 'فتح الملف الشخصي',
    personProfile: 'الملف الشخصي',
    fullPersonProfile: 'الملف الشخصي الكامل',
    aiReport: 'تقرير الذكاء الاصطناعي',
    pdf: 'PDF',
    exportPdfReport: 'تصدير تقرير PDF',
    instantPdf: 'PDF فوري',
    noPhoneOnFile: 'لا يوجد رقم مسجل',
    familyContactCount: 'جهة اتصال عائلية',
    riskSuffix: 'خطر',
    daysUnit: 'يوم',
    hoursUnit: 'س',
    hrsUnit: 'ساعة',
    mmHg: 'ملم زئبق',
    mgDl: 'ملجم/دل',
    bpm: 'ن/د',
    stepsUnit: 'خطوة',
    kcal: 'سعرة',
    kmUnit: 'كم',
    minUnit: 'دقيقة',
    gramUnit: 'غ',
    mgUnit: 'ملغ',
    retry: 'إعادة المحاولة',
    clear: 'مسح',
  },
  login: {
    networkBadge: 'مستشفى DHT • شبكة الرعاية المتصلة',
    heroTitle: 'رعاية تنبؤية للأمراض المزمنة، مصممة للفرق الطبية.',
    heroSubtitle:
      'راقب العلامات الحيوية للمرضى، والتوأم الشخصي بالذكاء الاصطناعي لمدة 14 يوماً، وفحص الاطمئنان الذكي المرتبط بالنوم، وتقييم أمان صيام رمضان من منصة واحدة.',
    featureAiTitle: 'ملخصات سريرية بالذكاء الاصطناعي',
    featureAiDesc: 'تحليل القراءات الحيوية والنوم والتغذية في تقارير طبية متكاملة.',
    featurePdfTitle: 'تقارير طبية فورية بصيغة PDF',
    featurePdfDesc: 'حوّل ملف أي مريض إلى تقرير طبي رسمي بصيغة PDF بضغطة واحدة.',
    rbacFooter: 'صلاحيات وصول طبية محمية للمستشفيات',
    liveSyncFooter: 'مزامنة حية • قياسات حيوية وتنبيهات واتساب',
    mobilePortalName: 'بوابة مستشفى DHT',
    mobilePortalSub: 'المراقبة السريرية والتقارير',
    staffSignInPill: 'تسجيل دخول الطاقم الطبي',
    title: 'تسجيل دخول المستشفى',
    subtitle:
      'الوصول إلى بيانات المراجعين، فرز المخاطر، تقارير الذكاء الاصطناعي وتصدير PDF.',
    facilityIdLabel: 'رمز المنشأة الطبية',
    emailLabel: 'البريد الإلكتروني للطبيب / الطاقم',
    emailPlaceholder: 'name@example.invalid',
    passwordLabel: 'كلمة المرور',
    passwordPlaceholder: 'أدخل كلمة مرور الحساب الطبي',
    togglePasswordAria: 'إظهار أو إخفاء كلمة المرور',
    rememberMe: 'تُحفظ الجلسة طوال فترة عمل نافذة المتصفح الحالية',
    submitBtn: 'تسجيل الدخول إلى لوحة المستشفى',
    verifyingBtn: 'جاري التحقق من بيانات المستشفى...',
    demoAccountsTitle: 'تسجيل دخول سريع للطاقم (بيئة التطوير)',
    signingInDemoBtn: 'جاري تسجيل الدخول...',
    errMissingCreds: 'يرجى إدخال البريد الإلكتروني الطبي وكلمة المرور.',
    errInvalidCreds:
      'البريد الإلكتروني أو كلمة المرور غير صحيحة. يرجى التحقق من البيانات والمحاولة مرة أخرى.',
    errApiUnreachable:
      'تعذر الاتصال بخادم المستشفى (API). تأكد من تشغيل الخادم وأعد المحاولة.',
    errDemoDisabled:
      'تم تعطيل الدخول التجريبي السريع على الخادم. يرجى تسجيل الدخول بكلمة المرور.',
  },
  nav: {
    overview: 'النظرة السريرية العامة',
    customers: 'المراجعون والبحث',
    profile: 'ملف المراجع',
    reports: 'تقارير AI و PDF',
    alerts: 'التنبيهات المباشرة',
    aiAssistant: 'المساعد الذكي',
    team: 'الفريق والصلاحيات',
    messages: 'رسائل الرعاية',
    account: 'حسابي والإعدادات',
    accountShort: 'الحساب والأمان',
    activePersonProfile: 'الملف الشخصي النشط',
    signOut: 'تسجيل الخروج',
    openNavAria: 'فتح القائمة',
  },
  roleBadges: {
    super_admin: 'مدير النظام',
    hospital_admin: 'مدير المستشفى',
    physician: 'طبيب',
    care_agent: 'منسق رعاية',
  },
  noteSources: {
    clinician: 'ملاحظة سريرية',
    ai_patient_chat: 'مستخرج من محادثة AI',
  },
  permissionLabels: {
    manage_staff: 'إدارة الفريق',
    edit_patient_clinical: 'تعديل البيانات السريرية',
    edit_patient_basic: 'تعديل بيانات المريض الأساسية',
    manage_alerts: 'إدارة التنبيهات',
    generate_reports: 'إنشاء التقارير',
    run_ai_commands: 'تنفيذ أوامر AI',
  },
  panel: {
    removeFromPanel: 'إزالة من اللوحة',
    removeTitle: 'إزالة المريض من لوحتك؟',
    removeBody:
      'سيتم فصل المريض عن مستشفاك مع الحفاظ على كامل سجلاته، ويمكن إضافته مجدداً لاحقاً.',
    removeConfirm: 'إزالة المريض',
    removing: 'جارٍ الإزالة...',
    removeSuccess: 'تمت إزالة المريض من لوحتك.',
    removeError: 'تعذر إزالة هذا المريض من اللوحة.',
    adminOnly: 'يمكن لمدير المستشفى فقط إزالة مريض من اللوحة.',
  },
  team: {
    pageTitle: 'الفريق والصلاحيات',
    pageSubtitle: 'تحكم في من يمكنه الوصول إلى هذا المستشفى ونطاقه السريري وحالة حسابه.',
    whatsappTitle: 'مستلم تنبيهات الطوارئ عبر واتساب للمستشفى',
    whatsappDescription:
      'يُستخدم هذا الرقم لاستقبال تنبيهات SOS من المرضى عبر واتساب. أدخل الرقم بالصيغة الدولية الكاملة (مثال: ‎+9665…). اتركه فارغاً لتعطيل إرسال تنبيهات واتساب للمستشفى. يتم إعداد حساب الإرسال من Meta في خادم API.',
    whatsappNumber: 'رقم واتساب المستشفى',
    whatsappPlaceholder: '+9665XXXXXXXX',
    whatsappLoadError: 'تعذر تحميل رقم واتساب المستشفى.',
    whatsappSave: 'حفظ رقم واتساب',
    whatsappSaving: 'جارٍ حفظ الرقم...',
    whatsappSaved: 'تم تحديث رقم واتساب المستشفى.',
    whatsappInvalid: 'أدخل رقم واتساب دولياً صالحاً.',
    whatsappSaveError: 'تعذر حفظ رقم واتساب المستشفى.',
    addMember: 'إضافة عضو للفريق',
    editMember: 'تعديل عضو الفريق',
    lockedTitle: 'مطلوب صلاحية مدير النظام',
    lockedBody:
      'يمكن لمدير النظام فقط عرض أو إدارة حسابات طاقم المستشفى. تواصل مع مدير المستشفى لتغيير الصلاحيات.',
    memberCount: 'عضو في الفريق',
    activeCount: 'نشط',
    name: 'الاسم الكامل',
    title: 'المسمى الوظيفي',
    department: 'القسم',
    email: 'البريد الإلكتروني',
    role: 'دور الوصول',
    permissions: 'الصلاحيات',
    status: 'الحالة',
    active: 'نشط',
    inactive: 'غير نشط',
    password: 'كلمة مرور مؤقتة',
    passwordHint: '٨ أحرف على الأقل. شاركها بشكل آمن مع عضو الفريق.',
    newPasswordOptional: 'كلمة مرور جديدة (اختياري)',
    saveMember: 'حفظ العضو',
    creatingMember: 'جارٍ الإنشاء...',
    savingMember: 'جارٍ الحفظ...',
    deactivate: 'تعطيل',
    deactivating: 'جارٍ التعطيل...',
    confirmDeactivateTitle: 'تعطيل عضو الفريق؟',
    confirmDeactivateBody:
      'سيتم تسجيل خروجه وفقدان الوصول فوراً، مع الاحتفاظ بحسابه وسجله.',
    selfDeactivateBlocked: 'لا يمكنك تعطيل حسابك الشخصي.',
    lastSuperAdminBlocked: 'يجب بقاء مدير نظام نشط واحد على الأقل.',
    loadError: 'تعذر تحميل فريق المستشفى.',
    saveError: 'تعذر حفظ عضو الفريق.',
    emailConflict: 'يوجد حساب طاقم بهذا البريد الإلكتروني.',
    createdSuccess: 'تم إنشاء عضو الفريق.',
    updatedSuccess: 'تم تحديث عضو الفريق.',
    deactivatedSuccess: 'تم تعطيل عضو الفريق.',
    permissionsHint: 'تُشتق الصلاحيات من الدور المحدد، وصلاحية إدارة الطاقم مخصصة لمدير النظام.',
    noMembers: 'لا يوجد أعضاء في الفريق بعد.',
    edit: 'تعديل',
    loading: 'جارٍ تحميل الفريق...',
  },
  aiCommands: {
    run: 'تنفيذ الإجراء',
    running: 'جارٍ التنفيذ...',
    open: 'فتح',
    done: 'تم',
    executed: 'تم التنفيذ',
    blocked: 'دورك الحالي لا يسمح بهذا الإجراء',
    requires: 'يتطلب',
    failed: 'فشل تنفيذ الأمر',
    temporaryPassword: 'كلمة المرور المؤقتة',
  },
  careChat: {
    pageTitle: 'رسائل الرعاية',
    pageSubtitle: 'تواصل مباشر وآمن بين فريق الرعاية والمرضى المرتبطين.',
    threads: 'المحادثات',
    noThreads: 'لا يوجد مرضى مرتبطون للمراسلة بعد.',
    selectThread: 'اختر محادثة لبدء المراسلة.',
    noMessages: 'لا توجد رسائل بعد. أرسل أول تحديث.',
    placeholder: 'اكتب رسالة للمريض...',
    send: 'إرسال',
    sending: 'جارٍ الإرسال...',
    unread: 'جديد',
    you: 'فريق الرعاية',
    patient: 'المريض',
    loadError: 'تعذر تحميل رسائل الرعاية.',
    sendError: 'تعذر إرسال الرسالة.',
    patientOffline: 'تُسلَّم الرسائل عند فتح المريض للتطبيق.',
    searchPlaceholder: 'ابحث عن المرضى...',
  },
  header: {
    searchPlaceholder:
      'ابحث بالاسم، الاسم العربي، رقم الجوال (+966...)، رقم الملف الطبي، الهوية، أو جوال العائلة...',
    noSearchMatch: 'لا توجد نتائج مطابقة لـ',
    addNewCustomerCta: '+ إضافة عميل / مريض جديد',
    liveTelemetry: 'بث حي مباشر',
    wsStandby: 'البث في وضع الاستعداد',
    autoSyncActive: 'مزامنة تلقائية',
    syncedAtPrefix: 'مُحدَّث',
    refreshData: 'تحديث',
    syncingData: 'جاري مزامنة سجلات المستشفى المباشرة...',
    apiSyncError: 'تعذر مزامنة البيانات الحية من خادم المستشفى:',
    retryBtn: 'إعادة المحاولة',
    addCustomerBtn: 'إضافة عميل',
  },
  sosBanner: {
    badge: 'طوارئ SOS مباشرة',
    triggeredBy: 'تم إطلاق نداء طوارئ من',
    openMap: 'عرض الموقع على الخريطة',
    openProfile: 'فتح الملف',
    dismiss: 'إخفاء',
    unknownPatient: 'مراجع مرتبط بالمستشفى',
  },
  checkIn: {
    sosOn: 'فحص الطوارئ SOS مفعّل',
    sosOff: 'فحص الطوارئ SOS متوقف',
    everyPrefix: 'كل',
    graceSuffix: 'سماح',
    minShort: 'د',
    enabledLabel: 'فحص الأمان التلقائي SOS',
    intervalLabel: 'فترة التكرار والسماح',
  },
  overview: {
    registeredCustomers: 'المراجعون المسجلون',
    highRiskWatchSub: 'حالات عالية الخطورة تحتاج متابعة دقيقة',
    unacknowledgedAlerts: 'تنبيهات قيد الانتظار',
    alertsSub: 'عدم استجابة للفحص أو قراءات حرجة',
    lstmActive: 'نموذج LSTM الشخصي +14 يوم',
    lstmSub: 'نماذج توأم ذكية مخصصة نشطة',
    ramadanMonitored: 'متابعة وضع رمضان',
    ramadanSub: 'تقييم أمان الصيام ومراقبة السكر',
    priorityAlertsTitle: 'التنبيهات ذات الأولوية',
    triageQueueTitle: 'قائمة الفرز الطبي',
    directoryLink: 'الدليل الكامل ←',
    healthScoreLabel: 'مؤشر الصحة',
    aiNarrativeTitle: 'التقييم الذكي',
    bloodPressure: 'ضغط الدم',
    restingHr: 'نبض الراحة',
    glucose: 'سكر الدم',
    sleep: 'النوم',
    steps: 'الخطوات',
    activeCalories: 'السعرات النشطة',
    walkingDistance: 'المسافة',
    activeMinutes: 'الدقائق النشطة',
    twinPhaseLabel: 'مرحلة التوأم',
    checkInLabel: 'فحص الاطمئنان',
    sleepWindowLabel: 'فترة النوم',
    noPatientsTitle: 'لا يوجد مرضى مرتبطون بهذا المستشفى بعد',
    noPatientsSub: 'أضف عميلاً/مريضاً جديداً أو اربط حساب مريض باستخدام رمز المستشفى.',
    selectPatientSpotlightTitle: 'اختر مراجعاً لعرض الواجهة السريرية',
    selectPatientSpotlightSub:
      'اختر أي مريض من قائمة الفرز الطبي على اليمين، أو تصفح سجل العملاء لفتح القياسات ومسار المخاطر وتقارير الذكاء الاصطناعي.',
    browseDirectoryBtn: 'تصفح سجل العملاء',
    noAlertsSub: 'لا توجد تنبيهات سريرية نشطة حالياً.',
  },
  directory: {
    title: 'سجل العملاء والمرضى',
    subtitle:
      'بحث فوري بالاسم بالعربية أو الإنجليزية، رقم الجوال، رقم الملف الطبي، رقم الهوية، المدينة، أو رقم الطوارئ العائلي.',
    registerBtn: 'تسجيل عميل جديد',
    filterAll: 'الكل',
    filterHighRisk: 'خطورة مرتفعة',
    filterRamadan: 'وضع رمضان',
    filterMissed: 'فحص فائت',
    allConditions: 'جميع الحالات المرضية',
    sortHighestRisk: 'الترتيب: الأعلى خطورة',
    sortLowestScore: 'الترتيب: الأقل صحة',
    sortNameAsc: 'الترتيب: الاسم (أ-ي)',
    emptyTitle: 'لا يوجد عملاء يطابقون البحث أو التصفية الحالية',
    emptySubtitle: 'جرّب البحث بجزء من رقم الجوال (مثل 050) أو رقم الملف أو مسح التصفية.',
    clearFilters: 'مسح التصفية',
    bpShort: 'الضغط',
    glucoseShort: 'السكر',
    sleepShort: 'النوم',
    doNotFastBadge: 'لا يُنصح بالصيام',
    ramadanBadge: 'رمضان',
  },
  addModal: {
    title: 'إضافة عميل / مريض جديد',
    subtitle:
      'إنشاء ملف توأم صحي رقمي قابل للبحث مع القياسات الأولية وتنبيهات العائلة.',
    sec1: '1. بيانات الهوية والتواصل',
    fullNameEn: 'الاسم الكامل (بالإنجليزية) *',
    fullNameEnPh: 'مثال: Tariq Al-Zahrani',
    fullNameAr: 'الاسم الكامل (بالعربية)',
    fullNameArPh: 'مثال: طارق الزهراني',
    phoneLabel: 'رقم الجوال / واتساب *',
    phonePh: '+00000000000',
    idTypeLabel: 'نوع الهوية',
    idTypeNationalId: 'الهوية الوطنية',
    idTypeIqama: 'الإقامة',
    nationalId: 'رقم الهوية الوطنية / الإقامة',
    nationalIdPh: '10xxxxxxxx',
    iqamaPh: '2xxxxxxxxx',
    emailLabel: 'البريد الإلكتروني *',
    emailPh: 'patient@example.com',
    passwordLabel: 'كلمة مرور بوابة المريض (اختياري)',
    passwordPh: '8 أحرف على الأقل أو اتركه فارغاً',
    ageLabel: 'العمر *',
    genderLabel: 'الجنس',
    bloodLabel: 'الفصيلة',
    cityLabel: 'المدينة',
    weightLabel: 'الوزن (كجم)',
    heightLabel: 'الطول (سم)',
    sec2: '2. الأمراض المزمنة والأدوية ورقم الطوارئ العائلي',
    ramadanOn: 'تفعيل متابعة رمضان',
    ramadanOff: 'تفعيل وضع رمضان',
    insuranceLabel: 'شركة التأمين الطبي',
    primaryMedLabel: 'الدواء الرئيسي',
    primaryMedPh: 'مثال: ميتفورمين',
    dosageAllergiesLabel: 'الجرعة والحساسية',
    dosagePh: '10 ملجم',
    allergiesPh: 'الحساسية (بفاصلة)',
    familyNameLabel: 'اسم جهة الاتصال العائلية',
    familyNamePh: 'مثال: خالد الزهراني',
    relationLabel: 'صلة القرابة',
    relationPh: 'ابن / زوجة',
    familyPhoneLabel: 'رقم واتساب / جوال العائلة',
    familyPhonePh: '+966 55 ...',
    sec3: '3. القراءات الحيوية عند التسجيل',
    bpSys: 'الضغط الانقباضي',
    bpDia: 'الضغط الانبساطي',
    glucose: 'سكر الدم',
    restBpm: 'نبض الراحة',
    spo2: 'الأكسجين %',
    sleepH: 'النوم (ساعة)',
    submitBtn: 'حفظ العميل وفتح الملف',
    savingBtn: 'جاري الحفظ على خادم المستشفى...',
    errNameRequired: 'الاسم الكامل للعميل مطلوب.',
    errEmailInvalid: 'يرجى إدخال بريد إلكتروني صحيح.',
    errPasswordShort: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل عند إدخالها.',
    errPhoneInvalid: 'يرجى إدخال رقم جوال صحيح (7 أرقام على الأقل).',
    errAgeInvalid: 'يرجى إدخال عمر صحيح بين 1 و 125.',
    errContactIncomplete: 'يرجى إدخال اسم جهة الاتصال العائلية ورقم جوال صحيح (6 أرقام على الأقل).',
    errSubmitFailed: 'تعذر تسجيل العميل على خادم المستشفى.',
    noteCreatedPrefix: 'تم إنشاء سجل العميل في بوابة المستشفى',
    ramadanHighRiskNote:
      'تم رصد خطورة مرتفعة للصيام عند التسجيل؛ يُنصح بمراجعة الطبيب قبل الصيام.',
    ramadanSafeNote:
      'تم التسجيل مع تفعيل مراقبة رمضان؛ الالتزام بالترطيب والفحص المنتظم.',
    intakeNarrativePrefix: 'ملف توأم رقمي مسجل حديثاً (اليوم 1/14). ضغط التسجيل',
    actionConnectHc: 'ربط تطبيق Google Health Connect للمزامنة التلقائية',
    actionCollect14d: 'جمع قراءات 14 يوماً لتفعيل نموذج التنبؤ الشخصي LSTM',
    admissionAlertSuffix: 'قراءات حيوية مرتفعة الخطورة عند التسجيل',
  },
  profile: {
    backToDirectory: 'العودة إلى سجل العملاء',
    agePrefix: 'العمر',
    fastingNotAdvised: 'الصيام غير منصوح به',
    ramadanActive: 'وضع رمضان مفعّل',
    aiNextDayRisk: 'خطر الغد (AI)',
    twinHealthScore: 'مؤشر التوأم الصحي',
    drPrefix: 'د.',
    tabOverview: 'النظرة السريرية والرسوم',
    tabSleepNutrition: 'النوم والتغذية والحركة',
    tabIdentityContacts: 'البيانات والأدوية والعائلة',
    tabAlertsHistory: 'التنبيهات وسجل القراءات',
    tabAiAssistant: 'المساعد السريري الذكي',
    askAiPatientBtn: 'اسأل المساعد عن المريض',
    bloodPressure: 'ضغط الدم',
    bloodGlucose: 'سكر الدم',
    restingHeartRate: 'معدل نبض الراحة',
    spo2: 'تشبع الأكسجين SpO2',
    oxygenSat: 'نسبة الأكسجين',
    lastNightSleep: 'نوم الليلة الماضية',
    scoreWord: 'التقييم',
    dailySteps: 'الخطوات اليومية',
    movementWord: 'النشاط الحركي',
    movementCardTitle: 'النشاط الحركي (Health Connect)',
    activeCaloriesBurned: 'السعرات النشطة المحروقة',
    totalCaloriesLabel: 'إجمالي الحرق',
    walkingDistance: 'مسافة المشي',
    activeMinutesLabel: 'الدقائق النشطة',
    exerciseSessionsTitle: 'جلسات التمرين والنشاط',
    noExerciseSessions: 'لم تتم مزامنة جلسات تمرين من Health Connect حتى الآن.',
    sessionDuration: 'المدة',
    sessionCalories: 'السعرات المحروقة',
    sessionDistance: 'المسافة',
    sessionAvgBpm: 'متوسط النبض',
    sessionSteps: 'الخطوات',
    trajectoryTitle: 'مسار المؤشرات الحيوية والتنبؤ الذكي',
    chartAll: 'العرض الشامل',
    chartBp: 'ضغط الدم',
    chartGlucoseRisk: 'السكر ونسبة الخطر',
    chartSleep: 'ساعات النوم',
    chartMovement: 'الخطوات والحرق',
    geminiAssessmentTitle: 'التقييم السريري بالذكاء الاصطناعي Gemini',
    fullReportStudioLink: 'مركز التقارير الشامل ←',
    physicianNotesTitle: 'ملاحظات الطبيب في الملف',
    notePlaceholder: 'دوّن الملاحظة السريرية أو تعديل الخطة العلاجية...',
    addNoteBtn: 'إضافة ملاحظة',
    noNotes: 'لا توجد ملاحظات طبيب مسجلة لهذا المراجع بعد.',
    noteSaveError: 'تعذر حفظ ملاحظة الطبيب.',
    contactSaveError: 'تعذر حفظ جهة الاتصال العائلية.',
    contactValidationError: 'أدخل اسم جهة الاتصال وبريداً إلكترونياً صالحاً أو رقم هاتف.',
    sendingPing: 'جاري الإرسال...',
    pingSentSuccess: 'قبل مزود الإرسال التنبيه؛ التسليم غير مؤكد',
    pingDeliveredSuccess: 'تم تأكيد التسليم',
    pingUnconfiguredNotice: 'مزود واتساب أو البريد غير مهيأ — محاكاة فقط',
    pingFailedNotice: 'فشل الإرسال',
    pingNoDeliveries: 'لا توجد جهات اتصال عائلية أو قنوات تنبيه مفعّلة لهذا المراجع.',
    openWhatsappWeb: 'فتح واتساب ويب',
    pingError: 'تعذر إرسال تنبيه الاطمئنان للعائلة.',
    whatsappQueued: 'تم جدولة رسالة اطمئنان عبر واتساب إلى',
    whatsappSnapshotSuffix: 'مرفقة بأحدث ملخص للقياسات الحيوية.',
    sleepCardTitle: 'جودة النوم وحاجز الأمان الذكي',
    sleepDuration: 'مدة النوم',
    sleepEfficiency: 'كفاءة النوم',
    sleepWindowLabel: 'فترة النوم لإيقاف الفحص',
    checkinStatusLabel: 'حالة فحص الاطمئنان',
    nutritionCardTitle: 'التغذية وتطبيقات الصحة المرتبطة',
    noFoodLogs: 'لم يتم تسجيل وجبات في الفترة الحالية.',
    loggedMealFallback: 'وجبة مسجلة',
    carbs: 'كربوهيدرات',
    sodium: 'صوديوم',
    sugar: 'سكريات',
    aiNotePrefix: 'تحليل الذكاء الاصطناعي:',
    ramadanCardTitle: 'التقييم الطبي لصيام رمضان',
    ramadanInactive: 'وضع رمضان غير مفعّل',
    ramadanNotRecommended: 'الصيام غير منصوح به طبياً',
    ramadanPermitted: 'الصيام ممكن تحت المتابعة',
    ramadanNoAssessment: 'لا يوجد تقييم نشط لوضع رمضان لهذا المراجع.',
    demographicsTitle: 'البيانات الشخصية والملف الطبي',
    mrnLabel: 'رقم الملف الطبي',
    nationalIdLabel: 'رقم الهوية الوطنية',
    iqamaLabel: 'رقم الإقامة',
    phoneLabel: 'رقم الجوال',
    whatsappLabel: 'تنبيهات واتساب',
    emailLabel: 'البريد الإلكتروني',
    bmiLabel: 'الوزن / الطول (مؤشر الكتلة)',
    insuranceLabel: 'التأمين الصحي',
    allergiesLabel: 'الحساسية الدوائية والغذائية',
    prescribedMeds: 'الأدوية الموصوفة',
    noMeds: 'لا توجد أدوية مسجلة حالياً.',
    familyContactsTitle: 'جهات اتصال الطوارئ العائلية (واتساب / البريد الإلكتروني)',
    noFamilyContacts:
      'لا توجد جهات اتصال عائلية مرتبطة بعد. أضف رقم هاتف أو بريداً إلكترونياً للتنبيهات التلقائية.',
    whatsappPhonePrefix: 'واتساب / جوال:',
    alertsOnPrefix: 'التنبيه عند:',
    sendCheckinPing: 'إرسال تنبيه تجريبي',
    addNewFamilyTitle: '+ ربط رقم عائلي جديد',
    contactNamePh: 'الاسم الكامل',
    contactRelationPh: 'الصلة (مثال: ابن)',
    contactPhonePh: 'رقم واتساب (اختياري)',
    contactEmailPh: 'البريد الإلكتروني (اختياري)',
    saveFamilyBtn: 'حفظ رقم العائلة',
    alertHistoryTitle: 'سجل التنبيهات والإنذارات',
    zeroAlerts: 'لا توجد تنبيهات غير مراجعة لـ',
    channelsPrefix: 'القنوات:',
    familyNotifiedPrefix: 'إبلاغ العائلة:',
    dailyTelemetryTitle: 'جدول القراءات الحيوية اليومية',
    colDate: 'التاريخ',
    colBp: 'ضغط الدم',
    colGlucose: 'السكر',
    colRestingHr: 'نبض الراحة',
    colSleep: 'النوم',
    colSteps: 'الخطوات',
    colActiveKcal: 'السعرات النشطة',
    colDistance: 'المسافة',
    colAiRisk: 'خطر AI',
    editPatientInfoBtn: 'تعديل بيانات المريض',
    dobLabel: 'تاريخ الميلاد',
    cityLabel: 'المدينة',
    genderAgeLabel: 'العمر والجنس',
    diabetesTypeLabel: 'نوع السكري',
    choosePatientTitle: 'اختر مراجعاً للمتابعة',
    choosePatientSub:
      'اختر مريضاً مرتبطاً من القائمة أدناه أو ارجع إلى سجل العملاء.',
    activityLevelLabel: 'مستوى النشاط',
    activityLevelUnspecified: 'غير محدد',
    workoutIntensityLabel: 'الشدة',
  },
  editPatient: {
    title: 'تعديل بيانات المريض والملف السريري',
    subtitle:
      'تحديث البيانات الشخصية وأرقام التواصل والأمراض المزمنة والحساسية ووضع رمضان والأدوية.',
    secIdentity: 'بيانات الهوية والتواصل',
    nameEnLabel: 'الاسم الكامل (بالإنجليزية) *',
    nameArLabel: 'الاسم الكامل (بالعربية)',
    phoneLabel: 'رقم الجوال (دولي E.164 أو محلي)',
    phonePh: '+00000000000',
    whatsappLabel: 'رقم واتساب',
    whatsappPh: '+00000000000',
    idTypeLabel: 'نوع الهوية',
    idTypeNationalId: 'الهوية الوطنية',
    idTypeIqama: 'الإقامة',
    nationalIdLabel: 'رقم الهوية الوطنية / الإقامة',
    nationalIdPh: '10xxxxxxxx',
    iqamaPh: '2xxxxxxxxx',
    cityLabel: 'المدينة',
    insuranceLabel: 'شركة التأمين الطبي',
    secVitalsBio: 'القياسات الحيوية والبيانات الأساسية',
    ageLabel: 'العمر *',
    weightLabel: 'الوزن (كجم) *',
    heightLabel: 'الطول (سم) *',
    genderLabel: 'الجنس',
    genderUnspecified: 'غير محدد',
    genderMale: 'ذكر',
    genderFemale: 'أنثى',
    dobLabel: 'تاريخ الميلاد',
    bloodTypeLabel: 'فصيلة الدم',
    bloodTypeUnspecified: 'غير محدد',
    secClinical: 'الأمراض المزمنة والحساسية ووضع رمضان',
    conditionsLabel: 'الأمراض المزمنة',
    diabetesTypeLabel: 'نوع السكري (اختياري)',
    diabetesTypeNone: 'غير محدد',
    activityLevelLabel: 'مستوى النشاط اليومي',
    activityLevelUnspecified: 'غير محدد',
    allergiesLabel: 'الحساسية (مفصولة بفاصلة)',
    allergiesPh: 'مثال: البنسلين، أدوية السلفا',
    ramadanLabel: 'وضع الصيام في رمضان',
    ramadanOnDesc: 'مفعّل — متابعة أمان الصيام وتنبيهات السحور والإفطار',
    ramadanOffDesc: 'غير مفعّل — مراقبة يومية قياسية',
    secMeds: 'الأدوية الموصوفة',
    addMedBtn: 'إضافة دواء',
    noMedsHint: 'لا توجد أدوية مسجلة حالياً. اضغط على "إضافة دواء" لإضافة وصفة.',
    medNameLabel: 'اسم الدواء *',
    medNamePh: 'مثال: Metformin',
    medDosageLabel: 'الجرعة *',
    medDosagePh: 'مثال: 500mg',
    medFreqLabel: 'التكرار',
    medTimingsLabel: 'أوقات الجرعات (مفصولة بفاصلة)',
    medTimingsPh: '08:00, 20:00',
    removeMedAria: 'حذف الدواء',
    saveBtn: 'حفظ تعديلات المريض',
    savingBtn: 'جاري حفظ التعديلات...',
    errNameRequired: 'الاسم الكامل للمريض (بالإنجليزية) مطلوب.',
    errAgeInvalid: 'يجب أن يكون العمر رقماً صحيحاً بين 1 و 120.',
    errWeightInvalid: 'يجب أن يكون الوزن رقماً صحيحاً أكبر من 0 وحتى 500 كجم.',
    errHeightInvalid: 'يجب أن يكون الطول رقماً صحيحاً بين 30 و 280 سم.',
    errPhoneInvalid: 'يجب أن يحتوي رقم الجوال على 7 أرقام على الأقل.',
    errWhatsappInvalid: 'يجب أن يحتوي رقم واتساب على 7 أرقام على الأقل.',
    errMedIncomplete: 'كل دواء يجب أن يحتوي على الاسم والجرعة.',
    errSaveFailed: 'تعذر تحديث بيانات المريض.',
  },
  account: {
    pageTitle: 'حساب الموظف والأمان',
    pageSubtitle: 'إدارة بيانات ملفك السريري، البريد الإلكتروني للمستشفى، وكلمة المرور.',
    rolePhysician: 'طبيب',
    roleHospitalAdmin: 'مسؤول مستشفى',
    hospitalLabel: 'المنشأة الطبية',
    facilityIdLabel: 'رمز المنشأة',
    profileSectionTitle: 'معلومات ملف الطاقم الطبي',
    profileSectionSubtitle:
      'تحديث الاسم الظاهر، المسمى الوظيفي، القسم الطبي، وبريد تسجيل الدخول.',
    nameLabel: 'الاسم الكامل',
    namePlaceholder: 'مثال: د. نادية كريم',
    titleLabel: 'المسمى الوظيفي',
    titlePlaceholder: 'مثال: استشارية أولى أمراض القلب',
    departmentLabel: 'القسم',
    departmentPlaceholder: 'مثال: أمراض القلب والرعاية المزمنة',
    emailLabel: 'البريد الإلكتروني الطبي',
    emailPlaceholder: 'name@example.invalid',
    saveProfileBtn: 'حفظ التغييرات',
    savingProfileBtn: 'جاري حفظ البيانات...',
    profileSaveSuccess: 'تم تحديث الملف الشخصي وتحديث رمز الجلسة بنجاح.',
    errProfileFieldsRequired: 'الاسم الكامل والمسمى الوظيفي والقسم حقول مطلوبة.',
    errEmailInvalid: 'يرجى إدخال بريد إلكتروني طبي صحيح.',
    errEmailConflict: 'يوجد حساب موظف آخر مسجل بهذا البريد الإلكتروني بالفعل.',
    errProfileSaveFailed: 'تعذر تحديث بيانات الملف الشخصي.',
    securitySectionTitle: 'تغيير كلمة المرور والأمان',
    securitySectionSubtitle:
      'تحديث كلمة مرور الحساب الطبي. يجب أن لا تقل عن 8 أحرف، ولا يتم تخزين كلمات المرور في المتصفح.',
    currentPasswordLabel: 'كلمة المرور الحالية',
    currentPasswordPlaceholder: 'أدخل كلمة المرور الحالية',
    newPasswordLabel: 'كلمة المرور الجديدة',
    newPasswordPlaceholder: '8 أحرف على الأقل',
    confirmPasswordLabel: 'تأكيد كلمة المرور الجديدة',
    confirmPasswordPlaceholder: 'أعد إدخال كلمة المرور الجديدة',
    passwordHint: 'استخدم 8 أحرف على الأقل (بحد أقصى 128 حرفاً).',
    togglePasswordAria: 'إظهار أو إخفاء كلمة المرور',
    changePasswordBtn: 'تحديث كلمة المرور',
    changingPasswordBtn: 'جاري تحديث كلمة المرور...',
    passwordChangeSuccess: 'تم تحديث كلمة المرور بنجاح.',
    errCurrentPasswordRequired: 'يرجى إدخال كلمة المرور الحالية.',
    errNewPasswordShort: 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.',
    errNewPasswordLong: 'يجب أن لا تتجاوز كلمة المرور الجديدة 128 حرفاً.',
    errPasswordsMismatch: 'كلمة المرور الجديدة وتأكيدها غير متطابقين.',
    errWrongCurrentPassword: 'كلمة المرور الحالية غير صحيحة.',
    errPasswordChangeFailed: 'تعذر تغيير كلمة المرور.',
    syncingAccount: 'جاري تحديث بيانات الحساب الطبي...',
  },
  reports: {
    studioTitle: 'مركز التقارير الطبية الذكية وتصدير PDF',
    studioSubtitle:
      'توليد ملخص طبي شامل بالذكاء الاصطناعي مع إمكانية تعديل التوصيات وتصدير ملف PDF رسمي.',
    regenerateBtn: 'إعادة التوليد بالذكاء الاصطناعي',
    synthesizingBtn: 'جاري إعداد التقرير الذكي...',
    downloadPdfBtn: 'تحميل ملف PDF',
    printBtn: 'طباعة / PDF ثنائي اللغة',
    scopeFull: 'التقرير السريري الشامل',
    scopeExecutive: 'ملخص الطبيب التنفيذي',
    scopeRamadan: 'تقرير أمان الصيام والتغذية',
    engineLabel: 'المحرك:',
    liveAiBadge: '(ذكاء اصطناعي حي)',
    heuristicBadge: '(توليد محلي مبني على القياسات)',
    reportFallbackNotice: 'خدمة الذكاء الاصطناعي الحية غير متاحة — تم إعداد التقرير محلياً من القياسات.',
    reportErrorNotice: 'تعذر توليد التقرير من خادم المستشفى.',
    noPatientsNotice: 'لا يوجد مرضى مرتبطون بالمستشفى حالياً.',
    selectPatientTitle: 'اختر مراجعاً لمركز التقارير السريرية الذكية',
    selectPatientSubtitle:
      'اختر أي مريض مرتبط أدناه لإعداد التقرير الطبي بالذكاء الاصطناعي وتصدير ملف PDF رسمي.',
    choosePatientContinueTitle: 'اختر مراجعاً للمتابعة',
    choosePatientContinueSub:
      'اختر مريضاً مرتبطاً من القائمة أدناه لفتح مركز التقارير أو ارجع إلى سجل العملاء.',
    searchPickerPlaceholder: 'تصفية المرضى بالاسم أو رقم الملف أو الجوال...',
    openReportStudioBtn: 'فتح مركز التقارير',
    downloadSuccessPrefix: 'تم تحميل ملف التقرير الطبي بصيغة PDF للمراجع',
    reportIdLabel: 'رقم التقرير:',
    generatedLabel: 'تاريخ الإنشاء:',
    attendingClinician: 'الطبيب المعالج',
    riskTierLabel: 'مستوى الخطورة السريرية',
    twinHealthScoreLabel: 'مؤشر التوأم الصحي',
    sec1Title: '1. بيانات المراجع والتحقق من الهوية والتواصل',
    sec2Title: '2. أحدث القياسات الحيوية المسجلة',
    sec3Title: '3. الملخص السريري الذكي (قابل للتعديل قبل التصدير)',
    sec4Title: '4. أبرز مؤشرات الخطر والاتجاهات',
    sec5Title: '5. الخطة والتوصيات العلاجية المقترحة',
    sleepTelemetryPrefix: 'مؤشرات النوم وفحص الأمان:',
    nutritionImpactPrefix: 'تأثير التغذية:',
    ramadanSafetyPrefix: 'تقييم أمان صيام رمضان:',
    preparedForPrefix: 'أُعد هذا التقرير للمراجع',
    ehRecordSuffix: 'السجل الطبي الإلكتروني بالمستشفى',
    signedPrefix: 'اعتماد وتوقيع:',
    nameLabel: 'الاسم:',
    mrnLabel: 'رقم الملف:',
    phoneLabel: 'الجوال:',
    ageGenderLabel: 'العمر / الجنس:',
    conditionsLabel: 'الأمراض المزمنة:',
    bloodTypeLabel: 'فصيلة الدم:',
    allergiesLabel: 'الحساسية:',
    cityLabel: 'المدينة:',
    bpLabel: 'ضغط الدم',
    glucoseLabel: 'سكر الدم',
    restingHrLabel: 'نبض الراحة',
    spo2Label: 'الأكسجين',
    sleepLabel: 'النوم',
    stepsLabel: 'الخطوات',
  },
  alerts: {
    title: 'تنبيهات الطوارئ وتصعيد المخاطر',
    subtitle:
      'تنبيهات فحص الأمان الفورية، توقعات الخطورة بالذكاء الاصطناعي، وإشعارات واتساب للعائلة.',
    activeCountSuffix: 'نشط',
    familyWhatsappDispatched: 'تم إرسال واتساب للعائلة',
    channelsPrefix: 'القنوات:',
    emptyTitle: 'لا توجد تنبيهات مسجلة لهذا المستشفى حتى الآن.',
    emptyFilteredTitle: 'لا توجد تنبيهات تطابق التصفية المحددة.',
    resetFiltersBtn: 'إعادة ضبط التصفية',
    showingCount: 'عرض',
    ofTotal: 'من',
    sortByLabel: 'الترتيب حسب',
    groupByLabel: 'التجميع حسب',
    filterLabel: 'تصفية',
    sortOptions: {
      time_desc: 'الأحدث أولاً',
      time_asc: 'الأقدم أولاً',
      severity_desc: 'الخطورة (طارئ ← معلومات)',
      type: 'نوع الطوارئ / التنبيه',
      user: 'اسم المراجع (أ-ي)',
      family_pending: 'غير المبلّغ عائلتهم أولاً',
      unacked_first: 'غير المعتمد أولاً',
    },
    groupOptions: {
      none: 'قائمة مسطحة (بدون تجميع)',
      type: 'حسب نوع الطوارئ / التنبيه',
      user: 'حسب المراجع',
      severity: 'حسب درجة الخطورة',
      status: 'حسب الحالة (نشط / مراجع)',
    },
    filterOptions: {
      all: 'جميع التنبيهات',
      sos_and_checkin: 'SOS وفوات الاطمئنان',
      unacknowledged: 'غير معتمدة',
      family_not_notified: 'لم تُبلغ العائلة',
    },
    groupStatusActive: 'نشط / بانتظار المراجعة',
    groupStatusReviewed: 'تمت المراجعة والاعتماد',
    sourceManualSos: 'ضغط زر الطوارئ SOS',
    sourceAutoMissedCheckin: 'فوات فحص الاطمئنان التلقائي',
    sourceClinicalAi: 'رصد الذكاء الاصطناعي السريري',
    sourceManualHospitalPing: 'تواصل الفريق الطبي',
    familyNotifiedBadge: 'تم إبلاغ العائلة',
    familyNotNotifiedBadge: 'لم يتم إبلاغ العائلة',
    notifiedByPrefix: 'بواسطة',
    notifyFamilyBtn: 'إبلاغ العائلة',
    renotifyFamilyBtn: 'إعادة إبلاغ العائلة',
    notifyingFamilyBtn: 'جاري الإبلاغ...',
    deliverySentBadge: 'تم التسليم',
    deliveryPending: 'قبل المزود الرسالة؛ لم يتم تأكيد وصولها إلى المستلم.',
    deliveryDetails: 'تفاصيل التسليم:',
    deliveryUnconfigured:
      'مزود واتساب أو البريد غير مهيأ — افتح واتساب ويب أو أكّد الإبلاغ اليدوي.',
    deliveryFailed:
      'تعذر الإرسال التلقائي — افتح واتساب ويب أو أكّد الإبلاغ اليدوي.',
    noContactsOnFile: 'لا توجد جهات اتصال عائلية مسجلة لهذا المريض.',
    openWhatsappWeb: 'فتح واتساب ويب',
    markManualNotifiedBtn: 'تأكيد الإبلاغ اليدوي',
    markingManualBtn: 'جاري التأكيد...',
    manualNotifiedSaved: 'تم تأكيد الإبلاغ اليدوي',
  },
  charts: {
    bpSys: 'الضغط الانقباضي (mmHg)',
    bpDia: 'الضغط الانبساطي (mmHg)',
    glucose: 'سكر الدم (mg/dL)',
    restingBpm: 'نبض الراحة (BPM)',
    aiRisk: 'خطر AI (%)',
    sleepHours: 'النوم (ساعات)',
    steps: 'الخطوات اليومية',
    activeCalories: 'السعرات النشطة (سعرة)',
  },
  aiChat: {
    pageTitle: 'المساعد السريري الذكي للمستشفى',
    pageSubtitle:
      'اسأل أسئلة سريرية شاملة عبر جميع المرضى المرتبطين، فرز الحالات الحرجة، ومراجعة أمان صيام رمضان.',
    globalTitle: 'المساعد الطبي',
    globalSubtitle: 'مستند إلى بيانات جميع التوائم الصحية للمرضى والتنبيهات المباشرة',
    patientTitle: 'المساعد السريري لتوأم المريض',
    patientSubtitle: 'مستند حصرياً إلى القراءات الحيوية والحركة والنوم والتغذية وملاحظات هذا المريض',
    liveAiBadge: 'AI حي',
    offlineEngineBadge: 'المحرك السريري المحلي',
    proposedActionsLabel: 'إجراءات مقترحة',
    clearChatBtn: 'مسح المحادثة',
    cohortCountLabel: 'المرضى المرتبطون',
    highRiskCountLabel: 'خطورة مرتفعة / حرجة',
    activeAlertsCountLabel: 'التنبيهات النشطة',
    ramadanCountLabel: 'وضع رمضان',
    emptyGlobalHint:
      'اسأل عن أولويات الفرز عالية الخطورة، التنبيهات النشطة، أمان صيام رمضان، أو اتجاهات النوم والحركة في المستشفى.',
    emptyPatientHint:
      'اسأل عن مسار ضغط الدم والسكر لهذا المريض، الالتزام بالأدوية، تمارين Health Connect، التغذية، أو أمان رمضان.',
    suggestedPromptsLabel: 'أسئلة سريرية مقترحة',
    followUpsLabel: 'متابعات مقترحة',
    referencedPatientsLabel: 'المرضى المشار إليهم',
    opensInNewTab: 'يفتح في تبويب جديد',
    placeholderGlobal: 'اسأل عن مرضى المستشفى (مثال: من هم المرضى ذوو الخطورة الحرجة اليوم؟)',
    placeholderPatient: 'اسأل عن التوأم الصحي لهذا المريض أو أدويته أو أمان الصيام...',
    sendBtn: 'إرسال',
    sendingBtn: 'جاري التحليل...',
    analyzingText: 'جاري تحليل قياسات التوأم الصحي السريرية...',
    loadingHistory: 'جاري استرجاع سجل المحادثة المحفوظة...',
    historyLoadError: 'تعذر تحميل سجل المحادثة المحفوظة.',
    clearErrorDefault: 'تعذر مسح سجل المحادثة المحفوظة.',
    errorDefault: 'تعذر الاتصال بالمساعد الذكي للمستشفى حالياً.',
    retryBtn: 'إعادة المحاولة',
    youLabel: 'الطبيب',
    assistantLabel: 'المساعد الطبي DHT',
    globalPrompts: [
      'من هم المرضى ذوو الخطورة الحرجة اليوم ويحتاجون تواصلاً فورياً؟',
      'لخّص التنبيهات غير المعتمدة وحالات فوات فحص الاطمئنان.',
      'راجع أمان الصيام في رمضان عبر المرضى المفعّلين.',
      'أي المرضى يسجلون انخفاضاً في النشاط الحركي أو جودة النوم؟',
    ],
    patientPrompts: [
      'لخّص مسار ضغط الدم وسكر الدم ونسبة الخطر لهذا المريض.',
      'هل الصيام في رمضان آمن سريرياً لهذا المريض حالياً؟',
      'حلّل بيانات الحركة والسعرات النشطة وجلسات التمرين من Health Connect.',
      'راجع تأثير الصوديوم والكربوهيدرات في الوجبات وجودة النوم.',
    ],
  },
};

export const MESSAGES: Record<Locale, Messages> = { en, ar };

export function translateCondition(c: Condition, locale: Locale): string {
  if (locale === 'en') {
    switch (c) {
      case 'hypertension':
        return 'Hypertension';
      case 'diabetes':
        return 'Diabetes';
      case 'heart_disease':
        return 'Heart Disease';
    }
  }
  switch (c) {
    case 'hypertension':
      return 'ارتفاع ضغط الدم';
    case 'diabetes':
      return 'السكري';
    case 'heart_disease':
      return 'أمراض القلب';
  }
}

export function translateDiabetesType(dt: DiabetesType, locale: Locale): string {
  if (locale === 'en') {
    switch (dt) {
      case 'type_1':
        return 'Type 1 Diabetes';
      case 'type_2':
        return 'Type 2 Diabetes';
      case 'prediabetes':
        return 'Prediabetes';
      case 'gestational':
        return 'Gestational Diabetes';
    }
  }
  switch (dt) {
    case 'type_1':
      return 'السكري النوع الأول';
    case 'type_2':
      return 'السكري النوع الثاني';
    case 'prediabetes':
      return 'ما قبل السكري';
    case 'gestational':
      return 'سكري الحمل';
  }
}

export function translateRiskLevel(
  level: 'low' | 'moderate' | 'high' | 'critical' | AlertLevel,
  locale: Locale
): string {
  if (locale === 'en') return level.toUpperCase();
  switch (level) {
    case 'critical':
      return 'حرج';
    case 'emergency':
      return 'طارئ';
    case 'high':
      return 'مرتفع';
    case 'moderate':
    case 'warning':
      return 'متوسط';
    case 'low':
    case 'info':
      return 'منخفض';
  }
}

export function translateFrequency(freq: Medication['frequency'], locale: Locale): string {
  if (locale === 'en') {
    switch (freq) {
      case 'once_daily':
        return 'Once daily';
      case 'twice_daily':
        return 'Twice daily';
      case 'three_times_daily':
        return '3 times daily';
      case 'as_needed':
        return 'As needed';
    }
  }
  switch (freq) {
    case 'once_daily':
      return 'مرة يومياً';
    case 'twice_daily':
      return 'مرتين يومياً';
    case 'three_times_daily':
      return '3 مرات يومياً';
    case 'as_needed':
      return 'عند اللزوم';
  }
}

export function translateMealType(meal: MealType, locale: Locale): string {
  if (locale === 'en') {
    switch (meal) {
      case 'suhoor':
        return 'Suhoor';
      case 'iftar':
        return 'Iftar';
      case 'breakfast':
        return 'Breakfast';
      case 'lunch':
        return 'Lunch';
      case 'dinner':
        return 'Dinner';
      case 'snack':
        return 'Snack';
    }
  }
  switch (meal) {
    case 'suhoor':
      return 'السحور';
    case 'iftar':
      return 'الإفطار';
    case 'breakfast':
      return 'الفطور';
    case 'lunch':
      return 'الغداء';
    case 'dinner':
      return 'العشاء';
    case 'snack':
      return 'وجبة خفيفة';
  }
}

export function translateChannel(ch: NotificationChannel, locale: Locale): string {
  if (locale === 'en') {
    switch (ch) {
      case 'push':
        return 'Push';
      case 'whatsapp':
        return 'WhatsApp';
      case 'sms':
        return 'SMS';
      case 'email':
        return 'Email';
    }
  }
  switch (ch) {
    case 'push':
      return 'إشعار فوري';
    case 'whatsapp':
      return 'واتساب';
    case 'sms':
      return 'رسالة SMS';
    case 'email':
      return 'بريد';
  }
}

export function translateCheckInStatus(
  st: 'responded' | 'paused_sleeping' | 'missed' | undefined,
  locale: Locale
): string {
  if (locale === 'en') {
    switch (st) {
      case 'missed':
        return 'Missed Check-In';
      case 'paused_sleeping':
        return 'Paused (Sleeping)';
      default:
        return 'Responded';
    }
  }
  switch (st) {
    case 'missed':
      return 'لم يرد (فائت)';
    case 'paused_sleeping':
      return 'متوقف أثناء النوم';
    default:
      return 'تمت الاستجابة';
  }
}

export function translateGender(gender: 'male' | 'female' | undefined, locale: Locale): string {
  if (!gender) return '--';
  if (locale === 'en') return gender === 'male' ? 'Male' : 'Female';
  return gender === 'male' ? 'ذكر' : 'أنثى';
}

export function translateModelPhase(phase: PredictionPhase | undefined, locale: Locale): string {
  if (locale === 'en') {
    return phase === 'personalized_lstm' ? 'Personalized LSTM' : 'Ai Baseline';
  }
  return phase === 'personalized_lstm' ? 'نموذج LSTM الشخصي' : 'مرحلة الأساس Gemini';
}

export function translateExerciseType(type: ExerciseType, locale: Locale): string {
  if (locale === 'en') {
    switch (type) {
      case 'walking':
        return 'Walking';
      case 'running':
        return 'Running';
      case 'cycling':
        return 'Cycling';
      case 'strength':
        return 'Strength';
      case 'swimming':
        return 'Swimming';
      case 'yoga':
        return 'Yoga & Mobility';
      case 'other':
        return 'Workout';
    }
  }
  switch (type) {
    case 'walking':
      return 'مشي';
    case 'running':
      return 'جري';
    case 'cycling':
      return 'ركوب الدراجة';
    case 'strength':
      return 'تمارين قوة';
    case 'swimming':
      return 'سباحة';
    case 'yoga':
      return 'يوغا ومرونة';
    case 'other':
      return 'تمرين';
  }
}

export function translateActivityLevel(
  level: ActivityLevel | undefined,
  locale: Locale
): string {
  if (!level) return locale === 'ar' ? 'غير محدد' : 'Unspecified';
  if (locale === 'en') {
    switch (level) {
      case 'low':
        return 'Low';
      case 'moderate':
        return 'Moderate';
      case 'high':
        return 'High';
    }
  }
  switch (level) {
    case 'low':
      return 'منخفض';
    case 'moderate':
      return 'متوسط';
    case 'high':
      return 'مرتفع';
  }
}

export function translateIdType(idType: NationalIdType | undefined, locale: Locale): string {
  if (idType === 'iqama') {
    return locale === 'ar' ? 'الإقامة' : 'Iqama';
  }
  return locale === 'ar' ? 'الهوية الوطنية' : 'National ID';
}

export function translateStaffRole(
  role: HospitalStaffSession['role'],
  locale: Locale
): string {
  return MESSAGES[locale].roleBadges[role];
}

export function translateAlertTriggerSource(
  source: AlertTriggerSource,
  locale: Locale
): string {
  const m = MESSAGES[locale].alerts;
  switch (source) {
    case 'manual_sos_button':
      return m.sourceManualSos;
    case 'auto_missed_checkin':
      return m.sourceAutoMissedCheckin;
    case 'manual_hospital_ping':
      return m.sourceManualHospitalPing;
    case 'clinical_ai':
    default:
      return m.sourceClinicalAi;
  }
}
