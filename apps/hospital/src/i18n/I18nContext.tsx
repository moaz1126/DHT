'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MESSAGES, type Locale, type Messages } from './messages';

interface I18nContextValue {
  locale: Locale;
  isRtl: boolean;
  t: Messages;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  localePath: (subPath?: string) => string;
  formatDateTime: (iso: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() || `/${locale}`;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
      document.cookie = `dht_locale=${locale}; path=/; max-age=31536000`;
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('dht_hospital_locale', locale);
    }
  }, [locale]);

  function setLocale(next: Locale) {
    if (next === locale) return;
    if (typeof document !== 'undefined') {
      document.cookie = `dht_locale=${next}; path=/; max-age=31536000`;
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('dht_hospital_locale', next);
    }
    const stripped = pathname.replace(/^\/(en|ar)(?=\/|$)/, '');
    const search = typeof window !== 'undefined' ? window.location.search : '';
    router.push(`/${next}${stripped}${search}`);
  }

  function toggleLocale() {
    setLocale(locale === 'en' ? 'ar' : 'en');
  }

  function localePath(subPath = ''): string {
    if (!subPath || subPath === '/') return `/${locale}`;
    const normalized = subPath.startsWith('/') ? subPath : `/${subPath}`;
    return `/${locale}${normalized}`;
  }

  function formatDateTime(iso: string): string {
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  return (
    <I18nContext.Provider
      value={{
        locale,
        isRtl: locale === 'ar',
        t: MESSAGES[locale],
        setLocale,
        toggleLocale,
        localePath,
        formatDateTime,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'en',
      isRtl: false,
      t: MESSAGES.en,
      setLocale: () => {},
      toggleLocale: () => {},
      localePath: (p = '') => (p && p !== '/' ? `/en${p.startsWith('/') ? p : `/${p}`}` : '/en'),
      formatDateTime: (iso) => new Date(iso).toLocaleString(),
    };
  }
  return ctx;
}
