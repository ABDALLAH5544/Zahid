import React, { useEffect, useState } from 'react';
import { FileText, MessageSquare, Search, UsersRound, X } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { ChatSummary, Language, Message, Profile } from '../types';
import { Avatar } from './BrandLogo';

interface GlobalSearchModalProps {
  lang: Language;
  onClose: () => void;
  onOpenChat: (chatId: string) => void;
  onStartPrivateChat: (userId: string) => void;
}

export function GlobalSearchModal({ lang, onClose, onOpenChat, onStartPrivateChat }: GlobalSearchModalProps) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [media, setMedia] = useState<Message[]>([]);

  useEffect(() => {
    const clean = q.trim();
    if (!clean) {
      setUsers([]);
      setChats([]);
      setMessages([]);
      setMedia([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .globalSearch(clean)
        .then((res) => {
          setUsers(res.users);
          setChats(res.chats);
          setMessages(res.messages);
          setMedia(res.media);
        })
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const hasAny = users.length > 0 || chats.length > 0 || messages.length > 0 || media.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden animate-zw-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08]">
          <Search className="w-4 h-4 text-[#7961F2] shrink-0" />
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t(lang, 'searchPlaceholder')}
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto zw-scroll p-3 space-y-4">
          {!q.trim() ? (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-[#8B98AF]">{t(lang, 'searchUsersPlaceholder')}</p>
          ) : !hasAny ? (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-[#8B98AF]">{t(lang, 'noResults')}</p>
          ) : (
            <>
              {users.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-2 text-[11px] font-semibold text-slate-400 dark:text-[#8B98AF]">{t(lang, 'navContacts')}</h4>
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => { onStartPrivateChat(u.id); onClose(); }}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-start"
                    >
                      <Avatar name={u.displayName} src={u.avatarUrl} size="sm" online={u.isOnline} seed={u.username} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{u.displayName}</div>
                        <div className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">@{u.username}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {chats.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-2 text-[11px] font-semibold text-slate-400 dark:text-[#8B98AF]">{t(lang, 'navGroups')}</h4>
                  {chats.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { onOpenChat(c.id); onClose(); }}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-start"
                    >
                      <Avatar name={c.name} src={c.avatarUrl} size="sm" icon={<UsersRound className="w-4 h-4" />} seed={c.id} />
                      <span className="text-sm font-semibold truncate">{c.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {messages.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-2 text-[11px] font-semibold text-slate-400 dark:text-[#8B98AF]">{t(lang, 'navChats')}</h4>
                  {messages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { onOpenChat(m.chatId); onClose(); }}
                      className="w-full flex items-start gap-2.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-start"
                    >
                      <MessageSquare className="w-4 h-4 text-[#7961F2] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{m.chatName || m.sender?.displayName || ''}</div>
                        <div className="text-xs text-slate-500 dark:text-[#8B98AF] truncate">{m.content}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {media.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-2 text-[11px] font-semibold text-slate-400 dark:text-[#8B98AF]">{t(lang, 'sharedFiles')}</h4>
                  {media.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { onOpenChat(m.chatId); onClose(); }}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-start"
                    >
                      <FileText className="w-4 h-4 text-[#4D8BFF] shrink-0" />
                      <span className="text-xs truncate">{m.mediaName || m.type}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
