import type { ChatMessage } from '@dht/types';

const CACHE_PREFIX = 'dht_chat_';

export function readChatCache(userId: string): ChatMessage[] {
  if (!userId) return [];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${CACHE_PREFIX}${userId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (m): m is ChatMessage =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof m.id === 'string' &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string'
        );
      }
    }
  } catch {
    // Ignore when localStorage is unavailable or invalid
  }
  return [];
}

export function writeChatCache(userId: string, messages: ChatMessage[]): void {
  if (!userId) return;
  try {
    if (typeof localStorage !== 'undefined') {
      if (messages.length === 0) {
        localStorage.removeItem(`${CACHE_PREFIX}${userId}`);
      } else {
        localStorage.setItem(
          `${CACHE_PREFIX}${userId}`,
          JSON.stringify(messages.slice(-60))
        );
      }
    }
  } catch {
    // Ignore when localStorage is unavailable
  }
}
