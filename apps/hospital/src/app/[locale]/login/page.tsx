'use client';

import { HospitalLogin } from '@/components/HospitalLogin';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';

export default function LoginPage() {
  const { signIn, demoSignIn, sessionHydrated } = useHospitalStore();
  const { isRtl, t } = useI18n();

  if (!sessionHydrated) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-slate-50 text-xs font-medium text-slate-500"
      >
        {t.common.loadingPortal}
      </div>
    );
  }

  return <HospitalLogin onSignIn={signIn} onDemoSignIn={demoSignIn} />;
}
