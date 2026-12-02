import { useEffect, useState } from '@lynx-js/react';
import type { ActivityLevel, FastingStatus, HealthReading } from '@dht/types';
import { IconBadge, MaterialSwitch } from '../components/AndroidUi.js';
import { CollapsibleSection } from '../components/CollapsibleSection.js';
import { strings, type Lang } from '../i18n/translations.js';

export type LogMetricKey = 'bp' | 'glucose' | 'heart' | 'steps' | 'med';

export interface SaveReadingOutcome {
  ok: boolean;
  error?: string;
  aiForecastUpdated?: boolean;
}

interface Props {
  lang: Lang;
  ramadanMode: boolean;
  initialMetric?: LogMetricKey;
  defaultActivityLevel?: ActivityLevel;
  recentReadings: HealthReading[];
  onSaveReading: (reading: Omit<HealthReading, 'id' | 'userId'>) => Promise<SaveReadingOutcome>;
}

const ACTIVITY_LEVELS: ActivityLevel[] = ['low', 'moderate', 'high'];

const METRIC_OPTIONS: {
  key: LogMetricKey;
  glyph: string;
  bg: string;
  color: string;
}[] = [
  { key: 'bp', glyph: '♥', bg: '#FEE2E2', color: '#DC2626' },
  { key: 'glucose', glyph: '💧', bg: '#FEF3C7', color: '#D97706' },
  { key: 'heart', glyph: '〰', bg: '#FCE7F3', color: '#DB2777' },
  { key: 'steps', glyph: '🏃', bg: '#DCFCE7', color: '#15803D' },
  { key: 'med', glyph: '💊', bg: '#DBEAFE', color: '#1D4ED8' },
];

