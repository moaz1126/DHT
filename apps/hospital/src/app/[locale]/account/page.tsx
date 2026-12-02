'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizeText } from '@/i18n/clinicalText';
import { ApiError } from '@/lib/apiClient';

function AccountSettingsContent() {
  const { staffSession, refreshStaffProfile, updateStaffProfile, changeStaffPassword } =
    useHospitalStore();
  const { locale, t } = useI18n();

  const [name, setName] = useState(staffSession?.name ?? '');
  const [title, setTitle] = useState(staffSession?.title ?? '');
  const [department, setDepartment] = useState(staffSession?.department ?? '');
  const [email, setEmail] = useState(staffSession?.email ?? '');
  const profileDirtyRef = useRef(false);
  const fetchedOnMountRef = useRef(false);

  const [syncingProfile, setSyncingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  useEffect(() => {
    if (fetchedOnMountRef.current) return;
    fetchedOnMountRef.current = true;
    let active = true;
    setSyncingProfile(true);
    void refreshStaffProfile()
      .then((fresh) => {
        if (!active || !fresh || profileDirtyRef.current) return;
        setName(fresh.name);
        setTitle(fresh.title);
        setDepartment(fresh.department);
        setEmail(fresh.email);
      })
      .catch(() => {
        // Keep hydrated session values if background refresh fails
      })
      .finally(() => {
        if (active) setSyncingProfile(false);
      });

    return () => {
      active = false;
    };
  }, [refreshStaffProfile]);

  useEffect(() => {
    if (!staffSession || profileDirtyRef.current) return;
    setName(staffSession.name);
    setTitle(staffSession.title);
    setDepartment(staffSession.department);
    setEmail(staffSession.email);
  }, [staffSession]);

  if (!staffSession) return null;

  const initials = staffSession.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const roleLabel =
    staffSession.role === 'hospital_admin'
      ? t.account.roleHospitalAdmin
      : t.account.rolePhysician;

  const localizedHospital = localizeText(staffSession.hospitalName, locale);

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');

    const cleanName = name.trim();
    const cleanTitle = title.trim();
    const cleanDepartment = department.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanTitle || !cleanDepartment) {
      setProfileError(t.account.errProfileFieldsRequired);
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setProfileError(t.account.errEmailInvalid);
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateStaffProfile({
        name: cleanName,
        title: cleanTitle,
        department: cleanDepartment,
        email: cleanEmail,
      });
      profileDirtyRef.current = false;
      setName(updated.name);
      setTitle(updated.title);
      setDepartment(updated.department);
      setEmail(updated.email);
      setProfileSuccess(t.account.profileSaveSuccess);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setProfileError(t.account.errEmailConflict);
      } else if (err instanceof Error) {
        setProfileError(err.message || t.account.errProfileSaveFailed);
      } else {
        setProfileError(t.account.errProfileSaveFailed);
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError(t.account.errCurrentPasswordRequired);
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError(t.account.errNewPasswordShort);
      return;
    }
    if (newPassword.length > 128) {
      setPasswordError(t.account.errNewPasswordLong);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t.account.errPasswordsMismatch);
      return;
    }

    setSavingPassword(true);
    try {
      await changeStaffPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setPasswordSuccess(t.account.passwordChangeSuccess);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && /incorrect/i.test(err.message)) {
        setPasswordError(t.account.errWrongCurrentPassword);
      } else if (err instanceof Error) {
        setPasswordError(err.message || t.account.errPasswordChangeFailed);
      } else {
        setPasswordError(t.account.errPasswordChangeFailed);
      }
    } finally {
      setSavingPassword(false);
    }
  }

  const passwordsMismatchLive =
    confirmNewPassword.length > 0 && newPassword !== confirmNewPassword;

  return (
    <div className="space-y-6">
      {/* Staff Identity & Role Summary Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-green-600 text-lg font-bold text-white shadow-sm">
              {initials || <UserCog className="h-6 w-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900">{t.account.pageTitle}</h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    staffSession.role === 'hospital_admin'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-green-100 text-green-800'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {roleLabel}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{t.account.pageSubtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-green-200 bg-green-50 px-3.5 py-2 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-green-700">
                {t.account.hospitalLabel}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 font-bold text-green-950">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
                <span>{localizedHospital}</span>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {t.account.facilityIdLabel}
              </p>
              <p dir="ltr" className="mt-0.5 font-mono font-bold text-slate-800">
                {staffSession.hospitalId}
              </p>
            </div>
          </div>
        </div>

        {syncingProfile && (
          <p className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <RefreshCw className="h-3 w-3 animate-spin text-green-600" />
            {t.account.syncingAccount}
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Section A: Staff Profile Information */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t.account.profileSectionTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.account.profileSectionSubtitle}</p>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
            {profileError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{profileError}</span>
              </div>
            )}

            {profileSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-xs font-medium text-green-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                <span>{profileSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.account.nameLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={name}
                  onChange={(e) => {
                    profileDirtyRef.current = true;
                    setName(e.target.value);
                  }}
                  placeholder={t.account.namePlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.account.titleLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => {
                    profileDirtyRef.current = true;
                    setTitle(e.target.value);
                  }}
                  placeholder={t.account.titlePlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.account.departmentLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={department}
                  onChange={(e) => {
                    profileDirtyRef.current = true;
                    setDepartment(e.target.value);
                  }}
                  placeholder={t.account.departmentPlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  {t.account.emailLabel}
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => {
                      profileDirtyRef.current = true;
                      setEmail(e.target.value);
                    }}
                    placeholder={t.account.emailPlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-3.5 ps-10 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-60"
              >
                {savingProfile ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {savingProfile ? t.account.savingProfileBtn : t.account.saveProfileBtn}
              </button>
            </div>
          </form>
        </section>

        {/* Section B: Change Password & Security */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t.account.securitySectionTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.account.securitySectionSubtitle}</p>
            </div>
          </div>

          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
            {passwordError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-xs font-medium text-green-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700">
                {t.account.currentPasswordLabel}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showCurrentPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t.account.currentPasswordPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-10 ps-3.5 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  aria-label={t.account.togglePasswordAria}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showCurrentPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">
                {t.account.newPasswordLabel}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.account.newPasswordPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-10 ps-3.5 text-sm text-slate-900 focus:border-green-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={t.account.togglePasswordAria}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">{t.account.passwordHint}</p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">
                {t.account.confirmPasswordLabel}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder={t.account.confirmPasswordPlaceholder}
                  className={`w-full rounded-xl border bg-slate-50 py-2.5 pe-10 ps-3.5 text-sm text-slate-900 focus:bg-white focus:outline-none ${
                    passwordsMismatchLive
                      ? 'border-red-300 focus:border-red-500'
                      : 'border-slate-200 focus:border-green-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={t.account.togglePasswordAria}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {passwordsMismatchLive && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {t.account.errPasswordsMismatch}
                </p>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
              >
                {savingPassword ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {savingPassword ? t.account.changingPasswordBtn : t.account.changePasswordBtn}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <HospitalShell>
      <AccountSettingsContent />
    </HospitalShell>
  );
}
