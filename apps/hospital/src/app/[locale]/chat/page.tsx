'use client';

import { Bot } from 'lucide-react';
import { HospitalAiChatPanel } from '@/components/HospitalAiChatPanel';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';

export default function HospitalAiChatPage() {
  const { patients, alerts } = useHospitalStore();
  const { t } = useI18n();

  const highRiskCount = patients.filter((p) => p.currentRiskScore >= 0.6).length;
  const activeAlertsCount = alerts.filter((a) => !a.acknowledgedAt).length;
  const ramadanCount = patients.filter((p) => p.ramadanMode).length;

  return (
    <HospitalShell>
      <div className="space-y-5">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Bot className="h-5 w-5 text-green-600" />
                {t.aiChat.pageTitle}
              </h1>
              <p className="mt-1 text-xs text-slate-500">{t.aiChat.pageSubtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                <p className="text-[10px] font-medium text-slate-500">
                  {t.aiChat.cohortCountLabel}
                </p>
                <p className="text-base font-bold tabular-nums text-slate-900">
                  {patients.length}
                </p>
              </div>
              <div className="rounded-2xl border border-red-100 bg-red-50/70 px-3.5 py-2">
                <p className="text-[10px] font-medium text-red-700">
                  {t.aiChat.highRiskCountLabel}
                </p>
                <p className="text-base font-bold tabular-nums text-red-700">
                  {highRiskCount}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-100 bg-amber-50/70 px-3.5 py-2">
                <p className="text-[10px] font-medium text-amber-800">
                  {t.aiChat.activeAlertsCountLabel}
                </p>
                <p className="text-base font-bold tabular-nums text-amber-800">
                  {activeAlertsCount}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2">
                <p className="text-[10px] font-medium text-emerald-800">
                  {t.aiChat.ramadanCountLabel}
                </p>
                <p className="text-base font-bold tabular-nums text-emerald-800">
                  {ramadanCount}
                </p>
              </div>
            </div>
          </div>
        </section>

        <HospitalAiChatPanel mode="global" />
      </div>
    </HospitalShell>
  );
}
