'use client';

import { Languages } from 'lucide-react';
import { useI18n } from '@/i18n/I18nContext';

export function LanguageToggle({ variant = 'light' }: { variant?: 'light' | 'subtle' }) {
  const { t, toggleLocale } = useI18n();

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title={t.common.switchLanguageTooltip}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
        variant === 'light'
          ? 'border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-green-300 hover:bg-green-50 hover:text-green-800'
          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
      }`}
    >
      <Languages className="h-3.5 w-3.5 text-green-600" />
      <span>{t.common.languageLabel}</span>
    </button>
  );
}
