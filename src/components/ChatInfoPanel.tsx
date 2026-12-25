import React, { useEffect, useState } from 'react';
import {
  Archive,
  Ban,
  Bell,
  BellOff,
  FileText,
  Flag,
  LogOut,
  Pin,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { ChatSummary, Language, Message, SearchUser } from '../types';
import { formatFileSize } from '../utils/validation';
import { Avatar } from './BrandLogo';

interface ChatInfoPanelProps {
  lang: Language;
  chat: ChatSummary;
  currentUserId: string;
  onClose: () => void;
  onChatUpdated: (chat: ChatSummary) => void;
  onLeftGroup: (chatId: string) => void;
  onReport: (target: { targetUserId?: string; targetChatId?: string }) => void;
  onOpenMedia: (url: string, mime: string, name: string) => void;
}

export function ChatInfoPanel({
  lang,
  chat,
  currentUserId,
  onClose,
  onChatUpdated,
  onLeftGroup,
  onReport,
  onOpenMedia,
}: ChatInfoPanelProps) {
  const [tab, setTab] = useState<'info' | 'media' | 'files'>('info');
  const [mediaItems, setMediaItems] = useState<Message[]>([]);
  const [fileItems, setFileItems] = useState<Message[]>([]);
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupName, setGroupName] = useState(chat.name);
  const [groupDesc, setGroupDesc] = useState(chat.description);
  const [announcement, setAnnouncement] = useState(chat.announcement);
  const [addQuery, setAddQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
  const [showAddMember, setShowAddMember] = useState(false);

  const isAdmin = chat.myRole === 'owner' || chat.myRole === 'admin';
  const displayName = chat.type === 'saved' ? t(lang, 'savedMessages') : chat.name;

  useEffect(() => {
    setGroupName(chat.name);
    setGroupDesc(chat.description);
    setAnnouncement(chat.announcement);
  }, [chat]);

  useEffect(() => {
    if (tab === 'media') {
      Promise.all([
        api.getMessages(chat.id, { mediaType: 'image', limit: 30 }),
        api.getMessages(chat.id, { mediaType: 'video', limit: 20 }),
      ])
        .then(([imgs, vids]) => setMediaItems([...imgs.messages, ...vids.messages].filter((m) => !m.isDeleted && m.mediaUrl)))
        .catch(() => undefined);
    } else if (tab === 'files') {
      api
        .getMessages(chat.id, { mediaType: 'file', limit: 40 })
        .then((res) => setFileItems(res.messages.filter((m) => !m.isDeleted && m.mediaUrl)))
        .catch(() => undefined);
    }
  }, [chat.id, tab]);

  useEffect(() => {
    if (!showAddMember || !addQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchUsers(addQuery)
        .then((res) => setSearchResults(res.users.filter((u) => !chat.members.some((m) => m.id === u.id))))
        .catch(() => undefined);
    }, 280);
    return () => clearTimeout(timer);
  }, [addQuery, showAddMember, chat.members]);

  const toggleSetting = async (patch: { isPinned?: boolean; isMuted?: boolean; isArchived?: boolean }) => {
    const res = await api.updateChatSettings(chat.id, patch);
    onChatUpdated(res.chat);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.updateGroup(chat.id, {
      name: groupName.trim() || chat.name,
      description: groupDesc,
      announcement,
    });
    onChatUpdated(res.chat);
    setEditingGroup(false);
  };

  const handleGroupAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const up = await api.uploadMedia(file, { bucket: 'avatars', chatId: chat.id });
    const res = await api.updateGroup(chat.id, { avatarMediaId: up.id, avatarUrl: up.url });
    onChatUpdated(res.chat);
  };

  return (
    <aside className="fixed inset-y-0 end-0 z-30 xl:static w-full max-w-[340px] flex flex-col bg-white dark:bg-[#101827] border-s border-slate-200 dark:border-white/[0.06] shrink-0 animate-zw-fade">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.06]">
        <h3 className="text-sm font-bold">{t(lang, 'chatInfo')}</h3>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white"
          aria-label={t(lang, 'close')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-slate-200 dark:border-white/[0.06]">
        {([
          ['info', t(lang, 'chatInfo')],
          ['media', t(lang, 'sharedMedia')],
          ['files', t(lang, 'sharedFiles')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-1.5 rounded-lg text-xs font-medium truncate ${
              tab === id ? 'bg-[#7961F2] text-white' : 'text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/[0.05]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto zw-scroll p-4 space-y-5">
        {tab === 'info' ? (
          <>
            <div className="flex flex-col items-center text-center space-y-2.5">
              <div className="relative">
                <Avatar
                  name={displayName}
                  src={chat.avatarUrl}
                  size="xl"
                  online={chat.type === 'private' && Boolean(chat.otherUser?.isOnline)}
                  seed={chat.id}
                  icon={chat.type === 'group' && !chat.avatarUrl ? <UsersRound className="w-8 h-8" /> : undefined}
                />
                {chat.type === 'group' && (isAdmin || chat.canEditInfo) && (
                  <label className="absolute bottom-0 end-0 w-7 h-7 rounded-full bg-[#7961F2] text-white flex items-center justify-center cursor-pointer shadow-md">
                    <Upload className="w-3.5 h-3.5" />
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleGroupAvatar} />
                  </label>
                )}
              </div>
              <div>
                <h4 className="text-base font-bold">{displayName}</h4>
                {chat.type === 'private' && chat.otherUser && (
                  <p className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">@{chat.otherUser.username}</p>
                )}
                {chat.type === 'group' && (
                  <p className="text-xs text-slate-500 dark:text-[#8B98AF]">{chat.members.length} {t(lang, 'members')}</p>
                )}
              </div>
              {(chat.otherUser?.bio || chat.description) && (
                <p className="text-xs text-slate-600 dark:text-[#CBD5E1] leading-relaxed max-w-xs">
                  {chat.type === 'private' ? chat.otherUser?.bio : chat.description}
                </p>
              )}
            </div>

            {/* Quick actions */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => toggleSetting({ isPinned: !chat.isPinned })}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#151F30] text-[11px] font-medium hover:border-[#7961F2] transition-colors"
              >
                <Pin className={`w-4 h-4 ${chat.isPinned ? 'text-[#7961F2]' : ''}`} />
                <span className="truncate max-w-full px-1">{chat.isPinned ? t(lang, 'unpin') : t(lang, 'pin')}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleSetting({ isMuted: !chat.isMuted })}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#151F30] text-[11px] font-medium"
              >
                {chat.isMuted ? <BellOff className="w-4 h-4 text-amber-500" /> : <Bell className="w-4 h-4" />}
                <span className="truncate max-w-full px-1">{chat.isMuted ? t(lang, 'unmuteChat') : t(lang, 'muteChat')}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleSetting({ isArchived: !chat.isArchived })}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#151F30] text-[11px] font-medium"
              >
                <Archive className={`w-4 h-4 ${chat.isArchived ? 'text-[#7961F2]' : ''}`} />
                <span className="truncate max-w-full px-1">{chat.isArchived ? t(lang, 'unarchiveChat') : t(lang, 'archiveChat')}</span>
              </button>
            </div>

            {/* Group admin editor */}
            {chat.type === 'group' && (isAdmin || chat.canEditInfo) && (
              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] space-y-2">
                {editingGroup ? (
                  <form onSubmit={handleSaveGroup} className="space-y-2.5">
                    <input
                      type="text"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder={t(lang, 'groupName')}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-[#151F30]"
                    />
                    <textarea
                      rows={2}
                      value={groupDesc}
                      onChange={(e) => setGroupDesc(e.target.value)}
                      placeholder={t(lang, 'groupDesc')}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-[#151F30] resize-none"
                    />
                    <textarea
                      rows={2}
                      value={announcement}
                      onChange={(e) => setAnnouncement(e.target.value)}
                      placeholder={t(lang, 'announcement')}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-[#151F30] resize-none"
                    />
                    <div className="flex gap-2">
                      <button type="submit" className="flex-1 py-2 rounded-lg text-xs font-semibold bg-[#7961F2] text-white">
                        {t(lang, 'save')}
                      </button>
                      <button type="button" onClick={() => setEditingGroup(false)} className="px-3 py-2 rounded-lg text-xs bg-slate-100 dark:bg-[#151F30]">
                        {t(lang, 'cancel')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingGroup(true)}
                    className="w-full py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151F30] hover:bg-slate-200 dark:hover:bg-[#1C283E]"
                  >
                    {t(lang, 'editGroup')}
                  </button>
                )}
              </div>
            )}

            {/* Members list for groups */}
            {chat.type === 'group' && (
              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">{t(lang, 'members')} ({chat.members.length})</span>
                  {(isAdmin || chat.canAddMembers) && (
                    <button
                      type="button"
                      onClick={() => setShowAddMember((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#7961F2]"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> {t(lang, 'addMember')}
                    </button>
                  )}
                </div>

                {showAddMember && (
                  <div className="space-y-2 p-2.5 rounded-xl bg-slate-100 dark:bg-[#151F30]">
                    <input
                      type="search"
                      value={addQuery}
                      onChange={(e) => setAddQuery(e.target.value)}
                      placeholder={t(lang, 'searchUsersPlaceholder')}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#101827] focus:outline-none"
                    />
                    {searchResults.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate">{u.displayName} (@{u.username})</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await api.addGroupMembers(chat.id, [u.id]);
                            onChatUpdated(res.chat);
                            setSearchResults((prev) => prev.filter((x) => x.id !== u.id));
                          }}
                          className="px-2 py-1 rounded bg-[#7961F2] text-white text-[11px]"
                        >
                          +
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {chat.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={m.displayName} src={m.avatarUrl} size="sm" online={m.isOnline} seed={m.username} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{m.displayName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-[#8B98AF]">
                            @{m.username} · {m.role === 'owner' ? t(lang, 'owner') : m.role === 'admin' ? t(lang, 'admin') : t(lang, 'member')}
                          </div>
                        </div>
                      </div>
                      {isAdmin && m.id !== currentUserId && m.role !== 'owner' && (
                        <div className="flex items-center gap-1">
                          {chat.myRole === 'owner' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await api.updateGroupMember(chat.id, m.id, {
                                  role: m.role === 'admin' ? 'member' : 'admin',
                                });
                                onChatUpdated(res.chat);
                              }}
                              title={m.role === 'admin' ? t(lang, 'removeAdmin') : t(lang, 'makeAdmin')}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#7961F2] hover:bg-[#7961F2]/10"
                            >
                              <Shield className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await api.removeGroupMember(chat.id, m.id);
                              const res = await api.getChat(chat.id);
                              onChatUpdated(res.chat);
                            }}
                            title={t(lang, 'removeMember')}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Danger actions */}
            {chat.type !== 'saved' && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.06] space-y-1.5">
                {chat.type === 'private' && chat.otherUser && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (chat.blockedByMe) {
                        await api.unblockUser(chat.otherUser!.id);
                      } else {
                        await api.blockUser(chat.otherUser!.id);
                      }
                      const res = await api.getChat(chat.id);
                      onChatUpdated(res.chat);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                  >
                    <Ban className="w-4 h-4" />
                    <span>{chat.blockedByMe ? t(lang, 'unblockUser') : t(lang, 'blockUser')}</span>
                  </button>
                )}
                {chat.type === 'group' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.leaveGroup(chat.id);
                      onLeftGroup(chat.id);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t(lang, 'leaveGroup')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onReport({
                      targetUserId: chat.type === 'private' ? chat.otherUser?.id : undefined,
                      targetChatId: chat.id,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-medium text-amber-500 hover:bg-amber-500/10"
                >
                  <Flag className="w-4 h-4" />
                  <span>{t(lang, 'report')}</span>
                </button>
              </div>
            )}
          </>
        ) : tab === 'media' ? (
          mediaItems.length === 0 ? (
            <p className="text-center text-xs text-slate-500 dark:text-[#8B98AF] py-10">{t(lang, 'noResults')}</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {mediaItems.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onOpenMedia(m.mediaUrl!, m.mediaMime ?? 'image/jpeg', m.mediaName ?? 'media')}
                  className="aspect-square rounded-xl overflow-hidden bg-slate-200 dark:bg-[#151F30]"
                >
                  {m.type === 'video' ? (
                    <video src={m.mediaUrl!} className="w-full h-full object-cover" />
                  ) : (
                    <img src={m.mediaUrl!} alt={m.mediaName ?? 'media'} className="w-full h-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )
        ) : fileItems.length === 0 ? (
          <p className="text-center text-xs text-slate-500 dark:text-[#8B98AF] py-10">{t(lang, 'noResults')}</p>
        ) : (
          <div className="space-y-2">
            {fileItems.map((m) => (
              <a
                key={m.id}
                href={`${m.mediaUrl}&download=1`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-100 dark:bg-[#151F30] hover:bg-slate-200 dark:hover:bg-[#1C283E] transition-colors"
              >
                <FileText className="w-5 h-5 text-[#7961F2] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{m.mediaName ?? 'File'}</div>
                  <div className="text-[11px] text-slate-500 dark:text-[#8B98AF] tabular-nums">{formatFileSize(m.mediaSize)}</div>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
