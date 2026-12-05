'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  Plus,
  Power,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import type { HospitalStaffSession, StaffPermission } from '@dht/types';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { translateStaffRole } from '@/i18n/messages';
import { ApiError } from '@/lib/apiClient';

const ROLE_OPTIONS: HospitalStaffSession['role'][] = [
  'super_admin',
  'hospital_admin',
  'physician',
  'care_agent',
];

/** Mirrors the server-side role defaults; the server remains authoritative. */
const ROLE_DEFAULT_PERMISSIONS: Record<HospitalStaffSession['role'], StaffPermission[]> = {
  super_admin: [
    'manage_staff',
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  hospital_admin: [
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  physician: [
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  care_agent: [
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
};

interface StaffFormState {
  id?: string;
  name: string;
  title: string;
  department: string;
  email: string;
  password: string;
  role: HospitalStaffSession['role'];
  active: boolean;
}

const EMPTY_FORM: StaffFormState = {
  name: '',
  title: '',
  department: '',
  email: '',
  password: '',
  role: 'care_agent',
  active: true,
};

function roleBadgeClass(role: HospitalStaffSession['role']): string {
  switch (role) {
    case 'super_admin':
      return 'bg-purple-50 text-purple-700 ring-purple-100';
    case 'hospital_admin':
      return 'bg-blue-50 text-blue-700 ring-blue-100';
    case 'physician':
      return 'bg-green-50 text-green-700 ring-green-100';
    default:
      return 'bg-slate-100 text-slate-600 ring-slate-200';
  }
}

function TeamContent() {
  const {
    staffSession,
    listStaff,
    createStaffMember,
    updateStaffMember,
    deactivateStaffMember,
    getHospitalWhatsAppNumber,
    updateHospitalWhatsAppNumber,
  } = useHospitalStore();
  const { locale, t } = useI18n();
  const canManage = Boolean(staffSession?.permissions?.includes('manage_staff'));

  const [members, setMembers] = useState<HospitalStaffSession[]>([]);
  const [loading, setLoading] = useState(canManage);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<StaffFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState<HospitalStaffSession | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [hospitalWhatsapp, setHospitalWhatsapp] = useState('');
  const [loadingHospitalWhatsapp, setLoadingHospitalWhatsapp] = useState(false);
  const [savingHospitalWhatsapp, setSavingHospitalWhatsapp] = useState(false);
  const [hospitalWhatsappError, setHospitalWhatsappError] = useState('');
  const [hospitalWhatsappNotice, setHospitalWhatsappNotice] = useState('');

  const reload = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    setLoadError('');
    try {
      setMembers(await listStaff());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t.team.loadError);
    } finally {
      setLoading(false);
    }
  }, [canManage, listStaff, t.team.loadError]);

  useEffect(() => {
    if (!canManage) return;
    void reload();
    // Intentionally re-run only when the hospital session or access changes;
    // the store recreates helper identities on every 8s telemetry refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, staffSession?.hospitalId]);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    setLoadingHospitalWhatsapp(true);
    setHospitalWhatsappError('');
    void getHospitalWhatsAppNumber()
      .then((number) => {
        if (!cancelled) setHospitalWhatsapp(number);
      })
      .catch((err) => {
        if (!cancelled) {
          setHospitalWhatsappError(
            err instanceof Error ? err.message : t.team.whatsappLoadError
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHospitalWhatsapp(false);
      });
    return () => {
      cancelled = true;
    };
    // The context recreates API methods during telemetry refreshes; only reload
    // when the administrator or assigned hospital changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, staffSession?.hospitalId]);

  async function saveHospitalWhatsapp() {
    if (savingHospitalWhatsapp) return;
    setSavingHospitalWhatsapp(true);
    setHospitalWhatsappError('');
    setHospitalWhatsappNotice('');
    try {
      const saved = await updateHospitalWhatsAppNumber(hospitalWhatsapp.trim());
      setHospitalWhatsapp(saved);
      setHospitalWhatsappNotice(t.team.whatsappSaved);
    } catch (err) {
      setHospitalWhatsappError(
        err instanceof ApiError && err.status === 400
          ? t.team.whatsappInvalid
          : err instanceof Error
            ? err.message
            : t.team.whatsappSaveError
      );
    } finally {
      setSavingHospitalWhatsapp(false);
    }
  }

  const activeCount = useMemo(
    () => members.filter((m) => m.active !== false).length,
    [members]
  );

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setFormError('');
    setNotice('');
  }

  function openEdit(member: HospitalStaffSession) {
    setForm({
      id: member.id,
      name: member.name,
      title: member.title,
      department: member.department,
      email: member.email,
      password: '',
      role: member.role,
      active: member.active !== false,
    });
    setFormError('');
    setNotice('');
  }

  async function submitForm() {
    if (!form || saving) return;
    if (!form.name.trim() || !form.title.trim() || !form.department.trim() || !form.email.trim()) {
      setFormError(t.team.saveError);
      return;
    }
    if (!form.id && form.password.trim().length < 8) {
      setFormError(t.team.passwordHint);
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (form.id) {
        const patch: Parameters<typeof updateStaffMember>[1] = {
          name: form.name.trim(),
          title: form.title.trim(),
          department: form.department.trim(),
          email: form.email.trim().toLowerCase(),
          role: form.role,
          active: form.active,
        };
        if (form.password.trim()) patch.password = form.password.trim();
        await updateStaffMember(form.id, patch);
        setNotice(t.team.updatedSuccess);
      } else {
        await createStaffMember({
          name: form.name.trim(),
          title: form.title.trim(),
          department: form.department.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password.trim(),
          role: form.role,
        });
        setNotice(t.team.createdSuccess);
      }
      setForm(null);
      await reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setFormError(t.team.emailConflict);
      } else {
        setFormError(err instanceof Error ? err.message : t.team.saveError);
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeactivation() {
    if (!confirmDeactivate || deactivating) return;
    setDeactivating(true);
    try {
      await deactivateStaffMember(confirmDeactivate.id);
      setNotice(t.team.deactivatedSuccess);
      setConfirmDeactivate(null);
      await reload();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t.team.saveError);
    } finally {
      setDeactivating(false);
    }
  }

  const permissions: StaffPermission[] = form
    ? ROLE_DEFAULT_PERMISSIONS[form.role] ?? []
    : [];

  const header = (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-green-600" />
            {t.team.pageTitle}
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-500">{t.team.pageSubtitle}</p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-green-700"
          >
            <Plus className="h-4 w-4" />
            {t.team.addMember}
          </button>
        ) : null}
      </div>

      {canManage ? (
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2">
            <p className="text-[10px] font-medium text-slate-500">{t.team.memberCount}</p>
            <p className="text-base font-bold tabular-nums text-slate-900">{members.length}</p>
          </div>
          <div className="rounded-2xl border border-green-100 bg-green-50/70 px-3.5 py-2">
            <p className="text-[10px] font-medium text-green-700">{t.team.activeCount}</p>
            <p className="text-base font-bold tabular-nums text-green-800">{activeCount}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2">
            <p className="text-[10px] font-medium text-slate-500">{t.team.role}</p>
            <p className="text-base font-bold text-slate-900">
              {new Set(members.map((m) => m.role)).size}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );

  if (!canManage) {
    return (
      <HospitalShell>
        <div className="space-y-5">
          {header}
          <section className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h2 className="text-sm font-bold text-amber-900">{t.team.lockedTitle}</h2>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">{t.team.lockedBody}</p>
              </div>
            </div>
          </section>
        </div>
      </HospitalShell>
    );
  }

  return (
    <HospitalShell>
      <div className="space-y-5">
        {header}

        {notice ? (
          <div className="flex items-center justify-between rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-xs font-semibold text-green-800">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice('')} aria-label={t.common.dismiss}>
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {loadError ? (
          <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-4 w-4" />
            {loadError}
          </div>
        ) : null}

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900">{t.team.whatsappTitle}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.team.whatsappDescription}
              </p>
              <label className="mt-4 block max-w-lg">
                <span className="text-[11px] font-semibold text-slate-600">
                  {t.team.whatsappNumber}
                </span>
                <input
                  type="tel"
                  dir="ltr"
                  value={hospitalWhatsapp}
                  onChange={(event) => {
                    setHospitalWhatsapp(event.target.value);
                    setHospitalWhatsappError('');
                    setHospitalWhatsappNotice('');
                  }}
                  placeholder={t.team.whatsappPlaceholder}
                  disabled={loadingHospitalWhatsapp || savingHospitalWhatsapp}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400 disabled:bg-slate-50"
                />
              </label>
              {hospitalWhatsappError ? (
                <p role="alert" className="mt-2 text-xs font-semibold text-red-600">
                  {hospitalWhatsappError}
                </p>
              ) : null}
              {hospitalWhatsappNotice ? (
                <p role="status" className="mt-2 text-xs font-semibold text-green-700">
                  {hospitalWhatsappNotice}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => void saveHospitalWhatsapp()}
                disabled={loadingHospitalWhatsapp || savingHospitalWhatsapp}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {loadingHospitalWhatsapp || savingHospitalWhatsapp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {savingHospitalWhatsapp ? t.team.whatsappSaving : t.team.whatsappSave}
              </button>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center gap-2 p-6 text-xs font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t.team.loading}
            </div>
          ) : members.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">{t.team.noMembers}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {members.map((member) => (
                <li
                  key={member.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-900">{member.name}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${roleBadgeClass(
                          member.role
                        )}`}
                      >
                        {translateStaffRole(member.role, locale)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          member.active === false
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-green-50 text-green-700'
                        }`}
                      >
                        {member.active === false ? t.team.inactive : t.team.active}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{member.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3 w-3" />
                        {member.department}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" />
                        {member.email}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(member)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <UserCog className="h-3.5 w-3.5" />
                      {t.team.edit}
                    </button>
                    {member.active !== false && member.id !== staffSession?.id ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeactivate(member)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Power className="h-3.5 w-3.5" />
                        {t.team.deactivate}
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {form ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                {form.id ? t.team.editMember : t.team.addMember}
              </h2>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label={t.common.close}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="text-[11px] font-semibold text-slate-600">{t.team.name}</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                />
              </label>
              <label>
                <span className="text-[11px] font-semibold text-slate-600">{t.team.title}</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                />
              </label>
              <label>
                <span className="text-[11px] font-semibold text-slate-600">
                  {t.team.department}
                </span>
                <input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="text-[11px] font-semibold text-slate-600">{t.team.email}</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                />
              </label>
              <label>
                <span className="text-[11px] font-semibold text-slate-600">{t.team.role}</span>
                <select
                  value={form.role}
                  onChange={(e) =>
                    setForm({ ...form, role: e.target.value as HospitalStaffSession['role'] })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {translateStaffRole(role, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[11px] font-semibold text-slate-600">
                  {form.id ? t.team.newPasswordOptional : t.team.password}
                </span>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                />
              </label>
            </div>

            <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-600">{t.team.permissions}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {permissions.map((permission) => (
                  <span
                    key={permission}
                    className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200"
                  >
                    {t.permissionLabels[permission]}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-slate-500">{t.team.permissionsHint}</p>
            </div>

            {form.id ? (
              <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-green-600"
                />
                {t.team.active}
              </label>
            ) : null}

            {formError ? (
              <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-red-600">
                <AlertTriangle className="h-3.5 w-3.5" />
                {formError}
              </p>
            ) : null}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void submitForm()}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {saving
                  ? form.id
                    ? t.team.savingMember
                    : t.team.creatingMember
                  : t.team.saveMember}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDeactivate ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h2 className="text-sm font-bold text-slate-900">{t.team.confirmDeactivateTitle}</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {t.team.confirmDeactivateBody}
            </p>
            <p className="mt-2 text-xs font-semibold text-slate-800">{confirmDeactivate.name}</p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeactivate(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void confirmDeactivation()}
                disabled={deactivating}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deactivating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {deactivating ? t.team.deactivating : t.team.deactivate}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </HospitalShell>
  );
}

export default function TeamPage() {
  return <TeamContent />;
}
