import { notFound } from 'next/navigation';
import { HospitalStoreProvider } from '@/context/HospitalStoreContext';
import { I18nProvider } from '@/i18n/I18nContext';
import type { Locale } from '@/i18n/messages';

export function generateStaticParams() {
  return [{ locale: 'en' }, { locale: 'ar' }];
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (locale !== 'en' && locale !== 'ar') {
    notFound();
  }
  const resolvedLocale: Locale = locale;

  return (
    <I18nProvider locale={resolvedLocale}>
      <HospitalStoreProvider>
        <div lang={resolvedLocale} dir={resolvedLocale === 'ar' ? 'rtl' : 'ltr'}>
          {children}
        </div>
      </HospitalStoreProvider>
    </I18nProvider>
  );
}
