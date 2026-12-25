import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Crown,
  Loader2,
  Plus,
  Search,
  Shield,
  Sparkles,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { ChatSummary, Contact, Language } from '../types';
import { formatTimeShort } from '../utils/chatHelpers';
import { Avatar } from './BrandLogo';

interface GroupsViewProps {
  lang: Language;
  groups: ChatSummary[];
  openCreateInitially?: boolean;
  onSelectGroup: (chatId: string) => void;
  onGroupCreated: (chat: ChatSummary) => void;
}

type GroupFilter = 'all' | 'managed' | 'unread';

export function GroupsView({
  lang,
  groups,
  openCreateInitially = false,
  onSelectGroup,
  onGroupCreated,
}: GroupsViewProps) {
  const [showCreate, setShowCreate] = useState(openCreateInitially);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<GroupFilter>('all');

  // Create group modal state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (openCreateInitially) setShowCreate(true);
  }, [openCreateInitially]);

  useEffect(() => {
    if (showCreate) {
      api
        .getContacts()
        .then((res) => setContacts(res.contacts))
        .catch(() => undefined);
    }
  }, [showCreate]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const stats = useMemo(() => {
    const totalMembers = groups.reduce((acc, g) => acc + g.members.length, 0);
    const totalUnread = groups.reduce((acc, g) => acc + g.unreadCount, 0);
    const managedCount = groups.filter((g) => g.myRole === 'owner' || g.myRole === 'admin').length;
    return { totalGroups: groups.length, totalMembers, totalUnread, managedCount };
  }, [groups]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups
      .filter((g) => {
        if (filter === 'managed') return g.myRole === 'owner' || g.myRole === 'admin';
        if (filter === 'unread') return g.unreadCount > 0;
        return true;
      })
      .filter((g) => {
        if (!q) return true;
        return (
          g.name.toLowerCase().includes(q) ||
          (g.description ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [filter, groups, searchQuery]);

  const filteredContacts = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) || c.username.toLowerCase().includes(q)
    );
  }, [contacts, memberSearch]);

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const resetModal = () => {
    setName('');
    setDescription('');
    setMemberSearch('');
    setSelectedIds([]);
    setAvatarFile(null);
    setError('');
    setShowCreate(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError('');
    try {
      let avatarMediaId: string | null = null;
      let avatarUrl: string | null = null;
      if (avatarFile) {
        const up = await api.uploadMedia(avatarFile, { bucket: 'avatars' });
        avatarMediaId = up.id;
        avatarUrl = up.url;
      }
      const res = await api.createGroup({
        name: name.trim(),
        description: description.trim(),
        avatarMediaId,
        avatarUrl,
        memberIds: selectedIds,
      });
      resetModal();
      onGroupCreated(res.chat);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    } finally {
      setCreating(false);
    }
  };

  const previewLastMessage = (g: ChatSummary): string => {
    const last = g.lastMessage;
    if (!last) return t(lang, 'noMessagesYet');
    if (last.isDeleted) return t(lang, 'deletedMessage');
    if (last.type === 'image') return lang === 'ar' ? '📷 صورة' : '📷 Photo';
    if (last.type === 'video') return lang === 'ar' ? '🎬 فيديو' : '🎬 Video';
    if (last.type === 'audio') return lang === 'ar' ? '🎙️ رسالة صوتية' : '🎙️ Voice note';
    if (last.type === 'file') return lang === 'ar' ? '📎 ملف' : '📎 File';
    if (last.type === 'sticker') return lang === 'ar' ? '✨ ملصق' : '✨ Sticker';
    return last.content;
  };

  return (
    <div className="flex-1 min-w-0 max-w-full overflow-y-auto overflow-x-hidden zw-scroll p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 bg-[#F4F6FB] dark:bg-[#090D18]">
      <div className="max-w-4xl mx-auto space-y-5 animate-zw-fade">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-[#1A1635] via-[#131F36] to-[#0E2429] text-white border border-white/10 shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -end-16 w-52 h-52 rounded-full bg-[#7961F2]/30 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -start-12 w-48 h-48 rounded-full bg-[#00A884]/25 blur-3xl"
          />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7961F2] to-[#00A884] flex items-center justify-center shadow-lg shrink-0">
                <UsersRound className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2">
                  <span>{t(lang, 'navGroups')}</span>
                  <Sparkles className="w-4 h-4 text-[#34D399]" />
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                  {t(lang, 'groupsHeroSub')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-[#7961F2] via-[#4D8BFF] to-[#00A884] hover:opacity-95 transition-all shadow-lg shadow-[#7961F2]/25 active:scale-95 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'newGroup')}</span>
            </button>
          </div>

          {/* Live stats row */}
          <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-white/10">
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-white">
                {stats.totalGroups}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'navGroups')}</div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-[#A78BFA]">
                {stats.totalMembers}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'totalMembersStat')}</div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-[#34D399]">
                {stats.totalUnread}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'unreadMsgsStat')}</div>
            </div>
          </div>
        </section>

        {/* Search & Filter bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'searchGroupsPlaceholder')}
              className="w-full ps-10 pe-9 py-2.5 rounded-2xl text-sm bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] focus:border-[#7961F2] focus:outline-none transition-colors shadow-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white absolute end-2.5 top-1/2 -translate-y-1/2"
                aria-label={t(lang, 'close')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto zw-no-scrollbar shrink-0 pb-0.5 sm:pb-0">
            {(
              [
                ['all', t(lang, 'filterAll'), stats.totalGroups],
                ['managed', t(lang, 'filterManaged'), stats.managedCount],
                ['unread', t(lang, 'filterUnread'), groups.filter((g) => g.unreadCount > 0).length],
              ] as const
            ).map(([id, label, count]) => {
              const active = filter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                    active
                      ? 'bg-gradient-to-r from-[#7961F2] to-[#00A884] text-white shadow-sm'
                      : 'bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{label}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 rounded-full tabular-nums ${
                        active ? 'bg-white/25 text-white' : 'bg-slate-200 dark:bg-white/10'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Groups Grid */}
        {filteredGroups.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] p-10 sm:p-14 text-center space-y-4 shadow-sm">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#7961F2]/15 to-[#00A884]/15 text-[#7961F2] flex items-center justify-center border border-[#7961F2]/20">
              <UsersRound className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-base font-bold">
                {groups.length === 0 ? t(lang, 'noGroups') : t(lang, 'noGroupsFiltered')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B98AF]">
                {t(lang, 'groupsHeroSub')}
              </p>
            </div>
            {groups.length === 0 && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] shadow-md"
              >
                <Plus className="w-4 h-4" />
                <span>{t(lang, 'newGroup')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredGroups.map((g) => {
              const roleMeta =
                g.myRole === 'owner'
                  ? {
                      label: t(lang, 'owner'),
                      icon: Crown,
                      cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/25',
                    }
                  : g.myRole === 'admin'
                    ? {
                        label: t(lang, 'admin'),
                        icon: Shield,
                        cls: 'bg-[#7961F2]/15 text-[#7961F2] dark:text-[#C4B5FD] border-[#7961F2]/25',
                      }
                    : {
                        label: t(lang, 'member'),
                        icon: Users,
                        cls: 'bg-slate-200/70 dark:bg-white/[0.06] text-slate-600 dark:text-[#94A3B8] border-transparent',
                      };
              const RoleIcon = roleMeta.icon;
              const visibleMembers = g.members.slice(0, 4);
              const extraMembers = Math.max(0, g.members.length - 4);

              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGroup(g.id)}
                  className="group relative flex flex-col justify-between gap-3.5 p-4 rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] hover:border-[#7961F2]/50 hover:shadow-lg hover:shadow-[#7961F2]/10 text-start transition-all duration-200 active:scale-[0.99] overflow-hidden"
                >
                  {/* Subtle top accent ribbon */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#7961F2] via-[#4D8BFF] to-[#00A884] opacity-70 group-hover:opacity-100 transition-opacity"
                  />

                  <div className="flex items-start gap-3.5 pt-1 min-w-0">
                    <div className="relative shrink-0">
                      <Avatar
                        name={g.name}
                        src={g.avatarUrl}
                        size="lg"
                        seed={g.id}
                        icon={!g.avatarUrl ? <UsersRound className="w-6 h-6" /> : undefined}
                      />
                      <span className="absolute -bottom-1 -end-1 min-w-[20px] h-5 px-1 rounded-full bg-[#00A884] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#131D2E] tabular-nums">
                        {g.members.length}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[15px] font-extrabold truncate text-slate-900 dark:text-white">
                          {g.name}
                        </h3>
                        {g.unreadCount > 0 ? (
                          <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-gradient-to-r from-[#00A884] to-[#10B981] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums shrink-0 shadow-sm">
                            {g.unreadCount > 99 ? '99+' : g.unreadCount}
                          </span>
                        ) : g.lastMessage ? (
                          <span className="text-[10.5px] text-slate-400 dark:text-[#8B98AF] tabular-nums shrink-0">
                            {formatTimeShort(g.lastMessage.createdAt, lang)}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${roleMeta.cls}`}
                        >
                          <RoleIcon className="w-3 h-3" />
                          <span>{roleMeta.label}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-[#8B98AF]">
                          {g.members.length} {t(lang, 'members')}
                        </span>
                      </div>

                      {g.description && (
                        <p className="text-xs text-slate-500 dark:text-[#94A3B8] line-clamp-1 pt-0.5">
                          {g.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Footer: last message preview + member avatars stack */}
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate min-w-0 flex-1">
                      {previewLastMessage(g)}
                    </p>

                    {visibleMembers.length > 0 && (
                      <div className="flex items-center -space-x-2 rtl:space-x-reverse shrink-0">
                        {visibleMembers.map((m) => (
                          <div
                            key={m.id}
                            className="ring-2 ring-white dark:ring-[#131D2E] rounded-full"
                          >
                            <Avatar
                              name={m.displayName}
                              src={m.avatarUrl}
                              size="xs"
                              seed={m.username}
                            />
                          </div>
                        ))}
                        {extraMembers > 0 && (
                          <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-white/15 text-[9.5px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#131D2E] tabular-nums">
                            +{extraMembers}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Group Modal (Portaled to body for crisp full-screen backdrop) */}
      {showCreate &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-zw-fade"
            onClick={resetModal}
          >
            <div
              className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-3xl bg-white dark:bg-[#131D2E] text-slate-900 dark:text-[#EDF1FB] border border-slate-200 dark:border-white/12 shadow-2xl overflow-hidden animate-zw-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7961F2] to-[#00A884] text-white flex items-center justify-center">
                    <UsersRound className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-extrabold">{t(lang, 'newGroup')}</h2>
                </div>
                <button
                  type="button"
                  onClick={resetModal}
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/20"
                  aria-label={t(lang, 'close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="p-5 space-y-4 overflow-y-auto zw-scroll">
                {/* Circular Avatar Picker */}
                <div className="flex items-center gap-4">
                  <label className="relative group cursor-pointer shrink-0">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-[#7961F2]/20 to-[#00A884]/20 border-2 border-dashed border-[#7961F2]/40 flex items-center justify-center">
                      {avatarPreview ? (
                        <img
                          src={avatarPreview}
                          alt="Group preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-[#7961F2]" />
                      )}
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t(lang, 'groupName')}
                      className="w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 dark:bg-[#0D1524] border border-transparent focus:border-[#7961F2] focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-400 mt-1 truncate">
                      {avatarFile ? avatarFile.name : t(lang, 'uploadPhoto')}
                    </p>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t(lang, 'groupDesc')}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-[#0D1524] border border-transparent focus:border-[#7961F2] resize-none focus:outline-none"
                />

                {/* Member Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-600 dark:text-[#CBD5E1]">
                      {t(lang, 'selectMembers')}
                    </p>
                    {selectedIds.length > 0 && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#00A884]/15 text-[#00A884]">
                        {t(lang, 'selectedCount')} {selectedIds.length}
                      </span>
                    )}
                  </div>

                  {contacts.length > 3 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder={t(lang, 'searchContactsPlaceholder')}
                        className="w-full ps-8 pe-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-[#0D1524] focus:outline-none focus:ring-1 focus:ring-[#7961F2]"
                      />
                    </div>
                  )}

                  <div className="max-h-44 overflow-y-auto zw-scroll space-y-1.5 pe-1">
                    {filteredContacts.length === 0 ? (
                      <p className="text-xs text-slate-400 py-5 text-center">
                        {t(lang, 'noContacts')}
                      </p>
                    ) : (
                      filteredContacts.map((c) => {
                        const active = selectedIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleMember(c.id)}
                            className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border text-xs transition-all ${
                              active
                                ? 'bg-[#7961F2]/12 border-[#7961F2]/40'
                                : 'bg-slate-50 dark:bg-white/[0.03] border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={c.displayName}
                                src={c.avatarUrl}
                                size="xs"
                                online={c.isOnline}
                                seed={c.username}
                              />
                              <span className="min-w-0 text-start">
                                <span className="font-bold block truncate">{c.displayName}</span>
                                <span
                                  className="text-[10.5px] text-slate-400 block truncate"
                                  dir="ltr"
                                >
                                  @{c.username}
                                </span>
                              </span>
                            </span>
                            <span
                              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                active
                                  ? 'bg-[#00A884] border-[#00A884] text-white'
                                  : 'border-slate-300 dark:border-white/25'
                              }`}
                            >
                              {active && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {error && (
                  <p className="text-xs font-semibold text-rose-500 bg-rose-500/10 px-3 py-2 rounded-xl">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={resetModal}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/10"
                  >
                    {t(lang, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={creating || !name.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#7961F2] to-[#00A884] hover:opacity-95 disabled:opacity-50 shadow-md"
                  >
                    {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t(lang, 'createGroup')}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
