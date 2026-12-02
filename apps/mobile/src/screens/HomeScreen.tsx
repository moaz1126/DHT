import type {
  ActivityLevel,
  Alert,
  CheckInConfig,
  CheckInEvent,
  DailyPrediction,
  EmergencyContact,
  ExerciseSession,
  FeatureToggles,
  HealthConnectStatus,
  HealthReading,
  SleepSession,
} from '@dht/types';
import { IconBadge } from '../components/AndroidUi.js';
import { strings, type Lang } from '../i18n/translations.js';
import type { LogMetricKey } from './LogVitalsScreen.js';

interface Props {
  lang: Lang;
  userName: string;
  profileActivityLevel?: ActivityLevel;
  latestReading: HealthReading | null;
  latestSleep?: SleepSession;
  prediction: DailyPrediction | null;
  alerts: Alert[];
  recentSessions: ExerciseSession[];
  hcStatus: HealthConnectStatus;
  hcSimulated?: boolean;
  hcSyncing?: boolean;
  hcNotice?: { ok: boolean; text: string } | null;
  features: FeatureToggles;
  checkInConfig: CheckInConfig;
  pendingCheckIns: CheckInEvent[];
  currentlySleeping: boolean;
  emergencyContacts: EmergencyContact[];
  lastCheckInReply?: string;
  checkInBusy?: boolean;
  sosBusy?: boolean;
  onSyncHealthConnect: () => void;
  onConfirmCheckIn: () => void;
  onTriggerSos: () => void;
  onQuickLogMetric: (metric: LogMetricKey) => void;
  onOpenChat: () => void;
  onOpenWellness: () => void;
  onOpenFamilySettings: () => void;
}

const SPARK_BP = [9, 11, 13, 12, 14, 12, 13];
const SPARK_GL = [12, 11, 10, 11, 10, 9, 10];
const SPARK_HR = [10, 10, 9, 11, 10, 9, 10];
const SPARK_MV = [8, 12, 16, 11, 17, 14, 14];

function MiniSparkline({ bars, color }: { bars: number[]; color: string }) {
  return (
    <view className="dht-spark-row">
      {bars.map((px, i) => (
        <view
          key={i}
          className="dht-spark-bar"
          style={{
            height: `${px}px`,
            backgroundColor: i === bars.length - 1 ? color : '#E2E8F0',
          }}
        />
      ))}
    </view>
  );
}

