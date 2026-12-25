import type { ChatSummary, Language, Message } from '../types';

/**
 * Idempotently merges an incoming message into a sorted list without duplicates.
 */
export function mergeMessageIdempotent(existing: Message[], incoming: Message): Message[] {
  const idx = existing.findIndex((m) => m.id === incoming.id);
  if (idx >= 0) {
    const copy = existing.slice();
    copy[idx] = incoming;
    return copy;
  }
  const merged = [...existing, incoming];
  merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  return merged;
}

/**
 * Prepends older paginated messages while deduplicating by message ID.
 */
export function prependMessagesDedup(existing: Message[], older: Message[]): Message[] {
  const seen = new Set(existing.map((m) => m.id));
  const uniqueOlder = older.filter((m) => !seen.has(m.id));
  const merged = [...uniqueOlder, ...existing];
  merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  return merged;
}

export function computeTotalUnread(chats: ChatSummary[]): number {
  return chats.reduce((acc, chat) => acc + (chat.isMuted || chat.isArchived ? 0 : chat.unreadCount), 0);
}

export function groupMessagesByDate(messages: Message[]): Array<{ dateKey: string; items: Message[] }> {
  const groups: Array<{ dateKey: string; items: Message[] }> = [];
  for (const msg of messages) {
    const d = new Date(msg.createdAt);
    const key = Number.isNaN(d.getTime()) ? 'unknown' : d.toISOString().slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.dateKey === key) {
      last.items.push(msg);
    } else {
      groups.push({ dateKey: key, items: [msg] });
    }
  }
  return groups;
}

export function formatTimeShort(iso: string, lang: Language): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateHeading(dateKey: string, lang: Language): string {
  if (dateKey === 'unknown') return '';
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (dateKey === today) return lang === 'ar' ? 'اليوم' : 'Today';
  if (dateKey === yesterday) return lang === 'ar' ? 'أمس' : 'Yesterday';
  const d = new Date(`${dateKey}T12:00:00Z`);
  return d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
}

export function avatarColorFromSeed(seed: string): string {
  const palette = ['#7961F2', '#4D8BFF', '#0EA5E9', '#10B981', '#8B5CF6', '#EC4899', '#F59E0B', '#6366F1'];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}