export function LogVitalsScreen({
  lang,
  ramadanMode,
  initialMetric = 'bp',
  defaultActivityLevel,
  recentReadings,
  onSaveReading,
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  const [selected, setSelected] = useState<LogMetricKey>(initialMetric);
  const [bpSys, setBpSys] = useState(124);
  const [bpDia, setBpDia] = useState(80);
  const [glucose, setGlucose] = useState(106);
  const [restingBpm, setRestingBpm] = useState(70);
  const [spo2, setSpo2] = useState(98);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    defaultActivityLevel ?? 'moderate'
  );
  const [includeSteps, setIncludeSteps] = useState(false);
  const [steps, setSteps] = useState(5500);
  const [medTaken, setMedTaken] = useState(true);
  const [fasting, setFasting] = useState<FastingStatus>(
    ramadanMode ? 'ramadan_fasting' : 'fasting'
  );
  const [inputKey, setInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSelected(initialMetric);
    setFeedback(null);
  }, [initialMetric]);

  useEffect(() => {
    if (defaultActivityLevel) {
      setActivityLevel(defaultActivityLevel);
    }
  }, [defaultActivityLevel]);

  function selectMetric(key: LogMetricKey) {
    setFeedback(null);
    setSelected(key);
  }

  function metricLabel(key: LogMetricKey): string {
    switch (key) {
      case 'bp':
        return t.metricBp;
      case 'glucose':
        return t.metricGlucose;
      case 'heart':
        return t.metricHeart;
      case 'steps':
        return t.metricSteps;
      case 'med':
        return t.metricMed;
    }
  }

  function stepValue(
    current: number,
    delta: number,
    min: number,
    max: number,
    setter: (v: number) => void
  ) {
    setter(Math.max(min, Math.min(max, current + delta)));
    setInputKey((k) => k + 1);
  }

  async function submit() {
    if (saving) return;

    const payload: Omit<HealthReading, 'id' | 'userId'> = {
      timestamp: new Date().toISOString(),
      fastingStatus: fasting,
      source: 'manual',
    };

    if (selected === 'bp') {
      payload.bpSystolic = bpSys;
      payload.bpDiastolic = bpDia;
    }
    if (selected === 'glucose') {
      payload.glucoseMgDl = glucose;
    }
    if (selected === 'heart') {
      payload.restingBpm = restingBpm;
      payload.spo2 = spo2;
    }
    if (selected === 'steps') {
      payload.activityLevel = activityLevel;
      if (includeSteps) {
        payload.steps = steps;
      }
    }
    if (selected === 'med') {
      payload.medicationTaken = medTaken;
    }

    setSaving(true);
    setFeedback(null);
    const outcome = await onSaveReading(payload);
    setSaving(false);

    if (outcome.ok) {
      setFeedback({
        ok: true,
        text: outcome.aiForecastUpdated ? `✓ ${t.savedSuccess}` : `✓ ${t.savedOfflineAiNote}`,
      });
    } else {
      setFeedback({
        ok: false,
        text: `⚠ ${outcome.error || t.saveReadingError}`,
      });
    }
  }

  return (
    <scroll-view className="dht-scroll" scroll-orientation="vertical">
      <view className="dht-scroll-inner">
        {/* Header & Metric Selector */}
        <view className="dht-card">
          <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.logVitals}
          </text>
          <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.logSubtitle}
          </text>

          <text
            className="dht-section-label"
            style={{ marginTop: '12px', textAlign: isRtl ? 'right' : 'left' }}
          >
            {t.pickMetricsLabel}
          </text>

          <view
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              marginTop: '2px',
            }}
          >
            {METRIC_OPTIONS.map((opt) => {
              const active = selected === opt.key;
              return (
                <view
                  key={opt.key}
                  className={active ? 'dht-menu-item-active' : 'dht-menu-item'}
                  style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
                  bindtap={() => selectMetric(opt.key)}
                >
                  <view className="dht-menu-icon" style={{ backgroundColor: opt.bg }}>
                    <text style={{ color: opt.color, fontSize: '15px' }}>{opt.glyph}</text>
                  </view>
                  <view
                    className="dht-flex-text-col"
                    style={{ marginLeft: '10px', marginRight: '10px' }}
                  >
                    <text
                      className={active ? 'dht-menu-label-active' : 'dht-menu-label'}
                      style={{ textAlign: isRtl ? 'right' : 'left' }}
                    >
                      {metricLabel(opt.key)}
                    </text>
                  </view>
                  <text className="dht-menu-chevron">{active ? '▾' : '›'}</text>
                </view>
              );
            })}
          </view>
        </view>

        {/* Blood Pressure Card */}
        {selected === 'bp' && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: '10px', marginBottom: '10px' }}
            >
              <IconBadge glyph="♥" bgColor="#FEE2E2" textColor="#DC2626" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.bloodPressure}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.unitMmHg}
                </text>
              </view>
              <text style={{ fontSize: '22px', fontWeight: '700', color: '#0F172A' }}>
                {bpSys}/{bpDia}
              </text>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.systolicLabel}
            </text>
            <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <view className="dht-step-btn" bindtap={() => stepValue(bpSys, -2, 60, 250, setBpSys)}>
                <text className="dht-step-btn-text">−</text>
              </view>
              <input
                key={`sys-${inputKey}`}
                className="dht-input"
                style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                type="number"
                default-value={String(bpSys)}
                bindinput={(e) => {
                  const n = Number(e.detail.value);
                  if (n > 0) setBpSys(n);
                }}
              />
              <view className="dht-step-btn" bindtap={() => stepValue(bpSys, 2, 60, 250, setBpSys)}>
                <text className="dht-step-btn-text">+</text>
              </view>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.diastolicLabel}
            </text>
            <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '0px' }}>
              <view className="dht-step-btn" bindtap={() => stepValue(bpDia, -2, 40, 160, setBpDia)}>
                <text className="dht-step-btn-text">−</text>
              </view>
              <input
                key={`dia-${inputKey}`}
                className="dht-input"
                style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                type="number"
                default-value={String(bpDia)}
                bindinput={(e) => {
                  const n = Number(e.detail.value);
                  if (n > 0) setBpDia(n);
                }}
              />
              <view className="dht-step-btn" bindtap={() => stepValue(bpDia, 2, 40, 160, setBpDia)}>
                <text className="dht-step-btn-text">+</text>
              </view>
            </view>
          </view>
        )}

        {/* Blood Glucose Card */}
        {selected === 'glucose' && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: '10px', marginBottom: '10px' }}
            >
              <IconBadge glyph="💧" bgColor="#FEF3C7" textColor="#D97706" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.glucose}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.unitMgDl}
                </text>
              </view>
              <text style={{ fontSize: '22px', fontWeight: '700', color: '#0F172A' }}>
                {glucose}
              </text>
            </view>

            <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <view className="dht-step-btn" bindtap={() => stepValue(glucose, -5, 30, 600, setGlucose)}>
                <text className="dht-step-btn-text">−</text>
              </view>
              <input
                key={`gl-${inputKey}`}
                className="dht-input"
                style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                type="number"
                default-value={String(glucose)}
                bindinput={(e) => {
                  const n = Number(e.detail.value);
                  if (n > 0) setGlucose(n);
                }}
              />
              <view className="dht-step-btn" bindtap={() => stepValue(glucose, 5, 30, 600, setGlucose)}>
                <text className="dht-step-btn-text">+</text>
              </view>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}>
              {t.glucoseTimingLabel}
            </text>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              {(
                [
                  { id: 'fasting', label: t.timingFasting },
                  { id: 'not_fasting', label: t.timingPostMeal },
                  { id: 'ramadan_fasting', label: t.timingRamadan },
                ] as { id: FastingStatus; label: string }[]
              ).map((item) => {
                const active = fasting === item.id;
                return (
                  <view
                    key={item.id}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{
                      width: '31.5%',
                      marginRight: '0px',
                      marginBottom: '0px',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                    bindtap={() => setFasting(item.id)}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {item.label}
                    </text>
                  </view>
                );
              })}
            </view>
          </view>
        )}

        {/* Heart Rate & SpO2 Card */}
        {selected === 'heart' && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: '10px', marginBottom: '10px' }}
            >
              <IconBadge glyph="〰" bgColor="#FCE7F3" textColor="#DB2777" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.metricHeart}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.unitBpm}
                </text>
              </view>
              <text style={{ fontSize: '20px', fontWeight: '700', color: '#0F172A' }}>
                {restingBpm} / {spo2}%
              </text>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.restingBpmLabel}
            </text>
            <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <view className="dht-step-btn" bindtap={() => stepValue(restingBpm, -2, 35, 200, setRestingBpm)}>
                <text className="dht-step-btn-text">−</text>
              </view>
              <input
                key={`hr-${inputKey}`}
                className="dht-input"
                style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                type="number"
                default-value={String(restingBpm)}
                bindinput={(e) => {
                  const n = Number(e.detail.value);
                  if (n > 0) setRestingBpm(n);
                }}
              />
              <view className="dht-step-btn" bindtap={() => stepValue(restingBpm, 2, 35, 200, setRestingBpm)}>
                <text className="dht-step-btn-text">+</text>
              </view>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.spo2Label}
            </text>
            <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '0px' }}>
              <view className="dht-step-btn" bindtap={() => stepValue(spo2, -1, 70, 100, setSpo2)}>
                <text className="dht-step-btn-text">−</text>
              </view>
              <input
                key={`spo2-${inputKey}`}
                className="dht-input"
                style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                type="number"
                default-value={String(spo2)}
                bindinput={(e) => {
                  const n = Number(e.detail.value);
                  if (n > 0) setSpo2(n);
                }}
              />
              <view className="dht-step-btn" bindtap={() => stepValue(spo2, 1, 70, 100, setSpo2)}>
                <text className="dht-step-btn-text">+</text>
              </view>
            </view>
          </view>
        )}

        {/* Movement: Manual Activity Level & Optional Steps Card */}
        {selected === 'steps' && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: '10px', marginBottom: '10px' }}
            >
              <IconBadge glyph="🏃" bgColor="#DCFCE7" textColor="#15803D" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.manualActivityTitle}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.manualActivitySavedHint}
                </text>
              </view>
              <view className="dht-vital-status" style={{ backgroundColor: '#DCFCE7' }}>
                <text style={{ fontSize: '10px', fontWeight: '700', color: '#15803D' }}>
                  {t.activityLevelShort[activityLevel]}
                </text>
              </view>
            </view>

            <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}>
              {t.activityLevelLabel}
            </text>
            <view className="dht-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '12px' }}>
              {ACTIVITY_LEVELS.map((lvl) => {
                const active = activityLevel === lvl;
                return (
                  <view
                    key={lvl}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{
                      width: '31.5%',
                      boxSizing: 'border-box',
                      marginRight: '0px',
                      marginBottom: '0px',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                    bindtap={() => {
                      setActivityLevel(lvl);
                      setFeedback(null);
                    }}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {t.activityLevelShort[lvl]}
                    </text>
                  </view>
                );
              })}
            </view>

            <view
              className="dht-settings-row"
              style={{
                flexDirection: isRtl ? 'row-reverse' : 'row',
                paddingTop: '10px',
                paddingBottom: includeSteps ? '8px' : '0px',
                borderTop: '1px solid #F1F5F9',
              }}
              bindtap={() => {
                setIncludeSteps((prev) => !prev);
                setFeedback(null);
              }}
            >
              <view
                className="dht-flex-text-col"
                style={{
                  marginLeft: isRtl ? '10px' : '0px',
                  marginRight: isRtl ? '0px' : '10px',
                }}
              >
                <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.includeStepsToggleLabel}
                </text>
              </view>
              <MaterialSwitch checked={includeSteps} isRtl={isRtl} />
            </view>

            {includeSteps ? (
              <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.stepsLabel}
                </text>
                <view className="dht-stepper-row" style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '0px' }}>
                  <view className="dht-step-btn" bindtap={() => stepValue(steps, -500, 0, 50000, setSteps)}>
                    <text className="dht-step-btn-text">−</text>
                  </view>
                  <input
                    key={`steps-${inputKey}`}
                    className="dht-input"
                    style={{ width: '62%', marginTop: '0px', marginBottom: '0px', textAlign: 'center' }}
                    type="number"
                    default-value={String(steps)}
                    bindinput={(e) => {
                      const n = Number(e.detail.value);
                      if (n >= 0) setSteps(n);
                    }}
                  />
                  <view className="dht-step-btn" bindtap={() => stepValue(steps, 500, 0, 50000, setSteps)}>
                    <text className="dht-step-btn-text">+</text>
                  </view>
                </view>
              </view>
            ) : null}
          </view>
        )}

        {/* Medication Card */}
        {selected === 'med' && (
          <view className="dht-card">
            <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}>
              {t.metricMed}
            </text>
            <view className="m3-segmented" style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}>
              <view
                className={medTaken ? 'm3-segment-btn-active' : 'm3-segment-btn'}
                bindtap={() => setMedTaken(true)}
              >
                <text className={medTaken ? 'dht-pill-text-active' : 'dht-pill-text'}>
                  ✓ {t.medTaken}
                </text>
              </view>
              <view
                className={!medTaken ? 'm3-segment-btn-active' : 'm3-segment-btn'}
                bindtap={() => setMedTaken(false)}
              >
                <text className={!medTaken ? 'dht-pill-text-active' : 'dht-pill-text'}>
                  {t.medMissed}
                </text>
              </view>
            </view>
          </view>
        )}

        <view
          className="dht-btn-primary"
          style={{ opacity: saving ? 0.65 : 1 }}
          bindtap={() => void submit()}
        >
          <text className="dht-btn-text">
            {saving ? t.savingBtn : `${t.saveSelectedPrefix} ${metricLabel(selected)}`}
          </text>
        </view>

        {feedback ? (
          <view
            className={feedback.ok ? 'dht-card-soft-green' : 'dht-card-error'}
            style={{ marginTop: '12px' }}
          >
            <text
              className="dht-body"
              style={{
                color: feedback.ok ? '#15803D' : '#B91C1C',
                fontWeight: '700',
                textAlign: isRtl ? 'right' : 'left',
              }}
            >
              {feedback.text}
            </text>
          </view>
        ) : null}

        {/* Recent Logs */}
        {recentReadings.length > 0 && (
          <CollapsibleSection title={t.recentLogsTitle} glyph="🕘" isRtl={isRtl}>
            <view className="dht-card" style={{ marginBottom: '0px' }}>
              {recentReadings.slice(0, 4).map((r, idx) => {
                const parts: string[] = [];
                if (r.bpSystolic && r.bpDiastolic) parts.push(`${r.bpSystolic}/${r.bpDiastolic} ${t.unitMmHg}`);
                if (r.glucoseMgDl !== undefined) parts.push(`${r.glucoseMgDl} ${t.unitMgDl}`);
                if (r.restingBpm) parts.push(`${r.restingBpm} ${t.unitBpm}`);
                if (r.activityLevel) {
                  parts.push(`${t.activityTagPrefix}: ${t.activityLevelShort[r.activityLevel]}`);
                }
                if (r.steps !== undefined) parts.push(`${r.steps} ${t.stepsToday}`);
                if (r.medicationTaken !== undefined) {
                  parts.push(r.medicationTaken ? t.medTaken : t.medMissed);
                }
                return (
                  <view
                    key={r.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      width: '100%',
                      paddingTop: idx === 0 ? '0px' : '10px',
                      paddingBottom: idx === Math.min(3, recentReadings.length - 1) ? '0px' : '10px',
                      borderBottom:
                        idx < Math.min(3, recentReadings.length - 1) ? '1px solid #F1F5F9' : 'none',
                    }}
                  >
                    <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                      {parts.join(' • ') || r.source}
                    </text>
                    <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                      {new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </text>
                  </view>
                );
              })}
            </view>
          </CollapsibleSection>
        )}
      </view>
    </scroll-view>
  );
}
