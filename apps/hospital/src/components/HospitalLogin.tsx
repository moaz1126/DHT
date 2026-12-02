'use client';

import { useState } from 'react';
import {
  Activity,
  Building2,
  Eye,
  EyeOff,
  FileText,
  HeartPulse,
  Lock,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { ApiError } from '@/lib/apiClient';
import { DEMO_STAFF_HINTS } from '@/lib/demoData';
import { useI18n } from '@/i18n/I18nContext';
import { localizeText } from '@/i18n/clinicalText';
import { translateStaffRole } from '@/i18n/messages';
import { LanguageToggle } from './LanguageToggle';

interface Props {
  onSignIn: (email: string, password: string) => Promise<void>;
  onDemoSignIn: (email: string) => Promise<void>;
}

export function HospitalLogin({ onSignIn, onDemoSignIn }: Props) {
  const { locale, isRtl, t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [facilityCode, setFacilityCode] = useState('KFSH-RYD-01');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError(t.login.errMissingCreds);
      return;
    }

    setLoading(true);
    try {
      await onSignIn(cleanEmail, password);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError(t.login.errInvalidCreds);
        } else {
          setError(err.message || t.login.errInvalidCreds);
        }
      } else {
        setError(t.login.errApiUnreachable);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoClick(staffEmail: string) {
    setError('');
    setEmail(staffEmail);
    setPassword('');
    setDemoLoadingEmail(staffEmail);

    try {
      await onDemoSignIn(staffEmail);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setError(t.login.errDemoDisabled);
        } else {
          setError(err.message);
        }
      } else {
        setError(t.login.errApiUnreachable);
      }
    } finally {
      setDemoLoadingEmail(null);
    }
  }

  const isBusy = loading || demoLoadingEmail !== null;

  return (
    <main dir={isRtl ? 'rtl' : 'ltr'} className="flex min-h-screen bg-slate-950">
      {/* Left Clinical Brand Showcase */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-emerald-950 via-green-900 to-slate-950 p-10 text-white lg:flex lg:w-1/2">
        <div className="pointer-events-none absolute -end-24 -top-24 h-96 w-96 rounded-full bg-green-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-24 h-80 w-80 rounded-full bg-emerald-400/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-500 text-white shadow-lg shadow-green-500/30">
            <HeartPulse className="h-7 w-7" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">{t.common.brandTitle}</p>
            <p className="text-xs text-emerald-200">{t.common.hospitalPortalSubtitle}</p>
          </div>
        </div>

        <div className="relative my-auto max-w-lg space-y-6 py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Building2 className="h-3.5 w-3.5" />
            {t.login.networkBadge}
          </span>
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            {t.login.heroTitle}
          </h1>
          <p className="text-sm leading-relaxed text-emerald-100/80">
            {t.login.heroSubtitle}
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
              <Sparkles className="h-5 w-5 text-green-400" />
              <p className="mt-2 text-sm font-semibold">{t.login.featureAiTitle}</p>
              <p className="mt-1 text-xs text-emerald-100/70">{t.login.featureAiDesc}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
              <FileText className="h-5 w-5 text-green-400" />
              <p className="mt-2 text-sm font-semibold">{t.login.featurePdfTitle}</p>
              <p className="mt-1 text-xs text-emerald-100/70">{t.login.featurePdfDesc}</p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-xs text-emerald-200/80">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-green-400" />
            {t.login.rbacFooter}
          </span>
          <span>{t.login.liveSyncFooter}</span>
        </div>
      </section>

      {/* Right Sign-In Form */}
      <section className="flex w-full flex-col justify-center bg-slate-50 px-6 py-10 sm:px-12 lg:w-1/2">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-3 lg:hidden">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-600 text-white">
                <HeartPulse className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">{t.login.mobilePortalName}</h1>
                <p className="text-xs text-slate-500">{t.login.mobilePortalSub}</p>
              </div>
            </div>
            <div className="ms-auto">
              <LanguageToggle />
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60">
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-700">
                <Activity className="h-3.5 w-3.5" />
                {t.login.staffSignInPill}
              </span>
              <h2 className="mt-2 text-2xl font-bold text-slate-900">{t.login.title}</h2>
              <p className="mt-1 text-xs text-slate-500">{t.login.subtitle}</p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.login.facilityIdLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={facilityCode}
                  onChange={(e) => setFacilityCode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-green-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.login.emailLabel}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.login.emailPlaceholder}
                  autoComplete="email"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-green-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.login.passwordLabel}
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.login.passwordPlaceholder}
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pe-10 text-sm text-slate-900 focus:border-green-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={t.login.togglePasswordAria}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-400">{t.login.rememberMe}</p>

              <button
                type="submit"
                disabled={isBusy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-green-700 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {loading ? t.login.verifyingBtn : t.login.submitBtn}
              </button>
            </form>

            {/* One-Click Dev Staff Sign-In via /api/auth/staff/demo-login */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <UserCheck className="h-3.5 w-3.5 text-green-600" />
                {t.login.demoAccountsTitle}
              </p>
              <div className="space-y-2">
                {DEMO_STAFF_HINTS.map((acc) => {
                  const isSigningThis = demoLoadingEmail === acc.email;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDemoClick(acc.email)}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-start transition hover:border-green-400 hover:bg-green-50/50 disabled:opacity-60"
                    >
                      <div>
                        <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-800">
                          {localizeText(acc.name, locale)}
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ring-1 ${
                              acc.role === 'super_admin'
                                ? 'bg-purple-50 text-purple-700 ring-purple-100'
                                : acc.role === 'hospital_admin'
                                  ? 'bg-blue-50 text-blue-700 ring-blue-100'
                                  : acc.role === 'physician'
                                    ? 'bg-green-50 text-green-700 ring-green-100'
                                    : 'bg-slate-100 text-slate-600 ring-slate-200'
                            }`}
                          >
                            {translateStaffRole(acc.role, locale)}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {localizeText(acc.title, locale)} • <span dir="ltr">{acc.email}</span>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700">
                        <LogIn className="h-3.5 w-3.5" />
                        {isSigningThis ? t.login.signingInDemoBtn : t.common.select}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
