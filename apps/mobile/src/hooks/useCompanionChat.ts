import { useCallback, useEffect, useRef, useState } from '@lynx-js/react';
import type { ChatMessage } from '@dht/types';
import {
  clearAiChatHistoryApi,
  confirmAiProposedLogApi,
  consumePhotoUploadTicketApi,
  createPhotoUploadTicketApi,
  getPhotoUploadTicketApi,
  sendAiChatApi,
} from '../services/apiClient.js';
import {
  type AttachmentImage,
  pickImageFromDevice,
  parseDataUrlImage,
} from '../services/attachmentBridge.js';
import { readChatCache, writeChatCache } from '../services/chatCache.js';
import type { Lang } from '../i18n/translations.js';

export interface PhoneUploadState {
  code: string;
  uploadUrl: string;
  ticket: string;
  status: 'pending' | 'ready' | 'expired' | 'consumed';
  expiresAt: string;
}

interface UseCompanionChatOptions {
  userId: string;
  lang: Lang;
  enabled: boolean;
  onTelemetryChanged?: () => void;
}

export function useCompanionChat({
  userId,
  lang,
  enabled,
  onTelemetryChanged,
}: UseCompanionChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedMessage, setFailedMessage] = useState('');
  const [attachment, setAttachment] = useState<AttachmentImage | null>(null);
  const [phoneUpload, setPhoneUpload] = useState<PhoneUploadState | null>(null);
  const [phoneUploadBusy, setPhoneUploadBusy] = useState(false);

  const activeUserIdRef = useRef(userId);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    activeUserIdRef.current = userId;
    setMessages(readChatCache(userId));
    setSending(false);
    setClearing(false);
    setErrorMsg('');
    setFailedMessage('');
    setAttachment(null);
    setPhoneUpload(null);
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, [userId]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const persist = useCallback(
    (next: ChatMessage[]) => {
      setMessages(next);
      if (activeUserIdRef.current) {
        writeChatCache(activeUserIdRef.current, next);
      }
    },
    []
  );

  const hydrateMessages = useCallback((next: ChatMessage[]) => {
    setMessages(next);
    if (activeUserIdRef.current) {
      writeChatCache(activeUserIdRef.current, next);
    }
  }, []);

  const handleSend = useCallback(
    async (text: string) => {
      const clean = text.trim();
      const currentUserId = activeUserIdRef.current;
      if (!clean || !enabled || !currentUserId || sending || clearing) return;

      const image = attachment;
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: clean,
        ...(image ? { imagePreviewLabel: image.label } : {}),
        createdAt: new Date().toISOString(),
      };
      const baseMessages = messages;
      const history = baseMessages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setErrorMsg('');
      setFailedMessage('');
      setSending(true);
      setMessages([...baseMessages, userMsg]);

      const res = await sendAiChatApi(currentUserId, {
        message: clean,
        history,
        locale: lang,
        ...(image ? { imageBase64: image.base64, imageMimeType: image.mimeType } : {}),
      });

      if (activeUserIdRef.current !== currentUserId) return;
      setSending(false);

      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setFailedMessage(clean);
        setErrorMsg(res.error);
        return;
      }

      const replyMsg: ChatMessage = {
        id: res.data.id || `a-${Date.now()}`,
        role: 'assistant',
        content: res.data.content || res.data.reply,
        liveAi: res.data.liveAi,
        ...(res.data.suggestedActions?.length
          ? { suggestedActions: res.data.suggestedActions }
          : {}),
        ...(res.data.capturedNote ? { capturedNote: res.data.capturedNote } : {}),
        ...(res.data.proposedLogs?.length ? { proposedLogs: res.data.proposedLogs } : {}),
        createdAt: res.data.createdAt || new Date().toISOString(),
      };

      setAttachment(null);
      setMessages((prev) => {
        const next = [...prev, replyMsg];
        writeChatCache(currentUserId, next);
        return next;
      });
    },
    [attachment, clearing, enabled, lang, messages, sending]
  );

  const handleRetry = useCallback(async () => {
    if (!failedMessage || sending || clearing) return;
    await handleSend(failedMessage);
  }, [clearing, failedMessage, handleSend, sending]);

  const handleClear = useCallback(async () => {
    const currentUserId = activeUserIdRef.current;
    if (!currentUserId || sending || clearing) return;
    setClearing(true);
    setErrorMsg('');
    const res = await clearAiChatHistoryApi(currentUserId);
    if (activeUserIdRef.current !== currentUserId) return;
    setClearing(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setFailedMessage('');
    persist([]);
  }, [clearing, persist, sending]);

  const confirmLog = useCallback(
    async (messageId: string, logIndex: number): Promise<string | null> => {
      const currentUserId = activeUserIdRef.current;
      if (!currentUserId) return 'Not signed in';
      const res = await confirmAiProposedLogApi(currentUserId, messageId, logIndex);
      if (activeUserIdRef.current !== currentUserId) return null;

      if (!res.ok) {
        // Idempotent UX: treat an already-confirmed 409 as success.
        const alreadyConfirmed =
          res.status === 409 && /already/i.test(res.error || '');
        if (!alreadyConfirmed) return res.error;
      }

      setMessages((prev) => {
        const next = prev.map((message) =>
          message.id === messageId && message.proposedLogs
            ? {
                ...message,
                proposedLogs: message.proposedLogs.map((log, index) =>
                  index === logIndex
                    ? { ...log, confirmed: true, confirmedAt: new Date().toISOString() }
                    : log
                ),
              }
            : message
        );
        writeChatCache(currentUserId, next);
        return next;
      });

      onTelemetryChanged?.();
      return null;
    },
    [onTelemetryChanged]
  );

  const attachFromDevice = useCallback(async () => {
    const picked = await pickImageFromDevice();
    if (picked) setAttachment(picked);
    return Boolean(picked);
  }, []);

  const attachFromDataUrl = useCallback((raw: string) => {
    const parsed = parseDataUrlImage(raw);
    if (parsed) {
      setAttachment(parsed);
      return true;
    }
    return false;
  }, []);

  const stopPhoneUpload = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPhoneUpload(null);
    setPhoneUploadBusy(false);
  }, []);

  const startPhoneUpload = useCallback(async () => {
    const currentUserId = activeUserIdRef.current;
    if (!currentUserId || phoneUploadBusy) return;

    setPhoneUploadBusy(true);
    setErrorMsg('');
    const res = await createPhotoUploadTicketApi(currentUserId);
    if (activeUserIdRef.current !== currentUserId) return;

    if (!res.ok) {
      setPhoneUploadBusy(false);
      setErrorMsg(res.error);
      return;
    }

    const ticket = res.data;
    setPhoneUpload({
      code: ticket.code,
      uploadUrl: ticket.uploadUrl,
      ticket: ticket.ticket,
      status: 'pending',
      expiresAt: ticket.expiresAt,
    });
    setPhoneUploadBusy(false);

    if (pollTimerRef.current !== null) clearInterval(pollTimerRef.current);
    pollTimerRef.current = setInterval(async () => {
      if (activeUserIdRef.current !== currentUserId) return;
      const status = await getPhotoUploadTicketApi(currentUserId, ticket.ticket);
      if (activeUserIdRef.current !== currentUserId) return;
      if (!status.ok) return;

      setPhoneUpload((prev) =>
        prev ? { ...prev, status: status.data.status } : prev
      );

      if (status.data.status === 'ready') {
        if (pollTimerRef.current !== null) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        const consumed = await consumePhotoUploadTicketApi(currentUserId, ticket.ticket);
        if (activeUserIdRef.current !== currentUserId) return;
        if (consumed.ok) {
          setAttachment({
            base64: consumed.data.imageBase64,
            mimeType: consumed.data.imageMimeType,
            label: consumed.data.imagePreviewLabel || 'image',
          });
          setPhoneUploadBusy(false);
          setPhoneUpload(null);
        } else {
          setErrorMsg(consumed.error);
          setPhoneUploadBusy(false);
        }
      } else if (status.data.status === 'expired' || status.data.status === 'consumed') {
        if (pollTimerRef.current !== null) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setPhoneUploadBusy(false);
      }
    }, 2500);
  }, [phoneUploadBusy]);

  return {
    messages,
    sending,
    clearing,
    errorMsg,
    failedMessage,
    attachment,
    phoneUpload,
    phoneUploadBusy,
    handleSend,
    handleRetry,
    handleClear,
    hydrateMessages,
    confirmLog,
    attachFromDevice,
    attachFromDataUrl,
    clearAttachment: () => setAttachment(null),
    startPhoneUpload,
    stopPhoneUpload,
  };
}
