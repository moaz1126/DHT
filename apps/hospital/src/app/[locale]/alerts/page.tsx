'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Filter, Layers, ArrowUpDown, RotateCcw, ShieldAlert } from 'lucide-react';
import type { AlertLevel, AlertTriggerSource } from '@dht/types';
import {
  AlertTriggerSourceBadge,
  CheckInStatusBadge,
  HospitalAlertRow,
} from '@/components/AlertStatusComponents';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore, type HospitalAlert } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { translateAlertTriggerSource, translateRiskLevel } from '@/i18n/messages';
import { ALERT_SEVERITY_RANK, getAlertTriggerSource } from '@/lib/clinicalHelpers';

const ALERTS_VIEW_PREFS_KEY = 'dht_hospital_alerts_view_prefs_v1';

type AlertSortBy =
  | 'time_desc'
  | 'time_asc'
  | 'severity_desc'
  | 'type'
  | 'user'
  | 'family_pending'
  | 'unacked_first';

type AlertGroupBy = 'none' | 'type' | 'user' | 'severity' | 'status';

type AlertQuickFilter =
  | 'all'
  | 'sos_and_checkin'
  | 'unacknowledged'
  | 'family_not_notified';

interface AlertsViewPrefs {
  sortBy: AlertSortBy;
  groupBy: AlertGroupBy;
  filter: AlertQuickFilter;
}

const DEFAULT_PREFS: AlertsViewPrefs = {
  sortBy: 'time_desc',
  groupBy: 'none',
  filter: 'all',
};

const VALID_SORTS: ReadonlySet<AlertSortBy> = new Set([
  'time_desc',
  'time_asc',
  'severity_desc',
  'type',
  'user',
  'family_pending',
  'unacked_first',
]);

const VALID_GROUPS: ReadonlySet<AlertGroupBy> = new Set([
  'none',
  'type',
  'user',
  'severity',
  'status',
]);

const VALID_FILTERS: ReadonlySet<AlertQuickFilter> = new Set([
  'all',
  'sos_and_checkin',
  'unacknowledged',
  'family_not_notified',
]);

const TRIGGER_SOURCE_ORDER: Record<AlertTriggerSource, number> = {
  manual_sos_button: 1,
  auto_missed_checkin: 2,
  clinical_ai: 3,
  manual_hospital_ping: 4,
};

