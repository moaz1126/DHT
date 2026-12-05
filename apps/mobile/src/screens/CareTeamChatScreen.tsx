import { useEffect, useRef, useState } from '@lynx-js/react';
import type { NodesRef } from '@lynx-js/types';
import type { CareMessage, CareThreadSummary } from '@dht/types';
import { getCareMessagesApi, getCareThreadsApi, sendCareMessageApi } from '../services/apiClient.js';
import { strings, type Lang } from '../i18n/translations.js';

interface Props {
  lang: Lang;
  userId: string;
  onUnreadCleared?: () => void;
}

export function CareTeamChatScreen({ lang, userId, onUnreadCleared }: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  const [threads, setThreads] = useState<CareThreadSummary[]>([]);
  const [activeHospitalId, setActiveHospitalId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CareMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [inputResetKey, setInputResetKey] = useState(0);
  const activeRef = useRef<string | null>(null);
  const scrollRef = useRef<NodesRef | null>(null);
  const latestMessage = messages[messages.length - 1];
  activeRef.current = activeHospitalId;

  function scrollToLatest() {
    scrollRef.current?.invoke({
      method: 'scrollTo',
      params: { offset: 1_000_000, smooth: true },
      fail: ({ code }) =>
        lynx.reportError(`Care team chat auto-scroll failed (${code})`, { level: 'warning' }),
    }).exec();
  }

  useEffect(() => {
    scrollToLatest();
  }, [activeHospitalId, messages.length, latestMessage?.id, latestMessage?.content]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    void getCareThreadsApi(userId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error || t.careLoadError);
        return;
      }
      const list = res.data.threads ?? [];
      setThreads(list);
      setError('');
      if (list.length > 0 && !activeRef.current) {
        setActiveHospitalId(list[0].hospitalId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, t.careLoadError]);

  useEffect(() => {
    if (!userId || !activeHospitalId) return;
    let cancelled = false;

    const load = async () => {
      const res = await getCareMessagesApi(userId, activeHospitalId);
      if (cancelled || activeRef.current !== activeHospitalId) return;
      if (res.ok) {
        setMessages(res.data.messages ?? []);
        setError('');
        onUnreadCleared?.();
      } else {
        setError(res.error || t.careLoadError);
      }
      setLoading(false);
    };

    void load();
    const timer = setInterval(() => {
      void load();
    }, 6000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [userId, activeHospitalId, t.careLoadError]);

  async function send() {
    const content = draft.trim();
    if (!content || !activeHospitalId || !userId || sending) return;

    setSending(true);
    setError('');
    const optimistic: CareMessage = {
      id: `local-${Date.now()}`,
      hospitalId: activeHospitalId,
      patientId: userId,
      senderId: userId,
      senderRole: 'patient',
      senderName: t.careYou,
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    setInputResetKey((key) => key + 1);

    const res = await sendCareMessageApi(userId, activeHospitalId, content);
    setSending(false);
    if (!res.ok) {
      setMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
      setDraft(content);
      setError(res.error || t.careSendError);
      return;
    }
    setMessages((prev) =>
      prev.map((message) => (message.id === optimistic.id ? res.data.message : message))
    );
  }

  if (!userId) return null;

  if (loading && messages.length === 0) {
    return (
      <scroll-view className="dht-scroll" scroll-orientation="vertical">
        <view className="dht-scroll-inner">
          <view className="dht-card">
            <text className="dht-muted">⟳ {t.careTitle}</text>
          </view>
        </view>
      </scroll-view>
    );
  }

  if (threads.length === 0) {
    return (
      <scroll-view className="dht-scroll" scroll-orientation="vertical">
        <view className="dht-scroll-inner">
          <view className="dht-card-soft-green">
            <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              ✚ {t.careTitle}
            </text>
            <text className="dht-body" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.careNoThreads}
            </text>
          </view>
        </view>
      </scroll-view>
    );
  }

  const activeThread = threads.find((thread) => thread.hospitalId === activeHospitalId);
  const hospitalName = activeThread?.hospitalName || 'Care Team';

  return (
    <view
      style={{
        flex: '1 1 auto',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <scroll-view
        className="dht-scroll"
        scroll-orientation="vertical"
        style={{ width: '100%' }}
        ref={scrollRef}
        bindcontentsizechanged={scrollToLatest}
      >
        <view className="dht-scroll-inner">
          <view className="dht-card-soft-green">
            <text className="dht-card-title" style={{ color: '#15803D', textAlign: isRtl ? 'right' : 'left' }}>
              ✚ {t.careTitle}
            </text>
            {/* <text className="dht-body" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {hospitalName}
            </text> */}
            {threads.length > 1 ? (
              <view
                className="dht-grid"
                style={{
                  marginTop: '8px',
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '6px',
                }}
              >
                {threads.map((thread) => (
                  <view
                    key={thread.hospitalId}
                    className={
                      thread.hospitalId === activeHospitalId ? 'dht-chip-active' : 'dht-chip'
                    }
                    bindtap={() => setActiveHospitalId(thread.hospitalId)}
                  >
                    <text
                      className={
                        thread.hospitalId === activeHospitalId
                          ? 'dht-chip-text-active'
                          : 'dht-chip-text'
                      }
                    >
                      {thread.hospitalName}
                    </text>
                  </view>
                ))}
              </view>
            ) : null}
          </view>

          {error ? (
            <view className="dht-card-error">
              <text className="dht-body" style={{ color: '#B91C1C', fontWeight: '700' }}>
                ⚠ {error}
              </text>
            </view>
          ) : null}

          {messages.length === 0 ? (
            <view className="dht-card">
              <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.careEmptyThread}
              </text>
            </view>
          ) : (
            messages.map((message) => {
              const mine = message.senderRole === 'patient';
              return (
                <view
                  key={message.id}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: isRtl ? 'row-reverse' : 'row',
                    justifyContent: mine ? (isRtl ? 'flex-start' : 'flex-end') : isRtl ? 'flex-end' : 'flex-start',
                    marginBottom: '10px',
                  }}
                >
                  <view
                    className={mine ? 'dht-chat-bubble-user' : 'dht-chat-bubble-ai'}
                    style={{ width: '78%' }}
                  >
                    <text
                      className="dht-chat-meta"
                      style={{
                        color: mine ? '#15803D' : '#64748B',
                        textAlign: isRtl ? 'right' : 'left',
                        marginBottom: '3px',
                      }}
                    >
                      {mine ? t.careYou : t.careTeamLabel}
                    </text>
                    <text className="dht-body" style={{ color: '#0F172A', textAlign: isRtl ? 'right' : 'left' }}>
                      {message.content}
                    </text>
                  </view>
                </view>
              );
            })
          )}
        </view>
      </scroll-view>

      <view
        style={{
          backgroundColor: '#FFFFFF',
          borderTop: '1px solid #E6ECE8',
          padding: '10px 12px',
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: isRtl ? 'row-reverse' : 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <input
          key={inputResetKey}
          className="dht-input"
          style={{
            width: '72%',
            boxSizing: 'border-box',
            marginTop: '0px',
            marginBottom: '0px',
            textAlign: isRtl ? 'right' : 'left',
          }}
          default-value=""
          placeholder={t.carePlaceholder}
          bindinput={(e) => setDraft(e.detail.value)}
        />
        <view
          className="dht-btn-primary"
          style={{
            width: '25%',
            boxSizing: 'border-box',
            marginTop: '0px',
            padding: '11px 6px',
            opacity: draft.trim() && !sending ? 1 : 0.55,
          }}
          bindtap={() => void send()}
        >
          <text className="dht-btn-text">{sending ? '...' : t.careSend}</text>
        </view>
      </view>
    </view>
  );
}
