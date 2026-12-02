'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type {
  HospitalAiChatMessageInput,
  HospitalAiChatResponse,
  HospitalAiCommandProposal,
} from '@dht/types';
import { useHospitalStore } from '@/context/HospitalStoreContext';
import { useI18n } from '@/i18n/I18nContext';
import { localizePatientName } from '@/i18n/clinicalText';

interface Props {
  mode: 'global' | 'patient';
  patientId?: string;
  patientName?: string;
  patientNameAr?: string;
}

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  liveAi?: boolean;
  modelUsed?: string;
  referencedPatients?: HospitalAiChatResponse['referencedPatients'];
  suggestedFollowUps?: string[];
  proposedCommands?: HospitalAiCommandProposal[];
}

interface FailedRetryPayload {
  message: string;
  history: HospitalAiChatMessageInput[];
}

function isSafeLinkTarget(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/(en|ar)(\/[^\s]*)?$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

const INLINE_LINK_PATTERN =
  /\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'`]+)|(\/(?:en|ar)(?:\/[A-Za-z0-9._~:/?#[\]@!$&'*+,;=%-]*)?)/g;

function renderAiReplyWithNewTabLinks(content: string, newTabTitle: string): ReactNode {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let keyCounter = 0;

  INLINE_LINK_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_LINK_PATTERN.exec(content)) !== null) {
    const matchIndex = match.index;
    const rawMatch = match[0];

    if (matchIndex > cursor) {
      nodes.push(content.slice(cursor, matchIndex));
    }

    const mdLabel = match[1];
    const mdTarget = match[2];
    const rawHttpUrl = match[3];
    const rawInternalRoute = match[4];

    if (mdLabel && mdTarget) {
      const safeHref = isSafeLinkTarget(mdTarget);
      if (safeHref) {
        nodes.push(
          <a
            key={`ai-link-${keyCounter++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            title={newTabTitle}
            className="inline-flex items-center gap-1 font-semibold text-green-700 underline decoration-green-400 underline-offset-2 hover:text-green-900"
          >
            <span>{mdLabel}</span>
            <ExternalLink className="inline h-3 w-3 shrink-0" />
          </a>
        );
      } else {
        nodes.push(rawMatch);
      }
      cursor = matchIndex + rawMatch.length;
      continue;
    }

    const bareCandidate = rawHttpUrl || rawInternalRoute || '';
    const isRouteBoundaryValid =
      Boolean(rawHttpUrl) ||
      matchIndex === 0 ||
      /[\s(\[{:"'،؛]/.test(content[matchIndex - 1]);

    if (!bareCandidate || !isRouteBoundaryValid) {
      nodes.push(rawMatch);
      cursor = matchIndex + rawMatch.length;
      continue;
    }

    const strippedMatch = /^(.*?)([.,;:!?)\]\}،؛؟]*)$/.exec(bareCandidate);
    const coreUrl = strippedMatch ? strippedMatch[1] : bareCandidate;
    const trailingPunct = strippedMatch ? strippedMatch[2] : '';
    const safeHref = isSafeLinkTarget(coreUrl);

    if (safeHref) {
      nodes.push(
        <a
          key={`ai-link-${keyCounter++}`}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          title={newTabTitle}
          dir="ltr"
          className="inline-flex items-center gap-1 font-semibold text-green-700 underline decoration-green-400 underline-offset-2 hover:text-green-900"
        >
          <span className="break-all">{coreUrl}</span>
          <ExternalLink className="inline h-3 w-3 shrink-0" />
        </a>
      );
      if (trailingPunct) {
        nodes.push(trailingPunct);
      }
    } else {
      nodes.push(rawMatch);
    }

    cursor = matchIndex + rawMatch.length;
  }

  if (cursor < content.length) {
    nodes.push(content.slice(cursor));
  }

  return nodes.length > 0 ? nodes : content;
}

export function HospitalAiChatPanel({
  mode,
  patientId,
  patientName,
  patientNameAr,
}: Props) {
  const { locale, isRtl, t, localePath, formatDateTime } = useI18n();
  const {
    staffSession,
    token,
    loadGlobalHospitalAiHistory,
    clearGlobalHospitalAiHistory,
    loadPatientHospitalAiHistory,
    clearPatientHospitalAiHistory,
    askGlobalHospitalAi,
    askPatientHospitalAi,
    executeHospitalAiCommand,
  } = useHospitalStore();

  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(
    () => mode === 'global' || Boolean(patientId)
  );
  const [clearing, setClearing] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedRetry, setFailedRetry] = useState<FailedRetryPayload | null>(null);
  const [lastMeta, setLastMeta] = useState<{ liveAi: boolean; modelUsed?: string } | null>(null);
  const [executingCommandId, setExecutingCommandId] = useState<string | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const activeSessionKeyRef = useRef(`${mode}:${patientId ?? ''}`);
  activeSessionKeyRef.current = `${mode}:${patientId ?? ''}`;

  useEffect(() => {
    const sessionTag = `${mode}:${patientId ?? ''}`;
    let cancelled = false;

    setMessages([]);
    setInput('');
    setErrorMsg(null);
    setFailedRetry(null);
    setLastMeta(null);

    if (!staffSession?.hospitalId || !token) {
      setLoadingHistory(false);
      return;
    }

    if (mode === 'patient' && !patientId) {
      setLoadingHistory(false);
      return;
    }

    setLoadingHistory(true);
    const loadPromise =
      mode === 'global'
        ? loadGlobalHospitalAiHistory()
        : loadPatientHospitalAiHistory(patientId!);

    void loadPromise
      .then((res) => {
        if (cancelled || activeSessionKeyRef.current !== sessionTag) return;
        const hydrated: ChatBubble[] = (res.messages ?? []).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          liveAi: m.liveAi,
          modelUsed: m.modelUsed,
          referencedPatients: m.referencedPatients,
          suggestedFollowUps: m.suggestedFollowUps,
          proposedCommands: m.proposedCommands,
        }));
        setMessages(hydrated);
        const lastAssistant = [...hydrated].reverse().find((m) => m.role === 'assistant');
        setLastMeta(
          lastAssistant && (lastAssistant.liveAi !== undefined || lastAssistant.modelUsed)
            ? { liveAi: Boolean(lastAssistant.liveAi), modelUsed: lastAssistant.modelUsed }
            : null
        );
      })
      .catch((err: unknown) => {
        if (cancelled || activeSessionKeyRef.current !== sessionTag) return;
        setErrorMsg(
          err instanceof Error && err.message ? err.message : t.aiChat.historyLoadError
        );
      })
      .finally(() => {
        if (!cancelled && activeSessionKeyRef.current === sessionTag) {
          setLoadingHistory(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    mode,
    patientId,
    staffSession?.hospitalId,
    token,
    loadGlobalHospitalAiHistory,
    loadPatientHospitalAiHistory,
    t.aiChat.historyLoadError,
  ]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, sending, errorMsg]);

  const patientDisplay =
    patientName !== undefined
      ? localizePatientName({ name: patientName, nameAr: patientNameAr }, locale)
      : '';

  const headerTitle =
    mode === 'global'
      ? t.aiChat.globalTitle
      : patientDisplay
      ? `${t.aiChat.patientTitle} — ${patientDisplay}`
      : t.aiChat.patientTitle;

  const headerSubtitle =
    mode === 'global' ? t.aiChat.globalSubtitle : t.aiChat.patientSubtitle;

  const initialPrompts =
    mode === 'global' ? t.aiChat.globalPrompts : t.aiChat.patientPrompts;

  async function dispatchMessage(
    text: string,
    priorHistory: HospitalAiChatMessageInput[],
    appendUserBubble: boolean
  ) {
    const cleanText = text.trim();
    if (!cleanText || sending || clearing || loadingHistory) return;
    if (mode === 'patient' && !patientId) {
      setErrorMsg(t.aiChat.errorDefault);
      return;
    }

    const requestSessionTag = `${mode}:${patientId ?? ''}`;
    setErrorMsg(null);
    setFailedRetry(null);

    if (appendUserBubble) {
      const userBubble: ChatBubble = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'user',
        content: cleanText,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userBubble]);
      setInput('');
    }

    setSending(true);
    try {
      const res =
        mode === 'global'
          ? await askGlobalHospitalAi(cleanText, priorHistory, locale)
          : await askPatientHospitalAi(patientId!, cleanText, priorHistory, locale);

      if (activeSessionKeyRef.current !== requestSessionTag) return;

      const replyText = res.reply || res.content;
      const assistantBubble: ChatBubble = {
        id: res.id || `assistant-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        createdAt: res.createdAt || new Date().toISOString(),
        liveAi: res.liveAi,
        modelUsed: res.modelUsed,
        referencedPatients: res.referencedPatients,
        suggestedFollowUps: res.suggestedFollowUps,
        proposedCommands: res.proposedCommands,
      };

      setLastMeta({ liveAi: res.liveAi, modelUsed: res.modelUsed });
      setMessages((prev) => [...prev, assistantBubble]);
    } catch (err) {
      if (activeSessionKeyRef.current !== requestSessionTag) return;
      const message =
        err instanceof Error && err.message ? err.message : t.aiChat.errorDefault;
      setErrorMsg(message);
      setFailedRetry({ message: cleanText, history: priorHistory });
    } finally {
      if (activeSessionKeyRef.current === requestSessionTag) {
        setSending(false);
      }
    }
  }

  function handleSend(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || sending || clearing || loadingHistory) return;
    const priorHistory: HospitalAiChatMessageInput[] = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    void dispatchMessage(text, priorHistory, true);
  }

  function handleRetry() {
    if (!failedRetry || sending || clearing || loadingHistory) return;
    void dispatchMessage(failedRetry.message, failedRetry.history, false);
  }

  async function handleClear() {
    if (sending || clearing || loadingHistory) return;
    if (mode === 'patient' && !patientId) return;

    const requestSessionTag = `${mode}:${patientId ?? ''}`;
    setClearing(true);
    setErrorMsg(null);
    try {
      if (mode === 'global') {
        await clearGlobalHospitalAiHistory();
      } else {
        await clearPatientHospitalAiHistory(patientId!);
      }
      if (activeSessionKeyRef.current !== requestSessionTag) return;
      setMessages([]);
      setFailedRetry(null);
      setLastMeta(null);
    } catch (err) {
      if (activeSessionKeyRef.current !== requestSessionTag) return;
      setErrorMsg(
        err instanceof Error && err.message ? err.message : t.aiChat.clearErrorDefault
      );
    } finally {
      if (activeSessionKeyRef.current === requestSessionTag) {
        setClearing(false);
      }
    }
  }

  function commandNavigationHref(command: HospitalAiCommandProposal): string | null {
    const pid =
      typeof command.params.patientId === 'string' ? command.params.patientId : patientId;
    switch (command.type) {
      case 'open_alerts_view':
        return localePath('/alerts');
      case 'open_report_tab':
        return pid ? localePath(`/reports/${pid}`) : localePath('/reports');
      case 'open_patient_tab':
      case 'select_patient_spotlight':
      case 'set_chart_mode':
        return pid ? localePath(`/patients/${pid}`) : localePath('/patients');
      default:
        return null;
    }
  }

  async function handleRunCommand(messageId: string, command: HospitalAiCommandProposal) {
    if (!command.allowedForCurrentUser) return;

    if (command.kind === 'navigation') {
      const href = commandNavigationHref(command);
      if (href) {
        window.open(href, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    setExecutingCommandId(command.id);
    setCommandFeedback((prev) => {
      const next = { ...prev };
      delete next[command.id];
      return next;
    });

    try {
      const result = await executeHospitalAiCommand({
        command,
        mode,
        patientId:
          patientId ??
          (typeof command.params.patientId === 'string' ? command.params.patientId : undefined),
        messageId,
      });

      const tempPassword =
        typeof result.temporaryPassword === 'string' ? result.temporaryPassword : '';
      const text = tempPassword
        ? `${t.aiCommands.done} — ${t.aiCommands.temporaryPassword}: ${tempPassword}`
        : t.aiCommands.done;

      setCommandFeedback((prev) => ({ ...prev, [command.id]: { ok: true, text } }));
      setMessages((prev) =>
        prev.map((message) =>
          message.id === messageId && message.proposedCommands
            ? {
                ...message,
                proposedCommands: message.proposedCommands.map((entry) =>
                  entry.id === command.id ? { ...entry, executed: true } : entry
                ),
              }
            : message
        )
      );

      if (typeof result.openPath === 'string' && result.openPath.startsWith('/')) {
        window.open(`/${locale}${result.openPath}`, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCommandFeedback((prev) => ({
        ...prev,
        [command.id]: {
          ok: false,
          text: err instanceof Error && err.message ? err.message : t.aiCommands.failed,
        },
      }));
    } finally {
      setExecutingCommandId(null);
    }
  }

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50/80 via-white to-slate-50 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-green-600 text-white shadow-sm">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">{headerTitle}</h3>
            <p className="text-xs text-slate-500">{headerSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastMeta && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
                lastMeta.liveAi
                  ? 'bg-green-100 text-green-800 ring-1 ring-green-200'
                  : 'bg-amber-100 text-amber-800 ring-1 ring-amber-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {lastMeta.liveAi ? t.aiChat.liveAiBadge : t.aiChat.offlineEngineBadge}
              {/* {lastMeta.modelUsed ? ` • ${lastMeta.modelUsed}` : ''} */}
            </span>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={sending || clearing || loadingHistory}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {clearing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              {t.aiChat.clearChatBtn}
            </button>
          )}
        </div>
      </div>

      {/* Messages Viewport */}
      <div className="flex max-h-[520px] min-h-[340px] flex-1 flex-col gap-4 overflow-y-auto bg-slate-50/50 p-5">
        {loadingHistory && messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-green-600" />
            <p className="mt-3 text-xs font-medium text-slate-500">{t.aiChat.loadingHistory}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-100 text-green-700">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="mt-3 max-w-xl text-xs leading-relaxed text-slate-600">
              {mode === 'global' ? t.aiChat.emptyGlobalHint : t.aiChat.emptyPatientHint}
            </p>
            <p className="mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              {t.aiChat.suggestedPromptsLabel}
            </p>
            <div className="mt-2.5 flex max-w-2xl flex-wrap justify-center gap-2">
              {initialPrompts.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  disabled={sending || clearing || loadingHistory}
                  onClick={() => handleSend(promptText)}
                  className="rounded-full border border-green-200 bg-white px-3.5 py-1.5 text-xs font-medium text-green-800 shadow-sm transition hover:border-green-400 hover:bg-green-50 disabled:opacity-50"
                >
                  {promptText}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            const isLatestAssistant = !isUser && idx === messages.length - 1;
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`flex max-w-[88%] items-start gap-2.5 sm:max-w-[80%] ${
                    isUser ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                      isUser
                        ? 'bg-green-600 text-white'
                        : 'border border-green-200 bg-green-50 text-green-700'
                    }`}
                  >
                    {isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                  </div>

                  <div
                    className={`rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-sm ${
                      isUser
                        ? 'bg-green-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] opacity-75">
                      <span className="font-bold">
                        {isUser ? t.aiChat.youLabel : t.aiChat.assistantLabel}
                      </span>
                      <span>• {formatDateTime(msg.createdAt)}</span>
                      {!isUser && msg.modelUsed && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-semibold ${
                            msg.liveAi
                              ? 'bg-green-100 text-green-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {msg.liveAi ? t.aiChat.liveAiBadge : t.aiChat.offlineEngineBadge}
                        </span>
                      )}
                    </div>

                    <div className="whitespace-pre-wrap">
                      {isUser
                        ? msg.content
                        : renderAiReplyWithNewTabLinks(msg.content, t.aiChat.opensInNewTab)}
                    </div>

                    {!isUser && msg.proposedCommands && msg.proposedCommands.length > 0 ? (
                      <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          {t.aiChat.proposedActionsLabel}
                        </p>
                        {msg.proposedCommands.map((command) => {
                          const feedback = commandFeedback[command.id];
                          const running = executingCommandId === command.id;
                          const disabled =
                            !command.allowedForCurrentUser ||
                            Boolean(command.executed) ||
                            running;

                          return (
                            <div
                              key={command.id}
                              className={`rounded-xl border p-2.5 ${
                                command.allowedForCurrentUser
                                  ? 'border-slate-200 bg-white'
                                  : 'border-slate-200 bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-slate-900">
                                    {locale === 'ar' && command.titleAr
                                      ? command.titleAr
                                      : command.title}
                                  </p>
                                  <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                                    {locale === 'ar' && command.descriptionAr
                                      ? command.descriptionAr
                                      : command.description}
                                  </p>
                                  {!command.allowedForCurrentUser ? (
                                    <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                                      <ShieldAlert className="h-3 w-3 shrink-0" />
                                      {t.aiCommands.blocked}
                                      {command.requiredPermission
                                        ? ` · ${t.aiCommands.requires}: ${
                                            t.permissionLabels[command.requiredPermission]
                                          }`
                                        : ''}
                                    </p>
                                  ) : null}
                                  {feedback ? (
                                    <p
                                      className={`mt-1 text-[10px] font-semibold ${
                                        feedback.ok ? 'text-green-700' : 'text-red-600'
                                      }`}
                                    >
                                      {feedback.text}
                                    </p>
                                  ) : null}
                                </div>

                                <button
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => void handleRunCommand(msg.id, command)}
                                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition disabled:opacity-50 ${
                                    command.executed
                                      ? 'border border-green-200 bg-green-50 text-green-700'
                                      : 'bg-green-600 text-white hover:bg-green-700'
                                  }`}
                                >
                                  {running ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : command.executed ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : command.kind === 'navigation' ? (
                                    <ExternalLink className="h-3 w-3" />
                                  ) : (
                                    <Play className="h-3 w-3" />
                                  )}
                                  {running
                                    ? t.aiCommands.running
                                    : command.executed
                                      ? t.aiCommands.executed
                                      : command.kind === 'navigation'
                                        ? t.aiCommands.open
                                        : t.aiCommands.run}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    {/* Referenced Patient Pills in Global Mode */}
                    {!isUser &&
                      mode === 'global' &&
                      msg.referencedPatients &&
                      msg.referencedPatients.length > 0 && (
                        <div className="mt-3 border-t border-slate-100 pt-2.5">
                          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                            {t.aiChat.referencedPatientsLabel}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.referencedPatients.map((rp) => {
                              const riskPct = Math.round(rp.riskScore * 100);
                              const rpName = localizePatientName(rp, locale);
                              return (
                                <a
                                  key={rp.userId}
                                  href={localePath(`/patients/${rp.userId}`)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`${rpName} — ${t.aiChat.opensInNewTab}`}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition hover:border-green-300 hover:bg-green-50 hover:text-green-800"
                                >
                                  <span>{rpName}</span>
                                  {rp.mrn && (
                                    <span dir="ltr" className="font-mono text-[10px] text-slate-500">
                                      ({rp.mrn})
                                    </span>
                                  )}
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                      riskPct >= 75
                                        ? 'bg-red-100 text-red-700'
                                        : riskPct >= 50
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-green-100 text-green-700'
                                    }`}
                                  >
                                    {riskPct}%
                                  </span>
                                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}
                  </div>
                </div>

                {/* Dynamic Follow-Up Chips under latest assistant turn */}
                {isLatestAssistant &&
                  msg.suggestedFollowUps &&
                  msg.suggestedFollowUps.length > 0 &&
                  !sending &&
                  !clearing && (
                    <div className="ms-9 flex max-w-[85%] flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-400">
                        {t.aiChat.followUpsLabel}:
                      </span>
                      {msg.suggestedFollowUps.map((followUp) => (
                        <button
                          key={followUp}
                          type="button"
                          onClick={() => handleSend(followUp)}
                          className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-green-300 hover:bg-green-50 hover:text-green-800"
                        >
                          {followUp}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-green-200 bg-green-50 text-green-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-500 shadow-sm">
              {t.aiChat.analyzingText}
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              {errorMsg}
            </span>
            {failedRetry && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={sending}
                className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.aiChat.retryBtn}
              </button>
            )}
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Composer Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="border-t border-slate-100 bg-white p-4"
      >
        <div className="flex items-end gap-2.5">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              mode === 'global' ? t.aiChat.placeholderGlobal : t.aiChat.placeholderPatient
            }
            disabled={sending || clearing || loadingHistory}
            className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-green-500 focus:bg-white focus:outline-none disabled:opacity-60 sm:text-sm"
          />
          <button
            type="submit"
            disabled={sending || clearing || loadingHistory || !input.trim()}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl bg-green-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-green-700 disabled:opacity-50 sm:px-5"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>{sending ? t.aiChat.sendingBtn : t.aiChat.sendBtn}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