function readStoredAlertsViewPrefs(): AlertsViewPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(ALERTS_VIEW_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<Record<keyof AlertsViewPrefs, unknown>>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;

    const sortBy = VALID_SORTS.has(parsed.sortBy as AlertSortBy)
      ? (parsed.sortBy as AlertSortBy)
      : DEFAULT_PREFS.sortBy;
    const groupBy = VALID_GROUPS.has(parsed.groupBy as AlertGroupBy)
      ? (parsed.groupBy as AlertGroupBy)
      : DEFAULT_PREFS.groupBy;
    const filter = VALID_FILTERS.has(parsed.filter as AlertQuickFilter)
      ? (parsed.filter as AlertQuickFilter)
      : DEFAULT_PREFS.filter;

    return { sortBy, groupBy, filter };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writeStoredAlertsViewPrefs(prefs: AlertsViewPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERTS_VIEW_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface AlertGroupBucket {
  key: string;
  items: HospitalAlert[];
}

export default function AlertsPage() {
  const {
    alerts,
    patients,
    acknowledgeAlert,
    pingFamily,
    alertPingResults,
    clearAlertPingResult,
  } = useHospitalStore();
  const { locale, t, localePath } = useI18n();
  const [ackError, setAckError] = useState('');
  const [prefs, setPrefs] = useState<AlertsViewPrefs>(DEFAULT_PREFS);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  useEffect(() => {
    setPrefs(readStoredAlertsViewPrefs());
    setPrefsHydrated(true);
  }, []);

  function updatePrefs(patch: Partial<AlertsViewPrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (prefsHydrated) {
        writeStoredAlertsViewPrefs(next);
      }
      return next;
    });
  }

  function resetPrefs() {
    setPrefs(DEFAULT_PREFS);
    if (prefsHydrated) {
      writeStoredAlertsViewPrefs(DEFAULT_PREFS);
    }
  }

  const patientsById = useMemo(
    () => new Map(patients.map((p) => [p.userId, p])),
    [patients]
  );

  function ownerNameOf(alert: HospitalAlert): string {
    const p = patientsById.get(alert.userId);
    return p ? localizePatientName(p, locale) : localizeText(alert.patientName, locale);
  }

  const filterCounts = useMemo(() => {
    let sosAndCheckin = 0;
    let unacked = 0;
    let familyPending = 0;
    for (const a of alerts) {
      const src = getAlertTriggerSource(a);
      if (
        src === 'manual_sos_button' ||
        src === 'auto_missed_checkin' ||
        a.type === 'emergency' ||
        a.type === 'missed_checkin'
      ) {
        sosAndCheckin += 1;
      }
      if (!a.acknowledgedAt) unacked += 1;
      if (!a.familyNotified) familyPending += 1;
    }
    return {
      all: alerts.length,
      sos_and_checkin: sosAndCheckin,
      unacknowledged: unacked,
      family_not_notified: familyPending,
    };
  }, [alerts]);

  const sortedFilteredAlerts = useMemo(() => {
    const filtered = alerts.filter((a) => {
      if (prefs.filter === 'unacknowledged') return !a.acknowledgedAt;
      if (prefs.filter === 'family_not_notified') return !a.familyNotified;
      if (prefs.filter === 'sos_and_checkin') {
        const src = getAlertTriggerSource(a);
        return (
          src === 'manual_sos_button' ||
          src === 'auto_missed_checkin' ||
          a.type === 'emergency' ||
          a.type === 'missed_checkin'
        );
      }
      return true;
    });

    const compareTimeDesc = (a: HospitalAlert, b: HospitalAlert) =>
      b.createdAt.localeCompare(a.createdAt);

    return [...filtered].sort((a, b) => {
      switch (prefs.sortBy) {
        case 'time_asc':
          return a.createdAt.localeCompare(b.createdAt);
        case 'severity_desc': {
          const diff = ALERT_SEVERITY_RANK[b.level] - ALERT_SEVERITY_RANK[a.level];
          return diff !== 0 ? diff : compareTimeDesc(a, b);
        }
        case 'type': {
          const aSrc = getAlertTriggerSource(a);
          const bSrc = getAlertTriggerSource(b);
          const orderDiff = TRIGGER_SOURCE_ORDER[aSrc] - TRIGGER_SOURCE_ORDER[bSrc];
          if (orderDiff !== 0) return orderDiff;
          const labelDiff = translateAlertTriggerSource(aSrc, locale).localeCompare(
            translateAlertTriggerSource(bSrc, locale),
            locale
          );
          return labelDiff !== 0 ? labelDiff : compareTimeDesc(a, b);
        }
        case 'user': {
          const aName = ownerNameOf(a);
          const bName = ownerNameOf(b);
          const diff = aName.localeCompare(bName, locale);
          return diff !== 0 ? diff : compareTimeDesc(a, b);
        }
        case 'family_pending': {
          const diff = Number(Boolean(a.familyNotified)) - Number(Boolean(b.familyNotified));
          return diff !== 0 ? diff : compareTimeDesc(a, b);
        }
        case 'unacked_first': {
          const diff = Number(Boolean(a.acknowledgedAt)) - Number(Boolean(b.acknowledgedAt));
          return diff !== 0 ? diff : compareTimeDesc(a, b);
        }
        case 'time_desc':
        default:
          return compareTimeDesc(a, b);
      }
    });
  }, [alerts, prefs.filter, prefs.sortBy, locale, patientsById]);

  const groupedAlerts = useMemo<AlertGroupBucket[]>(() => {
    if (prefs.groupBy === 'none') {
      return [{ key: 'all', items: sortedFilteredAlerts }];
    }

    const bucketMap = new Map<string, HospitalAlert[]>();
    for (const alert of sortedFilteredAlerts) {
      let groupKey: string;
      switch (prefs.groupBy) {
        case 'type':
          groupKey = getAlertTriggerSource(alert);
          break;
        case 'user':
          groupKey = alert.userId;
          break;
        case 'severity':
          groupKey = alert.level;
          break;
        case 'status':
          groupKey = alert.acknowledgedAt ? 'reviewed' : 'active';
          break;
        default:
          groupKey = 'all';
      }
      const existing = bucketMap.get(groupKey);
      if (existing) {
        existing.push(alert);
      } else {
        bucketMap.set(groupKey, [alert]);
      }
    }

    const entries = Array.from(bucketMap.entries()).map(([key, items]) => ({ key, items }));

    if (prefs.groupBy === 'severity') {
      entries.sort(
        (a, b) =>
          ALERT_SEVERITY_RANK[b.key as AlertLevel] - ALERT_SEVERITY_RANK[a.key as AlertLevel]
      );
    } else if (prefs.groupBy === 'type') {
      entries.sort(
        (a, b) =>
          TRIGGER_SOURCE_ORDER[a.key as AlertTriggerSource] -
          TRIGGER_SOURCE_ORDER[b.key as AlertTriggerSource]
      );
    } else if (prefs.groupBy === 'status') {
      entries.sort((a, b) => (a.key === b.key ? 0 : a.key === 'active' ? -1 : 1));
    }

    return entries;
  }, [sortedFilteredAlerts, prefs.groupBy]);

  async function handleAck(alertId: string) {
    setAckError('');
    try {
      await acknowledgeAlert(alertId);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Failed to acknowledge alert');
    }
  }

  function renderGroupHeader(bucket: AlertGroupBucket) {
    if (prefs.groupBy === 'none') return null;

    const unackedInGroup = bucket.items.filter((a) => !a.acknowledgedAt).length;

    return (
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {prefs.groupBy === 'type' && (
            <AlertTriggerSourceBadge
              triggerSource={bucket.key as AlertTriggerSource}
              type={bucket.items[0].type}
            />
          )}
          {prefs.groupBy === 'user' && (() => {
            const p = patientsById.get(bucket.key);
            const name = ownerNameOf(bucket.items[0]);
            return (
              <>
                <Link
                  href={localePath(`/patients/${bucket.key}`)}
                  className="text-sm font-bold text-slate-900 hover:text-green-700 hover:underline"
                >
                  {name}
                </Link>
                {(p?.phone || bucket.items[0].phone) && (
                  <span dir="ltr" className="text-xs text-slate-500">
                    {p?.phone || bucket.items[0].phone}
                  </span>
                )}
                {p && <CheckInStatusBadge checkInStatus={p.checkInStatus} compact />}
              </>
            );
          })()}
          {prefs.groupBy === 'severity' && (
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                bucket.key === 'emergency' || bucket.key === 'critical'
                  ? 'bg-red-600 text-white'
                  : 'bg-amber-500 text-white'
              }`}
            >
              {translateRiskLevel(bucket.key as AlertLevel, locale)}
            </span>
          )}
          {prefs.groupBy === 'status' && (
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                bucket.key === 'active'
                  ? 'bg-red-100 text-red-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {bucket.key === 'active'
                ? t.alerts.groupStatusActive
                : t.alerts.groupStatusReviewed}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
          <span>
            {bucket.items.length}
            {unackedInGroup > 0
              ? ` • ${unackedInGroup} ${t.alerts.activeCountSuffix}`
              : ''}
          </span>
        </div>
      </div>
    );
  }

  return (
    <HospitalShell>
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ShieldAlert className="h-5 w-5 text-red-500" />
              {t.alerts.title}
            </h2>
            <p className="text-xs text-slate-500">{t.alerts.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {t.alerts.showingCount} {sortedFilteredAlerts.length} {t.alerts.ofTotal} {alerts.length}
            </span>
            <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700">
              {filterCounts.unacknowledged} {t.alerts.activeCountSuffix}
            </span>
          </div>
        </div>

        {/* Sleek Ordering, Grouping & Quick Filter Toolbar */}
        <div className="mb-5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Quick Filters */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="me-1 inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                <Filter className="h-3.5 w-3.5" />
                {t.alerts.filterLabel}:
              </span>
              {(
                [
                  { id: 'all', label: `${t.alerts.filterOptions.all} (${filterCounts.all})` },
                  {
                    id: 'sos_and_checkin',
                    label: `${t.alerts.filterOptions.sos_and_checkin} (${filterCounts.sos_and_checkin})`,
                  },
                  {
                    id: 'unacknowledged',
                    label: `${t.alerts.filterOptions.unacknowledged} (${filterCounts.unacknowledged})`,
                  },
                  {
                    id: 'family_not_notified',
                    label: `${t.alerts.filterOptions.family_not_notified} (${filterCounts.family_not_notified})`,
                  },
                ] as { id: AlertQuickFilter; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updatePrefs({ filter: item.id })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    prefs.filter === item.id
                      ? 'bg-green-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {(prefs.filter !== DEFAULT_PREFS.filter ||
              prefs.sortBy !== DEFAULT_PREFS.sortBy ||
              prefs.groupBy !== DEFAULT_PREFS.groupBy) && (
              <button
                type="button"
                onClick={resetPrefs}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                {t.alerts.resetFiltersBtn}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs">
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-600">
                <ArrowUpDown className="h-3.5 w-3.5 text-green-600" />
                {t.alerts.sortByLabel}:
              </span>
              <select
                value={prefs.sortBy}
                onChange={(e) => updatePrefs({ sortBy: e.target.value as AlertSortBy })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-green-500 focus:outline-none"
              >
                <option value="time_desc">{t.alerts.sortOptions.time_desc}</option>
                <option value="time_asc">{t.alerts.sortOptions.time_asc}</option>
                <option value="severity_desc">{t.alerts.sortOptions.severity_desc}</option>
                <option value="type">{t.alerts.sortOptions.type}</option>
                <option value="user">{t.alerts.sortOptions.user}</option>
                <option value="family_pending">{t.alerts.sortOptions.family_pending}</option>
                <option value="unacked_first">{t.alerts.sortOptions.unacked_first}</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs">
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-600">
                <Layers className="h-3.5 w-3.5 text-green-600" />
                {t.alerts.groupByLabel}:
              </span>
              <select
                value={prefs.groupBy}
                onChange={(e) => updatePrefs({ groupBy: e.target.value as AlertGroupBy })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-green-500 focus:outline-none"
              >
                <option value="none">{t.alerts.groupOptions.none}</option>
                <option value="type">{t.alerts.groupOptions.type}</option>
                <option value="user">{t.alerts.groupOptions.user}</option>
                <option value="severity">{t.alerts.groupOptions.severity}</option>
                <option value="status">{t.alerts.groupOptions.status}</option>
              </select>
            </label>
          </div>
        </div>

        {ackError && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
          >
            {ackError}
          </div>
        )}

        {alerts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            {t.alerts.emptyTitle}
          </div>
        ) : sortedFilteredAlerts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
            <p className="text-xs font-semibold text-slate-600">
              {t.alerts.emptyFilteredTitle}
            </p>
            <button
              type="button"
              onClick={resetPrefs}
              className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {t.alerts.resetFiltersBtn}
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedAlerts.map((bucket) => (
              <div key={bucket.key}>
                {renderGroupHeader(bucket)}
                <div className="space-y-3">
                  {bucket.items.map((alert) => (
                    <HospitalAlertRow
                      key={alert.id}
                      alert={alert}
                      patient={patientsById.get(alert.userId)}
                      onAcknowledge={handleAck}
                      onPingFamily={pingFamily}
                      storedPingResult={alertPingResults[alert.id]}
                      onClearStoredPingResult={clearAlertPingResult}
                      variant="full"
                      showPatientIdentity
                      showCheckInBadge
                      showOpenProfileLink
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </HospitalShell>
  );
}
