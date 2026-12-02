'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  MessageSquare,
  Search,
  Send,
} from 'lucide-react';
import type { CareMessage, CareThreadSummary } from '@dht/types';
import { HospitalShell } from '@/components/HospitalShell';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName } from '@/i18n/clinicalText';
import { apiFetch } from '@/lib/apiClient';

function MessagesContent() {
  const { staffSession, token, signOut, refreshCareUnread } = useHospitalStore();
  const { locale, isRtl, t, formatDateTime } = useI18n();

  const [threads, setThreads] = useState<CareThreadSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CareMessage[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const selectedRef = useRef<string | null>(null);

  selectedRef.current = selectedId;

  const loadThreads = useCallback(async () => {
    if (!staffSession?.hospitalId || !token) return;
    try {
      const res = await apiFetch<{ threads: CareThreadSummary[] }>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/care-threads`,
        { token, onUnauthorized: signOut }
      );
      setThreads(res.threads ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.careChat.loadError);
    } finally {
      setLoadingThreads(false);
    }
  }, [staffSession?.hospitalId, token, signOut, t.careChat.loadError]);

  const loadMessages = useCallback(
    async (patientId: string) => {
      if (!staffSession?.hospitalId || !token) return;
      setLoadingMessages(true);
      try {
        const res = await apiFetch<{ messages: CareMessage[] }>(
          `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/care-messages`,
          { token, onUnauthorized: signOut }
        );
        if (selectedRef.current !== patientId) return;
        setMessages(res.messages ?? []);
        setError('');
        void refreshCareUnread();
      } catch (err) {
        setError(err instanceof Error ? err.message : t.careChat.loadError);
      } finally {
        if (selectedRef.current === patientId) setLoadingMessages(false);
      }
    },
    [staffSession?.hospitalId, token, signOut, refreshCareUnread, t.careChat.loadError]
  );

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    void loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  useEffect(() => {
    const id = window.setInterval(() => {
      void loadThreads();
      if (selectedRef.current) {
        void loadMessages(selectedRef.current);
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [loadThreads, loadMessages]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((thread) => {
      const name = localizePatientName(
        { name: thread.patientName, nameAr: thread.patientNameAr },
        locale
      ).toLowerCase();
      return name.includes(q) || thread.patientId.toLowerCase().includes(q);
    });
  }, [threads, search, locale]);

  const selectedThread = threads.find((thread) => thread.patientId === selectedId);

  async function sendMessage() {
    const content = draft.trim();
    if (!content || !selectedId || !staffSession?.hospitalId || !token || sending) return;

    setSending(true);
    setDraft('');
    const optimistic: CareMessage = {
      id: `local-${Date.now()}`,
      hospitalId: staffSession.hospitalId,
      patientId: selectedId,
      senderId: staffSession.id,
      senderRole: 'clinician',
      senderName: staffSession.name,
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const res = await apiFetch<{ message: CareMessage }>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(selectedId)}/care-messages`,
        {
          method: 'POST',
          token,
          onUnauthorized: signOut,
          body: JSON.stringify({ content }),
        }
      );
      setMessages((prev) =>
        prev.map((message) => (message.id === optimistic.id ? res.message : message))
      );
      void loadThreads();
    } catch (err) {
      setMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
      setDraft(content);
      setError(err instanceof Error ? err.message : t.careChat.sendError);
    } finally {
      setSending(false);
    }
  }

  return (
    <HospitalShell>
      <div className="space-y-5">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MessageSquare className="h-5 w-5 text-green-600" />
            {t.careChat.pageTitle}
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-500">{t.careChat.pageSubtitle}</p>
        </section>

        {error ? (
          <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.careChat.searchPlaceholder}
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            {loadingThreads ? (
              <div className="flex items-center gap-2 p-5 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.careChat.loadError}
              </div>
            ) : filteredThreads.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">{t.careChat.noThreads}</p>
            ) : (
              <ul className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
                {filteredThreads.map((thread) => {
                  const name = localizePatientName(
                    { name: thread.patientName, nameAr: thread.patientNameAr },
                    locale
                  );
                  const active = thread.patientId === selectedId;
                  return (
                    <li key={thread.patientId}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(thread.patientId)}
                        className={`w-full px-4 py-3 text-start transition ${
                          active ? 'bg-green-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-bold text-slate-900">{name}</p>
                          {thread.unreadCount > 0 ? (
                            <span className="rounded-full bg-green-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {thread.unreadCount}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {thread.lastMessage?.content || t.careChat.noMessages}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="flex min-h-[420px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {!selectedId ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-slate-500">
                {t.careChat.selectThread}
              </div>
            ) : (
              <>
                <div className="border-b border-slate-100 px-5 py-3">
                  <p className="text-sm font-bold text-slate-900">
                    {selectedThread
                      ? localizePatientName(
                          {
                            name: selectedThread.patientName,
                            nameAr: selectedThread.patientNameAr,
                          },
                          locale
                        )
                      : selectedId}
                  </p>
                  <p className="text-[11px] text-slate-500">{t.careChat.patientOffline}</p>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
                  {loadingMessages ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t.careChat.loadError}
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="text-center text-xs text-slate-500">{t.careChat.noMessages}</p>
                  ) : (
                    messages.map((message) => {
                      const fromClinician = message.senderRole === 'clinician';
                      return (
                        <div
                          key={message.id}
                          className={`flex ${fromClinician ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm ${
                              fromClinician
                                ? 'bg-green-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            <p
                              className={`mb-1 text-[10px] font-bold ${
                                fromClinician ? 'text-green-50/90' : 'text-slate-500'
                              }`}
                            >
                              {fromClinician ? t.careChat.you : message.senderName} ·{' '}
                              {formatDateTime(message.createdAt)}
                            </p>
                            <p className="whitespace-pre-wrap leading-relaxed">
                              {message.content}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div
                  className={`flex items-center gap-2 border-t border-slate-100 p-3 ${
                    isRtl ? 'flex-row-reverse' : ''
                  }`}
                >
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendMessage();
                      }
                    }}
                    placeholder={t.careChat.placeholder}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-green-400"
                  />
                  <button
                    type="button"
                    onClick={() => void sendMessage()}
                    disabled={sending || !draft.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {sending ? t.careChat.sending : t.careChat.send}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </HospitalShell>
  );
}

export default function MessagesPage() {
  return <MessagesContent />;
}