export function HomeScreen({
  lang,
  userName,
  profileActivityLevel,
  latestReading,
  latestSleep,
  prediction,
  alerts,
  recentSessions,
  hcStatus,
  hcSimulated,
  hcSyncing,
  hcNotice,
  features,
  checkInConfig,
  pendingCheckIns,
  currentlySleeping,
  emergencyContacts,
  lastCheckInReply,
  checkInBusy,
  sosBusy,
  onSyncHealthConnect,
  onConfirmCheckIn,
  onTriggerSos,
  onQuickLogMetric,
  onOpenChat,
  onOpenWellness,
  onOpenFamilySettings,
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  const trainingDays = prediction?.trainingDaysCount ?? 0;
  const trainingPct = Math.min(100, Math.round((trainingDays / 14) * 100));

  const bpSys = latestReading?.bpSystolic;
  const bpDia = latestReading?.bpDiastolic;
  const glucoseVal = latestReading?.glucoseMgDl;
  const hrVal = latestReading?.restingBpm ?? latestReading?.bpm;

  const bpHigh =
    (bpSys !== undefined && bpSys >= 140) || (bpDia !== undefined && bpDia >= 90);
  const glHigh =
    glucoseVal !== undefined && (glucoseVal >= 140 || glucoseVal < 75);
  const hrHigh = hrVal !== undefined && hrVal >= 95;

  const scoreStatus = prediction
    ? prediction.healthScore >= 70
      ? t.statusStable
      : prediction.healthScore >= 45
        ? t.statusWatch
        : t.statusHighRisk
    : t.statusPendingScore;

  const forecastNarrative = prediction
    ? isRtl && prediction.geminiNarrativeAr
      ? prediction.geminiNarrativeAr
      : prediction.geminiNarrative
    : t.noForecastYet;

  const forecastActions = prediction
    ? isRtl && prediction.recommendedActionsAr?.length
      ? prediction.recommendedActionsAr
      : prediction.recommendedActions
    : [];

  const nextStepText = forecastActions[0]
    ? forecastActions[0]
    : !latestReading
      ? t.nextStepLogVitals
      : t.nextStepAllGood;

  const latestWorkout =
    recentSessions[0] ?? latestReading?.exerciseSessions?.[0];
  const effectiveActivityLevel =
    latestReading?.activityLevel ?? profileActivityLevel;

  const prioritizedAlerts = [
    ...alerts.filter((a) => !a.acknowledgedAt),
    ...alerts.filter((a) => Boolean(a.acknowledgedAt)),
  ].slice(0, 3);

  return (
    <scroll-view className="dht-scroll" scroll-orientation="vertical">
      <view className="dht-scroll-inner">
        {/* Emerald Hero Health Score Card */}
        <view className="dht-hero-card">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <view className="dht-flex-text-col" style={{ marginLeft: '0px', marginRight: '10px' }}>
              <text
                className="dht-hero-label"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.hello}
                {isRtl ? '، ' : ', '}
                {userName}
              </text>
              <text
                className="dht-hero-title"
                style={{ textAlign: isRtl ? 'right' : 'left' }}
              >
                {t.healthScore}
              </text>
              <view
                className="dht-pill-row"
                style={{ justifyContent: isRtl ? 'flex-end' : 'flex-start' }}
              >
                <view className="dht-hero-pill">
                  <text className="dht-hero-pill-text">● {scoreStatus}</text>
                </view>
              </view>
            </view>

            <view className="dht-hero-score-badge">
              <text className="dht-hero-score-num">
                {prediction ? prediction.healthScore : '--'}
              </text>
              <text className="dht-hero-score-sub">{t.outOf100}</text>
            </view>
          </view>

          <view
            className="dht-row"
            style={{ marginTop: '14px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <text className="dht-hero-label">{t.personalModelProgress}</text>
            <text className="dht-hero-label">
              {trainingDays}/14 {t.daysLabel}
            </text>
          </view>
          <view className="dht-progress-track">
            <view
              className="dht-progress-fill"
              style={{ width: `${trainingPct}%` }}
            />
          </view>
          <text
            className="dht-hero-label"
            style={{ marginTop: '6px', textAlign: isRtl ? 'right' : 'left' }}
          >
            {prediction?.phase === 'personalized_lstm'
              ? `● ${t.modelPhaseLstm}`
              : `● ${t.modelPhaseBaseline}`}
          </text>
        </view>

        {/* Sleep-Aware Safety Check-In (top priority) */}
        {features.emergencyCheckin && checkInConfig.enabled && (
          <view className="dht-card-warn">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              <IconBadge glyph="♥" bgColor="#FEE2E2" textColor="#B91C1C" />
              <view className="dht-flex-text-col">
                <text
                  className="dht-card-title"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {t.safetyCheckInTitle}
                </text>
                <text
                  className="dht-muted"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {currentlySleeping
                    ? `😴 ${t.sleepingNowBadge} (${checkInConfig.sleepStart}–${checkInConfig.sleepEnd})`
                    : checkInConfig.sleepAware
                      ? `${t.periodChips[checkInConfig.intervalHours]} • ${checkInConfig.gracePeriodMinutes} ${t.graceMinSuffix} • ${t.sleepAwarePrefix} (${checkInConfig.sleepStart}–${checkInConfig.sleepEnd})`
                      : `${t.periodChips[checkInConfig.intervalHours]} • ${checkInConfig.gracePeriodMinutes} ${t.graceMinSuffix}`}
                </text>
              </view>
            </view>

            {pendingCheckIns.length > 0 ? (
              <view
                className="dht-card-error"
                style={{ marginTop: '10px', marginBottom: '0px', padding: '10px 12px' }}
              >
                <text
                  className="dht-body"
                  style={{
                    color: '#B91C1C',
                    fontWeight: '700',
                    textAlign: isRtl ? 'right' : 'left',
                  }}
                >
                  ⚠ {t.pendingCheckInDue} ({t.checkInReasons[pendingCheckIns[0].triggerReason]})
                </text>
              </view>
            ) : null}

            <view
              className="dht-row"
              style={{
                marginTop: '10px',
                flexDirection: isRtl ? 'row-reverse' : 'row',
              }}
            >
              <view
                className="dht-flex-text-col"
                style={{
                  marginLeft: isRtl ? '8px' : '0px',
                  marginRight: isRtl ? '0px' : '8px',
                }}
              >
                <text
                  className="dht-muted"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {emergencyContacts.length > 0
                    ? `✆ ${emergencyContacts.length} ${t.familyContactsLinked}`
                    : `⚠ ${t.noFamilyContacts}`}
                </text>
              </view>
              {/* <view className="dht-pill-compact" bindtap={onOpenFamilySettings}>
                <text className="dht-pill-text-active">{t.manageFamilyBtn}</text>
              </view> */}
            </view>

            {lastCheckInReply ? (
              <text
                className="dht-body"
                style={{
                  marginTop: '8px',
                  color: '#92400E',
                  fontWeight: '600',
                  textAlign: isRtl ? 'right' : 'left',
                }}
              >
                {t.lastCheckInPrefix} {lastCheckInReply}
              </text>
            ) : null}

            <view
              className="dht-btn-dark"
              style={{ width: '100%', marginTop: '10px', opacity: checkInBusy ? 0.65 : 1 }}
              bindtap={onConfirmCheckIn}
            >
              <text className="dht-btn-text">
                {checkInBusy ? t.confirmingBtn : `✓ ${t.imOkBtn}`}
              </text>
            </view>
          </view>
        )}

        {/* Fast 1-Tap Emergency SOS Strip (visible immediately without scrolling) */}
        <view
          className="dht-fast-sos-strip"
          style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          <view className="dht-fast-sos-icon">
            <text style={{ fontSize: '18px' }}>🆘</text>
          </view>
          <view
            className="dht-flex-text-col"
            style={{ marginLeft: '8px', marginRight: '8px' }}
          >
            <text
              className="dht-fast-sos-title"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
            >
              {t.fastSosTitle}
            </text>
            <text
              className="dht-fast-sos-sub"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
            >
              {t.fastSosSubtitle}
            </text>
          </view>
          <view
            className="dht-fast-sos-btn"
            style={{ opacity: sosBusy ? 0.65 : 1 }}
            bindtap={() => {
              if (!sosBusy) onTriggerSos();
            }}
          >
            <text className="dht-fast-sos-btn-text">
              {sosBusy ? t.sendingSosBtn : `🆘 ${t.fastSosBtn}`}
            </text>
          </view>
        </view>

        {/* Quick Actions Strip */}
        <text
          className="dht-section-label"
          style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '0px' }}
        >
          {t.quickActionsTitle}
        </text>
        <view
          className="dht-qa-row"
          style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          <view className="dht-qa-btn" bindtap={() => onQuickLogMetric('bp')}>
            <view className="dht-qa-icon" style={{ backgroundColor: '#FEE2E2' }}>
              <text style={{ color: '#DC2626', fontSize: '15px' }}>♥</text>
            </view>
            <text className="dht-qa-label">{t.qaLogBp}</text>
          </view>

          <view className="dht-qa-btn" bindtap={() => onQuickLogMetric('glucose')}>
            <view className="dht-qa-icon" style={{ backgroundColor: '#FEF3C7' }}>
              <text style={{ color: '#D97706', fontSize: '15px' }}>💧</text>
            </view>
            <text className="dht-qa-label">{t.qaLogSugar}</text>
          </view>

          <view className="dht-qa-btn" bindtap={onSyncHealthConnect}>
            <view className="dht-qa-icon" style={{ backgroundColor: '#DCFCE7' }}>
              <text style={{ color: '#15803D', fontSize: '15px' }}>⇄</text>
            </view>
            <text className="dht-qa-label">{hcSyncing ? '...' : t.qaSyncHc}</text>
          </view>

          <view className="dht-qa-btn" bindtap={onOpenChat}>
            <view className="dht-qa-icon" style={{ backgroundColor: '#D1FAE5' }}>
              <text style={{ color: '#047857', fontSize: '15px' }}>✦</text>
            </view>
            <text className="dht-qa-label">{t.qaAskAi}</text>
          </view>
        </view>

        {/* Today's Vitals 2x2 Bento Grid */}
        <view
          className="dht-row"
          style={{ marginTop: '2px', marginBottom: '8px', flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          <text className="dht-section-label" style={{ marginTop: '0px', marginBottom: '0px' }}>
            {t.vitalsTitle}
          </text>
          <text className="dht-muted">{t.tapToLogHint}</text>
        </view>

        <view
          className="dht-grid-row"
          style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          {/* Blood Pressure Tile */}
          <view className="dht-vital-tile" bindtap={() => onQuickLogMetric('bp')}>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <IconBadge glyph="♥" bgColor="#FEE2E2" textColor="#DC2626" />
              <view
                className="dht-vital-status"
                style={{ backgroundColor: bpHigh ? '#FEE2E2' : '#DCFCE7' }}
              >
                <text
                  style={{
                    fontSize: '10px',
                    fontWeight: '700',
                    color: bpHigh ? '#DC2626' : '#15803D',
                  }}
                >
                  {bpSys !== undefined ? (bpHigh ? t.statusElevated : t.statusNormal) : '--'}
                </text>
              </view>
            </view>
            <text className="dht-vital-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.bloodPressure}
            </text>
            <text className="dht-vital-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {bpSys ?? '--'}/{bpDia ?? '--'}
            </text>
            <text className="dht-vital-unit" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.unitMmHg}
            </text>
            <MiniSparkline bars={SPARK_BP} color={bpHigh ? '#EF4444' : '#22C55E'} />
          </view>

          {/* Glucose Tile */}
          <view className="dht-vital-tile" bindtap={() => onQuickLogMetric('glucose')}>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <IconBadge glyph="💧" bgColor="#FEF3C7" textColor="#D97706" />
              <view
                className="dht-vital-status"
                style={{ backgroundColor: glHigh ? '#FEF3C7' : '#DCFCE7' }}
              >
                <text
                  style={{
                    fontSize: '10px',
                    fontWeight: '700',
                    color: glHigh ? '#B45309' : '#15803D',
                  }}
                >
                  {glucoseVal !== undefined ? (glHigh ? t.statusElevated : t.statusNormal) : '--'}
                </text>
              </view>
            </view>
            <text className="dht-vital-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.glucose}
            </text>
            <text className="dht-vital-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {glucoseVal ?? '--'}
            </text>
            <text className="dht-vital-unit" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.unitMgDl}
            </text>
            <MiniSparkline bars={SPARK_GL} color={glHigh ? '#F59E0B' : '#22C55E'} />
          </view>
        </view>

        <view
          className="dht-grid-row"
          style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          {/* Resting BPM Tile */}
          <view className="dht-vital-tile" bindtap={() => onQuickLogMetric('heart')}>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <IconBadge glyph="〰" bgColor="#FCE7F3" textColor="#DB2777" />
              <view
                className="dht-vital-status"
                style={{ backgroundColor: hrHigh ? '#FEE2E2' : '#DCFCE7' }}
              >
                <text
                  style={{
                    fontSize: '10px',
                    fontWeight: '700',
                    color: hrHigh ? '#DC2626' : '#15803D',
                  }}
                >
                  {hrVal !== undefined ? (hrHigh ? t.statusElevated : t.statusNormal) : '--'}
                </text>
              </view>
            </view>
            <text className="dht-vital-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.restingBpm}
            </text>
            <text className="dht-vital-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {hrVal ?? '--'}
            </text>
            <text className="dht-vital-unit" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.unitBpm}
            </text>
            <MiniSparkline bars={SPARK_HR} color="#10B981" />
          </view>

          {/* Steps & Sleep Tile */}
          <view className="dht-vital-tile" bindtap={() => onQuickLogMetric('steps')}>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <IconBadge glyph="🏃" bgColor="#DCFCE7" textColor="#15803D" />
              <view
                className="dht-vital-status"
                style={{
                  backgroundColor:
                    effectiveActivityLevel === 'low' ? '#FEF3C7' : '#DCFCE7',
                }}
              >
                <text
                  style={{
                    fontSize: '10px',
                    fontWeight: '700',
                    color: effectiveActivityLevel === 'low' ? '#B45309' : '#15803D',
                  }}
                >
                  {effectiveActivityLevel
                    ? t.activityLevelShort[effectiveActivityLevel]
                    : latestReading?.steps !== undefined
                      ? t.statusGreat
                      : '--'}
                </text>
              </view>
            </view>
            <text className="dht-vital-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.movement}
            </text>
            <text className="dht-vital-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {latestReading?.steps !== undefined
                ? latestReading.steps.toLocaleString()
                : effectiveActivityLevel
                  ? t.activityLevelShort[effectiveActivityLevel]
                  : '--'}
            </text>
            <text className="dht-vital-unit" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {latestReading?.activeCaloriesKcal !== undefined ||
              latestReading?.distanceKm !== undefined
                ? `${latestReading.activeCaloriesKcal ?? 0} ${t.kcal} • ${latestReading.distanceKm ?? 0} ${t.kmUnit}`
                : latestReading?.steps === undefined && effectiveActivityLevel
                  ? latestSleep
                    ? `${t.sleepSnapshot}: ${(latestSleep.durationMinutes / 60).toFixed(1)}${t.hoursShort}`
                    : t.activityLevelLabel
                  : latestSleep
                    ? `${t.sleepSnapshot}: ${(latestSleep.durationMinutes / 60).toFixed(1)}${t.hoursShort}`
                    : t.stepsToday}
            </text>
            <MiniSparkline bars={SPARK_MV} color="#22C55E" />
          </view>
        </view>

        {/* Movement & Calories Burned Summary Card */}
        <view className="dht-card">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: effectiveActivityLevel ? '6px' : '10px' }}
          >
            <IconBadge glyph="🔥" bgColor="#DCFCE7" textColor="#15803D" />
            <view className="dht-flex-text-col">
              <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.movementSummaryTitle}
              </text>
              <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestSleep
                  ? `${t.sleepSnapshot}: ${(latestSleep.durationMinutes / 60).toFixed(1)}${t.hoursShort}`
                  : t.movementWellnessSub}
              </text>
            </view>
            <view className="dht-pill-compact" bindtap={onOpenWellness}>
              <text className="dht-pill-text-active">{t.viewWorkoutsBtn}</text>
            </view>
          </view>

          {effectiveActivityLevel ? (
            <view
              className="dht-pill-row"
              style={{
                justifyContent: isRtl ? 'flex-end' : 'flex-start',
                marginTop: '0px',
                marginBottom: '10px',
              }}
            >
              <view
                className="dht-vital-status"
                style={{
                  backgroundColor:
                    effectiveActivityLevel === 'low' ? '#FEF3C7' : '#DCFCE7',
                  padding: '4px 10px',
                }}
              >
                <text
                  style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    color: effectiveActivityLevel === 'low' ? '#B45309' : '#15803D',
                  }}
                >
                  {t.activityLevelLabel}: {t.activityLevelShort[effectiveActivityLevel]}
                </text>
              </view>
            </view>
          ) : null}

          <view
            className="dht-grid-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '8px' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.stepsLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.steps !== undefined
                  ? `${latestReading.steps.toLocaleString()} ${t.stepsToday}`
                  : '--'}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.activeCaloriesLabel}
              </text>
              <text
                className="dht-mini-stat-val"
                style={{ textAlign: isRtl ? 'right' : 'left', color: '#15803D' }}
              >
                {latestReading?.activeCaloriesKcal !== undefined
                  ? `${latestReading.activeCaloriesKcal} ${t.kcal}`
                  : '--'}
              </text>
            </view>
          </view>

          <view
            className="dht-grid-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: latestWorkout ? '8px' : '0px' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.distanceLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.distanceKm !== undefined
                  ? `${latestReading.distanceKm} ${t.kmUnit}`
                  : '--'}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.activeMinutesLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.activeMinutes !== undefined
                  ? `${latestReading.activeMinutes} ${t.minutesShort}`
                  : '--'}
              </text>
            </view>
          </view>

          {latestWorkout ? (
            <view
              className="dht-card-soft-green"
              style={{ marginBottom: '0px', padding: '10px 12px' }}
              bindtap={onOpenWellness}
            >
              <text
                className="dht-settings-title"
                style={{ color: '#15803D', textAlign: isRtl ? 'right' : 'left' }}
              >
                🏃 {t.latestWorkoutLabel}: {latestWorkout.customLabel || latestWorkout.title}
              </text>
              <text
                className="dht-muted"
                style={{ marginTop: '2px', textAlign: isRtl ? 'right' : 'left' }}
              >
                {[
                  `${latestWorkout.durationMinutes} ${t.minutesShort}`,
                  `${latestWorkout.caloriesBurned} ${t.kcal}`,
                  latestWorkout.intensity
                    ? `${t.workoutIntensityLabel}: ${t.activityLevelShort[latestWorkout.intensity]}`
                    : '',
                  latestWorkout.distanceKm !== undefined
                    ? `${latestWorkout.distanceKm} ${t.kmUnit}`
                    : '',
                  latestWorkout.avgBpm !== undefined
                    ? `${latestWorkout.avgBpm} ${t.unitBpm}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </text>
            </view>
          ) : null}
        </view>

        {/* Tomorrow's AI Forecast */}
        {features.aiPredictions && (
          <view className="dht-card-soft-green">
            <text
              className="dht-card-title"
              style={{ textAlign: isRtl ? 'right' : 'left', color: '#15803D' }}
            >
              ✦ {t.tomorrowForecast}
            </text>
            <text
              className="dht-body"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
            >
              {forecastNarrative}
            </text>
            {forecastActions.length > 0 ? (
              <view
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  marginTop: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid #BBF7D0',
                }}
              >
                <text
                  className="dht-settings-title"
                  style={{ color: '#15803D', marginBottom: '4px', textAlign: isRtl ? 'right' : 'left' }}
                >
                  {t.recommendedActionsTitle}
                </text>
                {forecastActions.slice(0, 4).map((action, idx) => (
                  <text
                    key={idx}
                    className="dht-body"
                    style={{ marginTop: '3px', textAlign: isRtl ? 'right' : 'left' }}
                  >
                    • {action}
                  </text>
                ))}
              </view>
            ) : null}
          </view>
        )}

        {/* Next best step */}
        {features.aiPredictions && (
          <view className="dht-card" style={{ borderColor: '#D7E4DC' }}>
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '6px' }}
            >
              <text
                className="dht-card-title"
                style={{ fontSize: '14px', marginBottom: '0px', textAlign: isRtl ? 'right' : 'left' }}
              >
                ➜ {t.nextStepTitle}
              </text>
              <view className="dht-pill-compact" bindtap={onOpenChat}>
                <text className="dht-pill-text-active">{t.nextStepAsk}</text>
              </view>
            </view>
            <text className="dht-body" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {nextStepText}
            </text>
          </view>
        )}

        {/* Care & Risk Alerts */}
        {prioritizedAlerts.length > 0 && (
          <view className="dht-card">
            <text
              className="dht-card-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              ⚠ {t.alertsTitle}
            </text>
            {prioritizedAlerts.map((alert, idx) => {
              const isCritical =
                alert.level === 'critical' ||
                alert.level === 'emergency' ||
                alert.level === 'high';
              const badgeBg = isCritical
                ? '#FEE2E2'
                : alert.level === 'warning'
                  ? '#FEF3C7'
                  : '#E0F2FE';
              const badgeColor = isCritical
                ? '#B91C1C'
                : alert.level === 'warning'
                  ? '#B45309'
                  : '#0369A1';
              const alertText =
                isRtl && alert.messageAr ? alert.messageAr : alert.message;

              return (
                <view
                  key={alert.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    paddingTop: idx === 0 ? '0px' : '10px',
                    paddingBottom: idx === prioritizedAlerts.length - 1 ? '0px' : '10px',
                    borderBottom:
                      idx < prioritizedAlerts.length - 1 ? '1px solid #F1F5F9' : 'none',
                  }}
                >
                  <view
                    className="dht-row"
                    style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '4px' }}
                  >
                    <view
                      className="dht-vital-status"
                      style={{ backgroundColor: badgeBg }}
                    >
                      <text style={{ fontSize: '10px', fontWeight: '700', color: badgeColor }}>
                        {t.alertLevels[alert.level]}
                      </text>
                    </view>
                    <text className="dht-muted">
                      {new Date(alert.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </text>
                  </view>
                  <text
                    className="dht-body"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {alertText}
                  </text>
                  {alert.hospitalNotified || alert.familyNotified ? (
                    <text
                      className="dht-muted"
                      style={{ marginTop: '3px', textAlign: isRtl ? 'right' : 'left', color: '#15803D' }}
                    >
                      {[
                        alert.hospitalNotified ? t.hospitalNotifiedTag : '',
                        alert.familyNotified ? t.familyNotifiedTag : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </text>
                  ) : null}
                </view>
              );
            })}
          </view>
        )}

        {/* Google Health Connect Card */}
        {features.healthConnectSync && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              <IconBadge glyph="⇄" bgColor="#DCFCE7" textColor="#15803D" />
              <view className="dht-flex-text-col">
                <text
                  className="dht-card-title"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {hcStatus.connected ? t.healthConnectConnected : t.connectHealthConnect}
                  {hcStatus.connected && hcSimulated ? ` ${t.previewTag}` : ''}
                </text>
                <text
                  className="dht-muted"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {hcStatus.hasExternalNutritionApp
                    ? `${t.hcSyncedSubtitle} ${hcStatus.externalNutritionAppName}`
                    : t.hcDefaultSubtitle}
                </text>
              </view>
              <view
                className="dht-pill-compact"
                style={{ opacity: hcSyncing ? 0.65 : 1 }}
                bindtap={onSyncHealthConnect}
              >
                <text className="dht-pill-text-active">
                  {hcSyncing ? t.syncingBtn : t.syncBtn}
                </text>
              </view>
            </view>

            {hcNotice ? (
              <view
                className={hcNotice.ok ? 'dht-card-soft-green' : 'dht-card-error'}
                style={{ marginTop: '10px', marginBottom: '0px', padding: '10px 12px' }}
              >
                <text
                  className="dht-muted"
                  style={{
                    color: hcNotice.ok ? '#15803D' : '#B91C1C',
                    fontWeight: '600',
                    textAlign: isRtl ? 'right' : 'left',
                  }}
                >
                  {hcNotice.text}
                </text>
              </view>
            ) : null}
          </view>
        )}
      </view>
    </scroll-view>
  );
}
