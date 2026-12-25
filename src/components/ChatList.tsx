import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bookmark,
  CheckCheck,
  MessageSquarePlus,
  Pin,
  Search,
  Sparkles,
  UsersRound,
  VolumeX,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { ChatSummary, Language } from '../types';
import { formatTimeShort } from '../utils/chatHelpers';
import { Avatar } from './BrandLogo';

interface ChatListProps {
  lang: Language;
  mode: 'chats' | 'archived';
  chats: ChatSummary[];
  activeChatId: string | null;
  typingByChat: Record<string, string[]>;
  loading: boolean;
  onSelectChat: (chatId: string) => void;
  onOpenSearch: () => void;
  onGoContacts: () => void;
  onNewGroup: () => void;
}

type FilterChip = 'all' | 'unread' | 'groups' | 'pinned';

export function ChatList({
  lang,
  mode,
  chats,
  activeChatId,
  typingByChat,
  loading,
  onSelectChat,
  onOpenSearch,
  onGoContacts,
  onNewGroup,
}: ChatListProps) {
  const [filter, setFilter] = useState('');
  const [chip, setChip] = useState<FilterChip>('all');

  const baseChats = useMemo(
    () => chats.filter((c) => (mode === 'archived' ? c.isArchived : !c.isArchived)),
    [chats, mode]
  );

  const counts = useMemo(
    () => ({
      all: baseChats.length,
      unread: baseChats.filter((c) => c.unreadCount > 0).length,
      groups: baseChats.filter((c) => c.type === 'group').length,
      pinned: baseChats.filter((c) => c.isPinned).length,
    }),
    [baseChats]
  );

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return baseChats
      .filter((c) => {
        if (chip === 'unread') return c.unreadCount > 0;
        if (chip === 'groups') return c.type === 'group';
        if (chip === 'pinned') return c.isPinned;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const name = c.type === 'saved' ? t(lang, 'savedMessages') : c.name;
        return (
          name.toLowerCase().includes(q) ||
          (c.otherUser?.username ?? '').toLowerCase().includes(q) ||
          (c.lastMessage?.content ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [baseChats, chip, filter, lang]);

  const previewText = (chat: ChatSummary): string => {
    const typing = typingByChat[chat.id];
    if (typing && typing.length > 0) return t(lang, 'typing');
    const last = chat.lastMessage;
    if (!last) return chat.type === 'saved' ? t(lang, 'savedDesc') : '';
    if (last.isDeleted) return t(lang, 'deletedMessage');
    if (last.type === 'image') return lang === 'ar' ? '📷 صورة' : '📷 Photo';
    if (last.type === 'video') return lang === 'ar' ? '🎬 فيديو' : '🎬 Video';
    if (last.type === 'audio') return lang === 'ar' ? '🎙️ رسالة صوتية' : '🎙️ Voice message';
    if (last.type === 'file') return last.mediaName ? `📎 ${last.mediaName}` : (lang === 'ar' ? '📎 ملف' : '📎 File');
    if (last.type === 'sticker') return lang === 'ar' ? '✨ ملصق' : '✨ Sticker';
    return last.content;
  };

  return (
    <aside className="flex flex-col h-full w-full md:w-[340px] lg:w-[372px] shrink-0 min-w-0 max-w-full overflow-x-hidden bg-gradient-to-b from-white via-[#F8FAFC] to-[#F1F5F9] dark:from-[#0E1624] dark:via-[#0B1220] dark:to-[#090E1A] border-e border-slate-200/80 dark:border-white/[0.06]">
      {/* Elevated header */}
      <div className="px-4 pt-4 pb-3 space-y-3 shrink-0 bg-white/75 dark:bg-[#0F172A]/75 backdrop-blur-xl border-b border-slate-200/60 dark:border-white/[0.05]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight truncate bg-gradient-to-r from-[#7961F2] via-[#4D8BFF] to-[#00A884] bg-clip-text text-transparent">
              {mode === 'archived' ? t(lang, 'navArchived') : t(lang, 'brand')}
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B98AF] flex items-center gap-1 mt-0.5">
              <Sparkles className="w-3 h-3 text-[#00A884]" />
              <span>
                {mode === 'archived'
                  ? `${baseChats.length} ${lang === 'ar' ? 'مؤرشفة' : 'archived'}`
                  : `${baseChats.length} ${lang === 'ar' ? 'محادثة نشطة' : 'conversations'}`}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              title={t(lang, 'globalSearch')}
              aria-label={t(lang, 'globalSearch')}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100/90 dark:bg-white/[0.06] text-slate-600 dark:text-[#CBD5E1] hover:bg-[#7961F2]/15 hover:text-[#7961F2] transition-all active:scale-95"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNewGroup}
              title={t(lang, 'newGroup')}
              aria-label={t(lang, 'newGroup')}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100/90 dark:bg-white/[0.06] text-slate-600 dark:text-[#CBD5E1] hover:bg-[#00A884]/15 hover:text-[#00A884] transition-all active:scale-95"
            >
              <UsersRound className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGoContacts}
              title={t(lang, 'findUsers')}
              aria-label={t(lang, 'findUsers')}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-[#7961F2] to-[#4D8BFF] text-white shadow-md shadow-[#7961F2]/25 hover:opacity-95 transition-all active:scale-95"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modern Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#8B98AF] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t(lang, 'searchPlaceholder')}
            className="w-full ps-10 pe-3.5 py-2.5 rounded-2xl text-sm bg-slate-100/90 dark:bg-[#151F30]/90 border border-slate-200/70 dark:border-white/[0.07] focus:border-[#00A884]/70 focus:bg-white dark:focus:bg-[#172336] focus:outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-[#7E8EA6]"
          />
        </div>

        {/* Quick filter tabs */}
        {mode === 'chats' && (
          <div className="flex items-center gap-1.5 overflow-x-auto zw-no-scrollbar pb-0.5">
            {(
              [
                ['all', t(lang, 'filterAll'), counts.all],
                ['unread', t(lang, 'filterUnread'), counts.unread],
                ['groups', t(lang, 'filterGroups'), counts.groups],
                ['pinned', t(lang, 'filterPinned'), counts.pinned],
              ] as const
            ).map(([id, label, count]) => {
              const active = chip === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChip(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                    active
                      ? 'bg-[#00A884] text-white shadow-sm shadow-[#00A884]/30'
                      : 'bg-slate-200/60 dark:bg-white/[0.05] text-slate-600 dark:text-[#94A3B8] hover:bg-slate-200 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  <span>{label}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-slate-300/70 dark:bg-white/10 text-slate-700 dark:text-[#CBD5E1]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Chat cards list */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden zw-scroll px-2.5 py-2.5 pb-24 md:pb-4 space-y-1.5">
        {loading ? (
          <div className="space-y-2 px-1 py-1">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="flex items-center gap-3 p-3 rounded-2xl bg-white/60 dark:bg-white/[0.03] animate-pulse"
              >
                <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-[#1A2538]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/5 rounded bg-slate-200 dark:bg-[#1A2538]" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-[#1A2538]/60" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#7961F2]/15 to-[#00A884]/15 text-[#7961F2] flex items-center justify-center border border-[#7961F2]/20">
              {mode === 'archived' ? <Archive className="w-6 h-6" /> : <MessageSquarePlus className="w-6 h-6" />}
            </div>
            <h3 className="text-sm font-bold">
              {mode === 'archived' ? t(lang, 'noArchivedTitle') : t(lang, 'noChatsTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8B98AF] leading-relaxed">
              {mode === 'archived' ? t(lang, 'noArchivedDesc') : t(lang, 'noChatsDesc')}
            </p>
            {mode === 'chats' && (
              <div className="pt-2 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={onGoContacts}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white shadow-sm"
                >
                  {t(lang, 'findUsers')}
                </button>
                <button
                  type="button"
                  onClick={onNewGroup}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200/80 dark:bg-[#151F30] text-slate-800 dark:text-[#EDF1FB] hover:bg-slate-200 dark:hover:bg-[#1E2B42]"
                >
                  {t(lang, 'newGroup')}
                </button>
              </div>
            )}
          </div>
        ) : (
          filtered.map((chat) => {
            const isActive = chat.id === activeChatId;
            const displayName = chat.type === 'saved' ? t(lang, 'savedMessages') : chat.name;
            const typing = typingByChat[chat.id]?.length > 0;
            const hasUnread = chat.unreadCount > 0;
            const showReadTick =
              chat.lastMessage &&
              chat.lastMessage.status === 'read' &&
              !chat.lastMessage.isDeleted &&
              chat.type !== 'saved';

            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => onSelectChat(chat.id)}
                className={`group relative w-full min-w-0 flex items-center gap-3 p-3 rounded-2xl text-start transition-all duration-200 active:scale-[0.99] border ${
                  isActive
                    ? 'bg-gradient-to-r from-[#7961F2]/16 via-[#4D8BFF]/10 to-[#00A884]/10 dark:from-[#7961F2]/24 dark:via-[#162238] dark:to-[#00A884]/14 border-[#7961F2]/40 shadow-md shadow-[#7961F2]/10'
                    : 'bg-white/80 dark:bg-[#131D2E]/75 border-slate-200/60 dark:border-white/[0.04] hover:bg-white dark:hover:bg-[#182438] hover:border-slate-300/80 dark:hover:border-white/[0.1] hover:shadow-sm'
                }`}
              >
                {/* Active accent pill bar */}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute start-1 top-1/2 -translate-y-1/2 w-1 h-8 rounded-full bg-gradient-to-b from-[#7961F2] to-[#00A884]"
                  />
                )}

                <div className="relative shrink-0">
                  <Avatar
                    name={displayName}
                    src={chat.avatarUrl}
                    size="md"
                    online={chat.type === 'private' && Boolean(chat.otherUser?.isOnline)}
                    seed={chat.id}
                    icon={
                      chat.type === 'saved' ? (
                        <Bookmark className="w-5 h-5" />
                      ) : chat.type === 'group' && !chat.avatarUrl ? (
                        <UsersRound className="w-5 h-5" />
                      ) : undefined
                    }
                  />
                  {chat.type === 'group' && (
                    <span className="absolute -bottom-0.5 -end-0.5 w-4 h-4 rounded-full bg-[#00A884] text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#131D2E]">
                      {chat.members.length > 9 ? '9+' : chat.members.length}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[14px] truncate ${
                        hasUnread || isActive
                          ? 'font-extrabold text-slate-900 dark:text-white'
                          : 'font-bold text-slate-800 dark:text-[#E9EDEF]'
                      }`}
                    >
                      {displayName}
                    </span>
                    <span
                      className={`text-[10.5px] tabular-nums shrink-0 font-medium ${
                        hasUnread
                          ? 'text-[#00A884] font-bold'
                          : 'text-slate-400 dark:text-[#8696A0]'
                      }`}
                    >
                      {chat.lastMessage ? formatTimeShort(chat.lastMessage.createdAt, lang) : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      {showReadTick && !typing && (
                        <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB] shrink-0" />
                      )}
                      <p
                        className={`text-[12.5px] truncate ${
                          typing
                            ? 'text-[#00A884] font-bold'
                            : hasUnread
                              ? 'text-slate-700 dark:text-[#E2E8F0] font-semibold'
                              : 'text-slate-500 dark:text-[#8B98AF]'
                        }`}
                      >
                        {previewText(chat)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {chat.isPinned && (
                        <Pin className="w-3.5 h-3.5 text-[#7961F2] dark:text-[#A78BFA] rotate-45" />
                      )}
                      {chat.isMuted && (
                        <VolumeX className="w-3.5 h-3.5 text-slate-400 dark:text-[#8B98AF]" />
                      )}
                      {hasUnread && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-r from-[#00A884] to-[#10B981] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                          {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
