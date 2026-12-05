'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Send,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import type {
  Alert,
  AlertLevel,
  AlertTriggerSource,
  PatientRiskSummary,
} from '@dht/types';
import type { PingFamilyOptions, PingFamilyResponse } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import {
  translateAlertTriggerSource,
  translateChannel,
  translateRiskLevel,
} from '@/i18n/messages';
import {
  formatCheckInBadgeText,
  getAlertTriggerSource,
  getCheckInBadgeDetails,
} from '@/lib/clinicalHelpers';

export function CheckInStatusBadge({
  checkInStatus,
  compact = false,
  tone = 'default',
}: {
  checkInStatus?: PatientRiskSummary['checkInStatus'];
  compact?: boolean;
  tone?: 'default' | 'banner';
}) {
  const { locale } = useI18n();
  const { enabled } = getCheckInBadgeDetails(checkInStatus);
  const label = formatCheckInBadgeText(checkInStatus, locale);

  const badgeClasses =
    tone === 'banner'
      ? enabled
        ? 'bg-emerald-900/50 text-emerald-100 ring-1 ring-emerald-300/40'
        : 'bg-red-900/60 text-red-100 ring-1 ring-white/25'
      : enabled
      ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
      : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${badgeClasses}`}
    >
      {enabled ? (
        <ShieldCheck className="h-3 w-3 shrink-0" />
      ) : (
        <ShieldOff className="h-3 w-3 shrink-0" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function AlertTriggerSourceBadge({
  triggerSource,
  type,
  tone = 'default',
}: {
  triggerSource?: AlertTriggerSource;
  type: Alert['type'];
  tone?: 'default' | 'banner';
}) {
  const { locale } = useI18n();
  const source = getAlertTriggerSource({ triggerSource, type });
  const label = translateAlertTriggerSource(source, locale);

  if (tone === 'banner') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold text-white ring-1 ring-white/30">
        {source === 'manual_sos_button' && <span aria-hidden="true">🆘</span>}
        {source === 'auto_missed_checkin' && <span aria-hidden="true">⏱</span>}
        {source === 'clinical_ai' && <Bot className="h-3 w-3 shrink-0" />}
        {source === 'manual_hospital_ping' && <Send className="h-3 w-3 shrink-0" />}
        <span>{label}</span>
      </span>
    );
  }

  switch (source) {
    case 'manual_sos_button':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-red-800 ring-1 ring-red-200">
          <span aria-hidden="true">🆘</span>
          <span>{label}</span>
        </span>
      );
    case 'auto_missed_checkin':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-bold text-orange-800 ring-1 ring-orange-200">
          <span aria-hidden="true">⏱</span>
          <span>{label}</span>
        </span>
      );
    case 'manual_hospital_ping':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
          <Send className="h-3 w-3 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'clinical_ai':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 ring-1 ring-indigo-200">
          <Bot className="h-3 w-3 shrink-0" />
          <span>{label}</span>
        </span>
      );
  }
}

export function FamilyNotifiedBadge({
  familyNotified,
  familyNotifiedBy,
  familyNotifiedAt,
  tone = 'default',
}: {
  familyNotified: boolean;
  familyNotifiedBy?: string;
  familyNotifiedAt?: string;
  tone?: 'default' | 'banner';
}) {
  const { locale, t, formatDateTime } = useI18n();

  if (familyNotified) {
    const details: string[] = [t.alerts.familyNotifiedBadge];
    if (familyNotifiedBy) {
      details.push(`${t.alerts.notifiedByPrefix} ${localizeText(familyNotifiedBy, locale)}`);
    }
    if (familyNotifiedAt) {
      details.push(formatDateTime(familyNotifiedAt));
    }

    return (
      <span
        title={details.join(' • ')}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
          tone === 'banner'
            ? 'bg-emerald-500 text-white ring-1 ring-emerald-200/60'
            : 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200'
        }`}
      >
        <span aria-hidden="true">✓</span>
        <span>{t.alerts.familyNotifiedBadge}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
        tone === 'banner'
          ? 'bg-amber-300 text-red-950 ring-1 ring-amber-100'
          : 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
      }`}
    >
      <span aria-hidden="true">⚠</span>
      <span>{t.alerts.familyNotNotifiedBadge}</span>
    </span>
  );
}

export interface AlertFamilyNotifierState {
  busy: 'ping' | 'manual' | null;
  error: string | null;
  result: PingFamilyResponse | null;
  triggerPing: () => Promise<void>;
  triggerManualMark: () => Promise<void>;
  dismissTelemetry: () => void;
}

export function useAlertFamilyNotifier({
  alertId,
  userId,
  level,
  onPingFamily,
  storedResult,
  onClearStoredResult,
}: {
  alertId: string;
  userId: string;
  level: AlertLevel;
  onPingFamily: (patientId: string, options?: string | PingFamilyOptions) => Promise<PingFamilyResponse>;
  storedResult?: PingFamilyResponse;
  onClearStoredResult?: (alertId: string) => void;
}): AlertFamilyNotifierState {
  const { t } = useI18n();
  const [busy, setBusy] = useState<'ping' | 'manual' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localResult, setLocalResult] = useState<PingFamilyResponse | null>(null);

  const result = storedResult ?? localResult;

  async function triggerPing() {
    if (busy) return;
    setBusy('ping');
    setError(null);
    try {
      const res = await onPingFamily(userId, { alertId, level });
      setLocalResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.profile.pingError);
    } finally {
      setBusy(null);
    }
  }

  async function triggerManualMark() {
    if (busy) return;
    setBusy('manual');
    setError(null);
    try {
      const res = await onPingFamily(userId, {
        alertId,
        level,
        markManualDispatched: true,
      });
      setLocalResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.profile.pingError);
    } finally {
      setBusy(null);
    }
  }

  function dismissTelemetry() {
    setError(null);
    setLocalResult(null);
    onClearStoredResult?.(alertId);
  }

  return {
    busy,
    error,
    result,
    triggerPing,
    triggerManualMark,
    dismissTelemetry,
  };
}

export function NotifyFamilyButton({
  familyNotified,
  busy,
  onClick,
  tone = 'default',
  compact = false,
}: {
  familyNotified: boolean;
  busy: 'ping' | 'manual' | null;
  onClick: () => void;
  tone?: 'default' | 'banner';
  compact?: boolean;
}) {
  const { t } = useI18n();

  const label =
    busy === 'ping'
      ? t.alerts.notifyingFamilyBtn
      : familyNotified
      ? t.alerts.renotifyFamilyBtn
      : t.alerts.notifyFamilyBtn;

  const classes =
    tone === 'banner'
      ? 'bg-amber-300 text-red-950 hover:bg-amber-200 ring-1 ring-amber-100/60'
      : familyNotified
      ? 'border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
      : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100';

  return (
    <button
      type="button"
      disabled={busy !== null}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1 rounded-xl font-semibold transition disabled:opacity-60 ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      } ${classes}`}
    >
      {busy === 'ping' ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <Send className="h-3 w-3" />
      )}
      <span>{label}</span>
    </button>
  );
}

