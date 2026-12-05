import { useEffect, useRef, useState } from '@lynx-js/react';
import type { NodesRef } from '@lynx-js/types';
import type { ChatMessage } from '@dht/types';
import { strings, type Lang } from '../i18n/translations.js';
import {
  copyTextToClipboard,
  openExternalUrl,
  type AttachmentImage,
} from '../services/attachmentBridge.js';

export interface PhoneUploadView {
  code: string;
  uploadUrl: string;
  status: 'pending' | 'ready' | 'expired' | 'consumed';
}

interface Props {
  lang: Lang;
  enabled: boolean;
  sending?: boolean;
  clearing?: boolean;
  errorMsg?: string;
  canRetry?: boolean;
  messages: ChatMessage[];
  attachment?: AttachmentImage | null;
  phoneUpload?: PhoneUploadView | null;
  phoneUploadBusy?: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onRetry?: () => Promise<void>;
  onClearChat?: () => Promise<void>;
  onConfirmLog: (messageId: string, logIndex: number) => Promise<string | null>;
  onAttachDevice: () => Promise<boolean>;
  onAttachDataUrl: (raw: string) => boolean;
  onStartPhoneUpload: () => Promise<void>;
  onCancelPhoneUpload: () => void;
  onClearAttachment: () => void;
}

