'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PatientTimelinePoint } from '@/lib/demoData';
import { useI18n } from '@/i18n/I18nContext';

export type ChartFocusMode = 'all' | 'bp' | 'glucose_risk' | 'sleep' | 'movement';

export function VitalsChart({
  data,
  mode = 'all',
}: {
  data: PatientTimelinePoint[];
  mode?: ChartFocusMode;
}) {
  const { t } = useI18n();

  return (
    <div dir="ltr" className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: mode === 'movement' ? 8 : 16, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="dhtRiskGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#22C55E" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dhtBpGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#EF4444" stopOpacity={0.2} />
              <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dhtSleepGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366F1" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dhtStepsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} />
          {mode === 'movement' ? (
            <>
              <YAxis yAxisId="left" tick={{ fontSize: 12, fill: '#64748B' }} />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 12, fill: '#F97316' }}
              />
            </>
          ) : (
            <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
          )}
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderRadius: '12px',
              border: '1px solid #DCFCE7',
              fontSize: '12px',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />

          {(mode === 'all' || mode === 'bp') && (
            <Area
              type="monotone"
              dataKey="bpSystolic"
              name={t.charts.bpSys}
              stroke="#EF4444"
              fill={mode === 'bp' ? 'url(#dhtBpGrad)' : 'none'}
              strokeWidth={2.2}
            />
          )}

          {mode === 'bp' && (
            <Area
              type="monotone"
              dataKey="bpDiastolic"
              name={t.charts.bpDia}
              stroke="#F97316"
              fill="none"
              strokeWidth={2}
            />
          )}

          {(mode === 'all' || mode === 'glucose_risk') && (
            <Area
              type="monotone"
              dataKey="glucose"
              name={t.charts.glucose}
              stroke="#F59E0B"
              fill="none"
              strokeWidth={2.2}
            />
          )}

          {mode === 'all' && (
            <Area
              type="monotone"
              dataKey="restingBpm"
              name={t.charts.restingBpm}
              stroke="#10B981"
              fill="url(#dhtRiskGrad)"
              strokeWidth={2.2}
            />
          )}

          {(mode === 'all' || mode === 'glucose_risk') && (
            <Area
              type="monotone"
              dataKey="riskPercent"
              name={t.charts.aiRisk}
              stroke="#15803D"
              fill={mode === 'glucose_risk' ? 'url(#dhtRiskGrad)' : 'none'}
              strokeDasharray="4 4"
              strokeWidth={2.2}
            />
          )}

          {mode === 'sleep' && (
            <Area
              type="monotone"
              dataKey="sleepHours"
              name={t.charts.sleepHours}
              stroke="#6366F1"
              fill="url(#dhtSleepGrad)"
              strokeWidth={2.5}
            />
          )}

          {mode === 'movement' && (
            <>
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="steps"
                name={t.charts.steps}
                stroke="#0EA5E9"
                fill="url(#dhtStepsGrad)"
                strokeWidth={2.2}
              />
              <Area
                yAxisId="right"
                type="monotone"
                dataKey="activeCaloriesKcal"
                name={t.charts.activeCalories}
                stroke="#F97316"
                fill="none"
                strokeWidth={2.2}
              />
            </>
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