export function AlertNotifyTelemetryPanel({
  familyNotified,
  state,
  tone = 'default',
}: {
  familyNotified: boolean;
  state: AlertFamilyNotifierState;
  tone?: 'default' | 'banner';
}) {
  const { locale, t } = useI18n();
  const { busy, error, result, triggerManualMark, dismissTelemetry } = state;

  if (!error && !result) return null;

  if (error) {
    return (
      <div
        role="alert"
        className={`mt-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] font-medium ${
          tone === 'banner'
            ? 'border-red-200/40 bg-red-950/70 text-red-100'
            : 'border-red-200 bg-red-50 text-red-800'
        }`}
      >
        <span className="flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </span>
        <button
          type="button"
          onClick={dismissTelemetry}
          aria-label={t.common.dismiss}
          className="opacity-80 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (!result) return null;

  const waDeliveries = result.deliveries.filter((d) => Boolean(d.waMeLink));
  const isPending = result.pendingCount > 0 && !familyNotified;
  const isManualConfirmed = familyNotified && !result.anySent && result.pendingCount === 0;
  const isCallbackConfirmed = familyNotified && result.pendingCount > 0;
  const isSent = result.anySent || isManualConfirmed || isCallbackConfirmed;
  const pendingDetails = result.deliveries
    .filter(
      (d) =>
        !d.delivered &&
        d.error &&
        ['accepted', 'queued', 'sending', 'sent'].includes(d.status)
    )
    .map((d) => d.error);

  const containerClasses =
    tone === 'banner'
      ? isSent
        ? 'border-emerald-300/40 bg-emerald-950/60 text-emerald-50'
        : 'border-amber-200/40 bg-red-950/60 text-amber-50'
      : isSent
      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
      : 'border-amber-200 bg-amber-50 text-amber-950';

  return (
    <div className={`mt-2 rounded-xl border px-3 py-2 text-[11px] ${containerClasses}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          {result.anySent || isCallbackConfirmed ? (
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ✓ {t.alerts.deliverySentBadge}
              {result.anySent ? ` (${result.sentCount})` : ''}
              {result.deliveries
                .filter((d) => d.delivered)
                .map((d) => `${d.recipientName} (${translateChannel(d.channel, locale)})`)
                .join(' • ')
                ? ` — ${result.deliveries
                    .filter((d) => d.delivered)
                    .map((d) => `${d.recipientName} (${translateChannel(d.channel, locale)})`)
                    .join(' • ')}`
                : ''}
            </span>
          ) : isManualConfirmed ? (
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ✓ {t.alerts.manualNotifiedSaved}
            </span>
          ) : result.deliveries.length === 0 ? (
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              {t.alerts.noContactsOnFile}
            </span>
          ) : isPending ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
              {t.alerts.deliveryPending}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              {result.simulatedCount > 0
                ? t.alerts.deliveryUnconfigured
                : t.alerts.deliveryFailed}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={dismissTelemetry}
          aria-label={t.common.dismiss}
          className="rounded p-0.5 opacity-70 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {pendingDetails.length > 0 && (
        <p className="mt-1 text-[10px] opacity-80">
          {t.alerts.deliveryDetails} {pendingDetails.join(' • ')}
        </p>
      )}

      {(!result.anySent && !isPending && (waDeliveries.length > 0 || !familyNotified)) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {waDeliveries.map((d, idx) => (
            <a
              key={`${d.contactId || d.phone || d.email}-${idx}`}
              href={d.waMeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <span>{t.alerts.openWhatsappWeb}</span>
              {waDeliveries.length > 1 && d.recipientName ? (
                <span className="opacity-90">({d.recipientName})</span>
              ) : null}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}

          {!familyNotified && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void triggerManualMark()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-60"
            >
              {busy === 'manual' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-green-600" />
              )}
              <span>
                {busy === 'manual'
                  ? t.alerts.markingManualBtn
                  : t.alerts.markManualNotifiedBtn}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface HospitalAlertRowProps {
  alert: Alert & { patientName?: string; phone?: string };
  patient?: PatientRiskSummary;
  onAcknowledge: (alertId: string) => Promise<void> | void;
  onPingFamily: (
    patientId: string,
    options?: string | PingFamilyOptions
  ) => Promise<PingFamilyResponse>;
  storedPingResult?: PingFamilyResponse;
  onClearStoredPingResult?: (alertId: string) => void;
  variant?: 'compact' | 'full';
  showPatientIdentity?: boolean;
  showCheckInBadge?: boolean;
  showOpenProfileLink?: boolean;
}

export function HospitalAlertRow({
  alert,
  patient,
  onAcknowledge,
  onPingFamily,
  storedPingResult,
  onClearStoredPingResult,
  variant = 'full',
  showPatientIdentity = true,
  showCheckInBadge = true,
  showOpenProfileLink = true,
}: HospitalAlertRowProps) {
  const { locale, t, localePath, formatDateTime } = useI18n();
  const [acking, setAcking] = useState(false);

  const notifier = useAlertFamilyNotifier({
    alertId: alert.id,
    userId: alert.userId,
    level: alert.level,
    onPingFamily,
    storedResult: storedPingResult,
    onClearStoredResult: onClearStoredPingResult,
  });

  const isCrit = alert.level === 'critical' || alert.level === 'emergency';
  const isCompact = variant === 'compact';
  const listSeparator = locale === 'ar' ? '، ' : ', ';

  const ownerDisplay = patient
    ? localizePatientName(patient, locale)
    : localizeText(alert.patientName || t.sosBanner.unknownPatient, locale);
  const ownerPhone = patient?.phone || alert.phone;
  const localizedMsg =
    locale === 'ar' ? alert.messageAr || localizeText(alert.message, locale) : alert.message;

  async function handleAck() {
    if (acking) return;
    setAcking(true);
    try {
      await onAcknowledge(alert.id);
    } finally {
      setAcking(false);
    }
  }

  return (
    <div
      className={`${isCompact ? 'rounded-xl p-3.5' : 'rounded-2xl p-4'} border ${
        alert.acknowledgedAt
          ? 'border-slate-200 bg-slate-50 opacity-85'
          : isCrit
          ? 'border-red-200 bg-red-50/90'
          : 'border-amber-200 bg-amber-50/90'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                isCrit ? 'bg-red-600 text-white' : 'bg-amber-500 text-white'
              }`}
            >
              {translateRiskLevel(alert.level, locale)}
            </span>

            <AlertTriggerSourceBadge triggerSource={alert.triggerSource} type={alert.type} />

            {showPatientIdentity && (
              <Link
                href={localePath(`/patients/${alert.userId}`)}
                className={`${
                  isCompact ? 'text-xs' : 'text-sm'
                } font-bold text-slate-900 hover:text-green-700 hover:underline`}
              >
                {ownerDisplay}
              </Link>
            )}

            {showPatientIdentity && ownerPhone && (
              <span dir="ltr" className="text-[11px] text-slate-500">
                {ownerPhone}
              </span>
            )}

            {showCheckInBadge && patient && (
              <CheckInStatusBadge checkInStatus={patient.checkInStatus} compact={isCompact} />
            )}
          </div>

          <p className="mt-1.5 text-xs text-slate-800">{localizedMsg}</p>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <FamilyNotifiedBadge
              familyNotified={Boolean(alert.familyNotified)}
              familyNotifiedBy={alert.familyNotifiedBy}
              familyNotifiedAt={alert.familyNotifiedAt}
            />
            {alert.familyNotified && (alert.familyNotifiedBy || alert.familyNotifiedAt) && !isCompact && (
              <span className="text-[11px] text-emerald-800">
                {alert.familyNotifiedBy
                  ? `${t.alerts.notifiedByPrefix} ${localizeText(alert.familyNotifiedBy, locale)}`
                  : ''}
                {alert.familyNotifiedBy && alert.familyNotifiedAt ? ' • ' : ''}
                {alert.familyNotifiedAt ? formatDateTime(alert.familyNotifiedAt) : ''}
              </span>
            )}
            <span>
              {t.alerts.channelsPrefix}{' '}
              {alert.channels.map((c) => translateChannel(c, locale)).join(listSeparator)}
            </span>
            <span>{formatDateTime(alert.createdAt)}</span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <NotifyFamilyButton
            familyNotified={Boolean(alert.familyNotified)}
            busy={notifier.busy}
            onClick={() => void notifier.triggerPing()}
            compact={isCompact}
          />

          {showOpenProfileLink && (
            <Link
              href={localePath(`/patients/${alert.userId}`)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.common.openProfile}
            </Link>
          )}

          {!alert.acknowledgedAt ? (
            <button
              type="button"
              disabled={acking}
              onClick={() => void handleAck()}
              className={`${
                isCompact
                  ? 'rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-green-700 ring-1 ring-green-200 hover:bg-green-50'
                  : 'rounded-xl bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700'
              } disabled:opacity-60`}
            >
              {isCompact ? t.common.ack : t.common.acknowledgeAlert}
            </button>
          ) : (
            <span
              className={`inline-flex items-center gap-1 font-semibold text-green-700 ${
                isCompact
                  ? 'text-[11px]'
                  : 'rounded-xl bg-white px-3 py-1.5 text-xs ring-1 ring-green-200'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {!isCompact && t.common.reviewed}
            </span>
          )}
        </div>
      </div>

      <AlertNotifyTelemetryPanel
        familyNotified={Boolean(alert.familyNotified)}
        state={notifier}
      />
    </div>
  );
}