export function CompanionChatScreen({
  lang,
  enabled,
  sending,
  clearing,
  errorMsg,
  canRetry,
  messages,
  attachment,
  phoneUpload,
  phoneUploadBusy,
  onSendMessage,
  onRetry,
  onClearChat,
  onConfirmLog,
  onAttachDevice,
  onAttachDataUrl,
  onStartPhoneUpload,
  onCancelPhoneUpload,
  onClearAttachment,
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';
  const [draft, setDraft] = useState('');
  const [inputResetKey, setInputResetKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [confirmBusy, setConfirmBusy] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState('');
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<NodesRef | null>(null);
  const latestMessage = messages[messages.length - 1];

  function scrollToLatest() {
    scrollRef.current?.invoke({
      method: 'scrollTo',
      params: { offset: 1_000_000, smooth: true },
      fail: ({ code }) =>
        lynx.reportError(`AI chat auto-scroll failed (${code})`, { level: 'warning' }),
    }).exec();
  }

  useEffect(() => {
    scrollToLatest();
  }, [messages.length, latestMessage?.id, latestMessage?.content, sending]);

  let latestAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      latestAssistantIndex = i;
      break;
    }
  }

  if (!enabled) {
    return (
      <scroll-view className="dht-scroll" scroll-orientation="vertical">
        <view className="dht-scroll-inner">
          <view className="dht-card">
            <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.aiChatTitle}
            </text>
            <text className="dht-body" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {t.aiChatDisabled}
            </text>
          </view>
        </view>
      </scroll-view>
    );
  }

  function submitDraft() {
    const clean = draft.trim();
    if (!clean || sending || clearing) return;
    setDraft('');
    setInputResetKey((k) => k + 1);
    void onSendMessage(clean);
  }

  async function handleAttachDevice() {
    if (attachBusy) return;
    setAttachError('');
    setAttachBusy(true);
    try {
      const attached = await onAttachDevice();
      if (attached) setSheetOpen(false);
    } catch (error) {
      setAttachError(
        error instanceof Error ? error.message : 'Unable to select or read the photo'
      );
    } finally {
      setAttachBusy(false);
    }
  }

  function handlePasteImage() {
    const ok = onAttachDataUrl(pasted);
    if (!ok) {
      setPasteError(t.attachPasteInvalid);
      return;
    }
    setPasteError('');
    setPasted('');
    setSheetOpen(false);
  }

  async function handleConfirm(messageId: string, logIndex: number) {
    const key = `${messageId}:${logIndex}`;
    if (confirmBusy) return;
    setConfirmBusy(key);
    setConfirmError('');
    const err = await onConfirmLog(messageId, logIndex);
    if (err) setConfirmError(err);
    setConfirmBusy('');
  }

  const canSend = Boolean(draft.trim()) && !sending && !clearing;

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
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'flex-start' }}
            >
              <view
                className="dht-flex-text-col"
                style={{
                  marginLeft: isRtl ? '8px' : '0px',
                  marginRight: isRtl ? '0px' : '8px',
                }}
              >
                <text
                  className="dht-card-title"
                  style={{ color: '#15803D', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ✦ {t.aiChatTitle}
                </text>
                <text className="dht-body" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.aiChatSubtitle}
                </text>
              </view>
              {messages.length > 1 && onClearChat ? (
                <view
                  className="dht-pill-compact"
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#BBF7D0',
                    opacity: sending || clearing ? 0.6 : 1,
                  }}
                  bindtap={() => {
                    if (!sending && !clearing) void onClearChat();
                  }}
                >
                  <text className="dht-pill-text-active">
                    {clearing ? t.clearingChatBtn : t.clearChatBtn}
                  </text>
                </view>
              ) : null}
            </view>
          </view>

          <view
            className="dht-grid"
            style={{
              justifyContent: isRtl ? 'flex-end' : 'flex-start',
              gap: '6px',
              marginBottom: '10px',
            }}
          >
            {t.quickPrompts.map((q) => (
              <view
                key={q}
                className="dht-chip"
                style={{ opacity: sending || clearing ? 0.65 : 1 }}
                bindtap={() => {
                  if (!sending && !clearing) void onSendMessage(q);
                }}
              >
                <text className="dht-chip-text">{q}</text>
              </view>
            ))}
          </view>

          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            const showSuggestions =
              idx === latestAssistantIndex &&
              !isUser &&
              Boolean(msg.suggestedActions && msg.suggestedActions.length > 0);
            return (
              <view
                key={msg.id}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: isRtl ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                  marginBottom: '12px',
                }}
              >
                <view
                  className={isUser ? 'dht-chat-avatar-user' : 'dht-chat-avatar-ai'}
                  style={{ flexShrink: 0 }}
                >
                  <text className="dht-chat-avatar-text">{isUser ? '🧑' : '✦'}</text>
                </view>
                <view
                  className={isUser ? 'dht-chat-bubble-user' : 'dht-chat-bubble-ai'}
                  style={{ marginLeft: isRtl ? '0px' : '8px', marginRight: isRtl ? '8px' : '0px' }}
                >
                  <view
                    className="dht-row"
                    style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '4px' }}
                  >
                    <text
                      className="dht-chat-meta"
                      style={{ color: isUser ? '#15803D' : '#64748B' }}
                    >
                      {isUser ? t.youLabel : t.twinLabel}
                    </text>
                    {!isUser && msg.liveAi !== undefined ? (
                      <text
                        className="dht-chat-badge"
                        style={{
                          color: msg.liveAi ? '#15803D' : '#64748B',
                          backgroundColor: msg.liveAi ? '#DCFCE7' : '#F1F5F9',
                        }}
                      >
                        {msg.liveAi ? `✦ ${t.liveAiBadge}` : t.offlineTwinBadge}
                      </text>
                    ) : null}
                  </view>

                  {msg.imagePreviewLabel ? (
                    <view className="dht-image-chip">
                      <text className="dht-image-chip-text">🖼 {msg.imagePreviewLabel}</text>
                    </view>
                  ) : null}

                  <text
                    className="dht-body"
                    style={{ textAlign: isRtl ? 'right' : 'left', color: '#0F172A' }}
                  >
                    {msg.content}
                  </text>

                  {msg.capturedNote?.savedToChart ? (
                    <view className="dht-note-badge">
                      <text className="dht-note-badge-text">✓ {t.chartSavedBadge}</text>
                    </view>
                  ) : null}

                  {msg.proposedLogs && msg.proposedLogs.length > 0 ? (
                    <view style={{ marginTop: '8px' }}>
                      {msg.proposedLogs.map((log, logIndex) => {
                        const key = `${msg.id}:${logIndex}`;
                        const busy = confirmBusy === key;
                        return (
                          <view key={key} className="dht-confirm-card">
                            <text
                              className="dht-confirm-title"
                              style={{ textAlign: isRtl ? 'right' : 'left' }}
                            >
                              {isRtl && log.summaryAr ? log.summaryAr : log.summary}
                            </text>
                            <view
                              className={log.confirmed ? 'dht-confirm-btn-done' : 'dht-confirm-btn'}
                              style={{ opacity: busy ? 0.6 : 1 }}
                              bindtap={() => {
                                if (!busy && !log.confirmed) {
                                  void handleConfirm(msg.id, logIndex);
                                }
                              }}
                            >
                              <text
                                className="dht-confirm-btn-text"
                                style={log.confirmed ? { color: '#15803D' } : undefined}
                              >
                                {log.confirmed
                                  ? `✓ ${t.confirmLogLogged}`
                                  : busy
                                    ? t.confirmLogBusy
                                    : t.confirmLogBtn}
                              </text>
                            </view>
                          </view>
                        );
                      })}
                    </view>
                  ) : null}

                  {showSuggestions ? (
                    <view
                      className="dht-grid"
                      style={{
                        marginTop: '10px',
                        justifyContent: isRtl ? 'flex-end' : 'flex-start',
                        gap: '6px',
                      }}
                    >
                      {msg.suggestedActions!.map((action, aIdx) => (
                        <view
                          key={`${msg.id}-act-${aIdx}`}
                          className="dht-chip"
                          style={{ opacity: sending || clearing ? 0.6 : 1 }}
                          bindtap={() => {
                            if (!sending && !clearing) void onSendMessage(action);
                          }}
                        >
                          <text className="dht-chip-text">{action}</text>
                        </view>
                      ))}
                    </view>
                  ) : null}
                </view>
              </view>
            );
          })}

          {sending ? (
            <view className="dht-card" style={{ marginLeft: '36px' }}>
              <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                ✦ {t.thinkingLabel}
              </text>
            </view>
          ) : null}

          {errorMsg || confirmError ? (
            <view className="dht-card-error">
              <view
                className="dht-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center' }}
              >
                <view
                  className="dht-flex-text-col"
                  style={{ marginLeft: isRtl ? '8px' : '0px', marginRight: isRtl ? '0px' : '8px' }}
                >
                  <text
                    className="dht-body"
                    style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                  >
                    ⚠ {errorMsg || confirmError || t.confirmLogError}
                  </text>
                </view>
                {canRetry && onRetry ? (
                  <view
                    className="dht-pill-compact"
                    style={{ backgroundColor: '#FFFFFF', borderColor: '#FCA5A5' }}
                    bindtap={() => {
                      if (!sending && !clearing) void onRetry();
                    }}
                  >
                    <text style={{ color: '#B91C1C', fontSize: '12px', fontWeight: '700' }}>
                      ↻ {t.retryBtn}
                    </text>
                  </view>
                ) : null}
              </view>
            </view>
          ) : null}
        </view>
      </scroll-view>

      {attachment ? (
        <view
          className="dht-image-chip-row"
          style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
        >
          <view className="dht-image-chip" style={{ marginBottom: '0px' }}>
            <text className="dht-image-chip-text">
              🖼 {t.attachImageReady} · {attachment.label}
            </text>
          </view>
          <view className="dht-pill-compact" bindtap={onClearAttachment}>
            <text className="dht-pill-text-active">{t.attachRemove}</text>
          </view>
        </view>
      ) : null}

      {sheetOpen ? (
        <view className="dht-attach-sheet">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '2px' }}
          >
            <text className="dht-card-title" style={{ fontSize: '14px', marginBottom: '0px' }}>
              {t.attachSheetTitle}
            </text>
            <view className="dht-pill-compact" bindtap={() => setSheetOpen(false)}>
              <text className="dht-pill-text-active">{t.attachClose}</text>
            </view>
          </view>
          <text className="dht-muted" style={{ marginBottom: '10px', marginTop: '10px', }}>
            {t.attachSheetHint}
          </text>

          <view
            className="dht-attach-option"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            bindtap={() => void handleAttachDevice()}
          >
            <text className="dht-attach-option-icon">📷</text>
            <view className="dht-flex-text-col" style={{ marginLeft: '8px', marginRight: '8px' }}>
              <text className="dht-attach-option-title">{t.attachFromDevice}</text>
              <text className="dht-attach-option-sub">{t.attachFromDeviceHint}</text>
            </view>
          </view>
          {attachError ? (
            <text
              className="dht-body"
              style={{ color: '#B91C1C', marginTop: '8px', textAlign: isRtl ? 'right' : 'left' }}
            >
              {attachError}
            </text>
          ) : null}

          {/* <view
            className="dht-attach-option"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            bindtap={() => {
              if (!phoneUpload) void onStartPhoneUpload();
            }}
          >
            <text className="dht-attach-option-icon">📱</text>
            <view className="dht-flex-text-col" style={{ marginLeft: '8px', marginRight: '8px' }}>
              <text className="dht-attach-option-title">
                {phoneUpload ? t.phoneUploadTitle : t.attachFromPhone}
              </text>
              <text className="dht-attach-option-sub">
                {phoneUpload
                  ? phoneUpload.status === 'ready'
                    ? t.phoneUploadReady
                    : phoneUpload.status === 'expired' || phoneUpload.status === 'consumed'
                      ? t.phoneUploadExpired
                      : t.phoneUploadWaiting
                  : t.attachFromPhoneHint}
              </text>
            </view>
          </view> */}

          {/* {phoneUpload ? (
            <view className="dht-phone-upload-card">
              <text className="dht-muted">{t.phoneUploadCodeLabel}</text>
              <text className="dht-phone-code">{phoneUpload.code}</text>
              <view
                className="dht-grid"
                style={{ justifyContent: isRtl ? 'flex-end' : 'flex-start', gap: '6px' }}
              >
                <view
                  className="dht-chip"
                  bindtap={() => {
                    openExternalUrl(phoneUpload.uploadUrl);
                  }}
                >
                  <text className="dht-chip-text">{t.phoneUploadOpen}</text>
                </view>
                <view
                  className="dht-chip"
                  bindtap={() => {
                    const ok = copyTextToClipboard(phoneUpload.code);
                    if (ok) setCopied(true);
                  }}
                >
                  <text className="dht-chip-text">
                    {copied ? `✓ ${t.phoneUploadCopied}` : phoneUpload.code}
                  </text>
                </view>
                <view className="dht-chip" bindtap={onCancelPhoneUpload}>
                  <text className="dht-chip-text">{t.phoneUploadCancel}</text>
                </view>
              </view>
            </view>
          ) : null} */}

          {/* <view style={{ marginTop: '8px' }}>
            <text className="dht-muted">{t.attachPasteLabel}</text>
            <input
              className="dht-input"
              placeholder={t.attachPastePlaceholder}
              bindinput={(e) => {
                setPasted(e.detail.value);
                setPasteError('');
              }}
            />
            <view
              className="dht-btn-outline"
              style={{ marginTop: '6px' }}
              bindtap={handlePasteImage}
            >
              <text className="dht-btn-outline-text">{t.attachPasteAdd}</text>
            </view>
            {pasteError ? (
              <text className="dht-body" style={{ color: '#B91C1C', marginTop: '4px' }}>
                {pasteError}
              </text>
            ) : null}
          </view> */}
        </view>
      ) : null}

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
        <view
          className="dht-attach-btn"
          style={{ opacity: attachBusy ? 0.6 : 1 }}
          bindtap={() => setSheetOpen((open) => !open)}
        >
          <text className="dht-attach-btn-text">📎</text>
        </view>
        <input
          key={inputResetKey}
          className="dht-input"
          style={{
            width: '63%',
            boxSizing: 'border-box',
            marginTop: '0px',
            marginBottom: '0px',
            textAlign: isRtl ? 'right' : 'left',
          }}
          default-value=""
          placeholder={t.chatPlaceholder}
          bindinput={(e) => setDraft(e.detail.value)}
        />
        <view
          className="dht-btn-primary"
          style={{
            width: '24%',
            boxSizing: 'border-box',
            marginTop: '0px',
            padding: '11px 6px',
            opacity: canSend ? 1 : 0.55,
          }}
          bindtap={submitDraft}
        >
          <text className="dht-btn-text">{sending || clearing ? '...' : t.sendBtn}</text>
        </view>
      </view>
    </view>
  );
}
