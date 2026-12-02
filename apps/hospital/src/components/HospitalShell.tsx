'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileDown,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  buildLocalClinicalReport,
  matchesPatientSearch,
  type ExtendedPatient,
} from '@/lib/demoData';
import { downloadClinicalReportPdf } from '@/lib/pdfGenerator';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { translateIdType, translateStaffRole } from '@/i18n/messages';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';
import { AddCustomerModal } from './AddCustomerModal';
import {
  AlertNotifyTelemetryPanel,
  AlertTriggerSourceBadge,
  CheckInStatusBadge,
  FamilyNotifiedBadge,
  NotifyFamilyButton,
  useAlertFamilyNotifier,
} from './AlertStatusComponents';
import { LanguageToggle } from './LanguageToggle';

export function HospitalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const params = useParams<{ patientId?: string }>();
  const { locale, isRtl, t, localePath, formatDateTime } = useI18n();
  const {
    staffSession,
    sessionHydrated,
    initialDataLoaded,
    patients,
    alerts,
    selectedPatientId,
    selectPatient,
    loading,
    apiError,
    wsConnected,
    lastSyncedAt,
    addModalOpen,
    activeSosAlert,
    alertPingResults,
    careUnreadCount,
    clearAlertPingResult,
    setAddModalOpen,
    dismissSosAlert,
    signOut,
    refreshData,
    pingFamily,
    createCustomer,
  } = useHospitalStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickSearchFocused, setQuickSearchFocused] = useState(false);

  const sosPatient = activeSosAlert
    ? patients.find((p) => p.userId === activeSosAlert.userId)
    : undefined;
  const sosAlertRecord = activeSosAlert
    ? alerts.find((a) => a.id === activeSosAlert.alertId)
    : undefined;
  const sosAlertLevel = sosAlertRecord?.level ?? activeSosAlert?.alertLevel ?? 'emergency';
  const sosAlertType = sosAlertRecord?.type ?? activeSosAlert?.alertType ?? 'emergency';
  const sosTriggerSource =
    sosAlertRecord?.triggerSource ?? activeSosAlert?.triggerSource ?? 'manual_sos_button';
  const sosFamilyNotified = sosAlertRecord
    ? Boolean(sosAlertRecord.familyNotified)
    : Boolean(activeSosAlert?.familyNotified);
  const sosFamilyNotifiedBy = sosAlertRecord?.familyNotifiedBy ?? activeSosAlert?.familyNotifiedBy;
  const sosFamilyNotifiedAt = sosAlertRecord?.familyNotifiedAt ?? activeSosAlert?.familyNotifiedAt;

  const sosNotifier = useAlertFamilyNotifier({
    alertId: activeSosAlert?.alertId ?? '__inactive_sos__',
    userId: activeSosAlert?.userId ?? '',
    level: sosAlertLevel,
    onPingFamily: pingFamily,
    storedResult: activeSosAlert?.alertId ? alertPingResults[activeSosAlert.alertId] : undefined,
    onClearStoredResult: clearAlertPingResult,
  });

  const routePatientId = typeof params?.patientId === 'string' ? params.patientId.trim() : '';
  const targetPatientId = routePatientId || selectedPatientId || '';
  const activePatient = targetPatientId
    ? patients.find((p) => p.userId === targetPatientId)
    : undefined;

  useEffect(() => {
    if (routePatientId && activePatient && activePatient.userId !== selectedPatientId) {
      selectPatient(activePatient.userId);
    }
  }, [routePatientId, activePatient, selectedPatientId, selectPatient]);

  const unacknowledgedCount = alerts.filter((a) => !a.acknowledgedAt).length;

  const syncTimeLabel = useMemo(() => {
    if (!lastSyncedAt) return '';
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-US', {
        timeStyle: 'short',
      }).format(new Date(lastSyncedAt));
    } catch {
      return '';
    }
  }, [lastSyncedAt, locale]);

  const quickDropdownMatches = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return patients.filter((p) => matchesPatientSearch(p, searchQuery)).slice(0, 6);
  }, [patients, searchQuery]);

  if (!sessionHydrated || !staffSession) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-slate-50 text-xs font-medium text-slate-500"
      >
        {t.common.loadingPortal}
      </div>
    );
  }

  function displayNameOf(p: ExtendedPatient): string {
    return localizePatientName(p, locale);
  }

  function handleQuickPdf(patient: ExtendedPatient) {
    const report = buildLocalClinicalReport(
      patient,
      staffSession?.name || 'Attending Physician',
      'full',
      locale
    );
    void downloadClinicalReportPdf(report, patient, locale);
  }

  const localizedStaffName = localizeText(staffSession.name, locale);
  const localizedStaffTitle = localizeText(staffSession.title, locale);
  const localizedHospitalName = localizeText(staffSession.hospitalName, locale);
  const ChevronDir = isRtl ? ChevronLeft : ChevronRight;

  const overviewHref = localePath('/');
  const customersHref = localePath('/patients');
  const profileHref = activePatient
    ? localePath(`/patients/${activePatient.userId}`)
    : localePath('/patients');
  const reportsHref = activePatient
    ? localePath(`/reports/${activePatient.userId}`)
    : localePath('/reports');
  const alertsHref = localePath('/alerts');
  const chatHref = localePath('/chat');
  const messagesHref = localePath('/messages');
  const accountHref = localePath('/account');
  const teamHref = localePath('/team');
  const isAccountActive = pathname === accountHref || pathname.startsWith(`${accountHref}/`);

  interface ShellNavItem {
    id: string;
    href: string;
    active: boolean;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    isAlertBadge?: boolean;
  }

  const navItems: ShellNavItem[] = [
    {
      id: 'overview',
      href: overviewHref,
      active: pathname === overviewHref || pathname === `${overviewHref}/`,
      label: t.nav.overview,
      icon: LayoutDashboard,
    },
    {
      id: 'customers',
      href: customersHref,
      active: pathname === customersHref,
      label: t.nav.customers,
      icon: Users,
      badge: patients.length,
    },
    {
      id: 'profile',
      href: profileHref,
      active: pathname.startsWith(`${customersHref}/`),
      label: t.nav.profile,
      icon: User,
    },
    {
      id: 'reports',
      href: reportsHref,
      active: pathname.startsWith(localePath('/reports')),
      label: t.nav.reports,
      icon: FileText,
    },
    {
      id: 'chat',
      href: chatHref,
      active: pathname === chatHref || pathname.startsWith(`${chatHref}/`),
      label: t.nav.aiAssistant,
      icon: Bot,
    },
    {
      id: 'messages',
      href: messagesHref,
      active: pathname === messagesHref || pathname.startsWith(`${messagesHref}/`),
      label: t.nav.messages,
      icon: MessageSquare,
      badge: careUnreadCount > 0 ? careUnreadCount : undefined,
      isAlertBadge: true,
    },
    {
      id: 'alerts',
      href: alertsHref,
      active: pathname.startsWith(alertsHref),
      label: t.nav.alerts,
      icon: Bell,
      badge: unacknowledgedCount > 0 ? unacknowledgedCount : undefined,
      isAlertBadge: true,
    },
    {
      id: 'account',
      href: accountHref,
      active: isAccountActive,
      label: t.nav.account,
      icon: UserCog,
    },
  ];

  if (staffSession?.permissions?.includes('manage_staff')) {
    navItems.push({
      id: 'team',
      href: teamHref,
      active: pathname === teamHref || pathname.startsWith(`${teamHref}/`),
      label: t.nav.team,
      icon: ShieldCheck,
    });
  }

  const sosPatientDisplay = activeSosAlert
    ? locale === 'ar' && activeSosAlert.patientNameAr
      ? activeSosAlert.patientNameAr
      : activeSosAlert.patientName || t.sosBanner.unknownPatient
    : '';
  const sosMessageDisplay = activeSosAlert
    ? locale === 'ar' && activeSosAlert.messageAr
      ? activeSosAlert.messageAr
      : localizeText(activeSosAlert.message, locale)
    : '';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Persistent Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 flex w-64 flex-col border-e border-slate-200 bg-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 print:hidden ${
          mobileMenuOpen
            ? 'translate-x-0'
            : isRtl
            ? 'translate-x-full'
            : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <Link href={overviewHref} className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-600 text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">{t.common.brandShort}</p>
              <p className="text-[11px] font-medium text-green-700">{t.common.careTeamBadge}</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* <div className="px-4 py-3">
          <div className="flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2 text-[11px] font-semibold text-green-800">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
            <span className="truncate">{localizedHospitalName}</span>
          </div>
        </div> */}

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
            {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                  item.active
                    ? 'bg-green-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.active
                        ? 'bg-white/20 text-white'
                        : item.isAlertBadge
                        ? 'bg-red-100 text-red-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Active Customer Mini Card */}
        {activePatient && (
          <div className="mx-3 mb-3 shrink-0 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {t.nav.activePersonProfile}
            </p>
            <Link
              href={localePath(`/patients/${activePatient.userId}`)}
              className="mt-1 block truncate text-xs font-bold text-slate-900 hover:text-green-700 hover:underline"
            >
              {displayNameOf(activePatient)}
            </Link>
            <p className="text-[11px] text-slate-500">
              <span dir="ltr">{activePatient.mrn || activePatient.userId}</span> •{' '}
              {t.common.riskSuffix} {Math.round(activePatient.currentRiskScore * 100)}%
            </p>
            <button
              type="button"
              onClick={() => handleQuickPdf(activePatient)}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-green-50 hover:text-green-700"
            >
              <FileDown className="h-3.5 w-3.5" />
              {t.common.instantPdf}
            </button>
          </div>
        )}

        {/* Signed-in Clinician Footer */}
        <div className="shrink-0 border-t border-slate-100 p-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={accountHref}
              onClick={() => setMobileMenuOpen(false)}
              title={t.nav.accountShort}
              className={`min-w-0 flex-1 rounded-xl px-2.5 py-2 transition ${
                isAccountActive
                  ? 'bg-green-50 ring-1 ring-green-200'
                  : 'hover:bg-slate-100'
              }`}
            >
              <p
                className={`truncate text-xs font-bold ${
                  isAccountActive ? 'text-green-800' : 'text-slate-900'
                }`}
              >
                {localizedStaffName}
              </p>
              <p className="truncate text-[11px] text-slate-500">{localizedStaffTitle}</p>
              {staffSession ? (
                <span className="mt-1 inline-flex rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-700 ring-1 ring-green-100">
                  {translateStaffRole(staffSession.role, locale)}
                </span>
              ) : null}
            </Link>
            <button
              type="button"
              onClick={signOut}
              title={t.nav.signOut}
              aria-label={t.nav.signOut}
              className="shrink-0 rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* LIVE SOS EMERGENCY BANNER (Sticky Top Pulsing Red) */}
        {activeSosAlert && (
          <div
            role="alert"
            aria-live="assertive"
            className="sticky top-0 z-50 border-b-2 border-red-900 bg-red-600 px-4 py-3 text-white shadow-lg print:hidden"
          >
            <div className="mx-auto max-w-7xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 animate-pulse items-center justify-center rounded-xl bg-white text-red-600 shadow">
                    <AlertOctagon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="animate-pulse rounded-full bg-red-900 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                        {t.sosBanner.badge}
                      </span>
                      <AlertTriggerSourceBadge
                        triggerSource={sosTriggerSource}
                        type={sosAlertType}
                        tone="banner"
                      />
                      <span className="text-sm font-bold">
                        {t.sosBanner.triggeredBy} {sosPatientDisplay}
                      </span>
                      {activeSosAlert.phone && (
                        <span dir="ltr" className="text-xs text-red-100">
                          ({activeSosAlert.phone})
                        </span>
                      )}
                      <span className="text-[11px] text-red-100">
                        • {formatDateTime(activeSosAlert.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-red-50">{sosMessageDisplay}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <CheckInStatusBadge
                        checkInStatus={sosPatient?.checkInStatus}
                        compact
                        tone="banner"
                      />
                      <FamilyNotifiedBadge
                        familyNotified={sosFamilyNotified}
                        familyNotifiedBy={sosFamilyNotifiedBy}
                        familyNotifiedAt={sosFamilyNotifiedAt}
                        tone="banner"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <NotifyFamilyButton
                    familyNotified={sosFamilyNotified}
                    busy={sosNotifier.busy}
                    onClick={() => void sosNotifier.triggerPing()}
                    tone="banner"
                  />
                  {activeSosAlert.mapsLink && (
                    <a
                      href={activeSosAlert.mapsLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-red-300/40 hover:bg-red-900"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {t.sosBanner.openMap}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <Link
                    href={localePath(`/patients/${activeSosAlert.userId}`)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-red-700 shadow-sm hover:bg-red-50"
                  >
                    {t.sosBanner.openProfile}
                  </Link>
                  <button
                    type="button"
                    onClick={dismissSosAlert}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/30 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t.sosBanner.dismiss}
                  </button>
                </div>
              </div>

              <AlertNotifyTelemetryPanel
                familyNotified={sosFamilyNotified}
                state={sosNotifier}
                tone="banner"
              />
            </div>
          </div>
        )}

        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6 print:hidden">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 lg:hidden"
                aria-label={t.nav.openNavAria}
              >
                <Menu className="h-4 w-4" />
              </button>

              {/* Omni-Search Bar routed to /patients/[id] and /patients?q= */}
              <div className="relative flex-1 max-w-xl">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setQuickSearchFocused(true)}
                  onBlur={() => setTimeout(() => setQuickSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setQuickSearchFocused(false);
                      const q = searchQuery.trim();
                      router.push(
                        q
                          ? `${localePath('/patients')}?q=${encodeURIComponent(q)}`
                          : localePath('/patients')
                      );
                    }
                  }}
                  placeholder={t.header.searchPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pe-9 ps-10 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-green-500 focus:bg-white focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                {quickSearchFocused && searchQuery.trim().length > 0 && (
                  <div className="absolute start-0 end-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                    {quickDropdownMatches.length === 0 ? (
                      <div className="flex items-center justify-between p-4 text-xs text-slate-500">
                        <span>
                          {t.header.noSearchMatch} &ldquo;{searchQuery}&rdquo;
                        </span>
                        <button
                          type="button"
                          onMouseDown={() => setAddModalOpen(true)}
                          className="font-semibold text-green-700 hover:underline"
                        >
                          {t.header.addNewCustomerCta}
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {quickDropdownMatches.map((m) => (
                          <button
                            key={m.userId}
                            type="button"
                            onMouseDown={() => {
                              setQuickSearchFocused(false);
                              router.push(localePath(`/patients/${m.userId}`));
                            }}
                            className="flex w-full items-center justify-between px-4 py-3 text-start hover:bg-green-50/70"
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-900">
                                {displayNameOf(m)}{' '}
                                {locale === 'en' && m.nameAr && (
                                  <span className="font-normal text-slate-500">({m.nameAr})</span>
                                )}
                                {locale === 'ar' && (
                                  <span className="font-normal text-slate-500">({m.name})</span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                <span dir="ltr">{m.phone || t.common.noPhoneOnFile}</span> •{' '}
                                <span dir="ltr">{m.mrn || m.userId}</span>
                                {m.nationalId ? (
                                  <>
                                    {' '}• {translateIdType(resolvePatientIdType(m), locale)}:{' '}
                                    <span dir="ltr" className="font-mono">
                                      {m.nationalId}
                                    </span>
                                  </>
                                ) : null}{' '}
                                • {localizeText(m.city, locale) || localizeText('Riyadh', locale)}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[10px] font-bold text-green-800">
                              {t.common.openProfile} <ChevronDir className="h-3 w-3" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <LanguageToggle />

              <div
                className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium sm:inline-flex ${
                  wsConnected
                    ? 'border-green-200 bg-green-50 text-green-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    wsConnected ? 'bg-green-500 animate-pulse' : 'bg-emerald-400'
                  }`}
                />
                <span>{wsConnected ? t.header.liveTelemetry : t.header.autoSyncActive}</span>
                {syncTimeLabel && (
                  <span className="border-s border-current/20 ps-2 text-[10px] opacity-80">
                    {t.header.syncedAtPrefix} {syncTimeLabel}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void refreshData({ silent: false })}
                disabled={loading}
                title={t.header.refreshData}
                aria-label={t.header.refreshData}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-green-600' : ''}`} />
                <span className="hidden md:inline">{t.header.refreshData}</span>
              </button>

              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700"
              >
                <Plus className="h-4 w-4" />
                {t.header.addCustomerBtn}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 print:p-0">
          {apiError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 print:hidden"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span>
                  {t.header.apiSyncError} {apiError}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void refreshData()}
                className="rounded-lg bg-white px-3 py-1 font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
              >
                {t.header.retryBtn}
              </button>
            </div>
          )}

          {(loading || !initialDataLoaded) && patients.length === 0 && !apiError ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-12 text-xs font-medium text-slate-500">
              <RefreshCw className="me-2 h-4 w-4 animate-spin text-green-600" />
              {t.header.syncingData}
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      <AddCustomerModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreateCustomer={createCustomer}
      />
    </div>
  );
}
