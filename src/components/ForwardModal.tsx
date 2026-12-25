import React, { useState } from 'react';
import { Bookmark, Check, Forward, UsersRound, X } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { ChatSummary, Language, Message } from '../types';
import { Avatar } from './BrandLogo';

export function ForwardModal({
  lang,
  message,
  chats,
  onClose,
}: {
  lang: Language;
  message: Message;
  chats: ChatSummary[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    if (selected.length === 0) return;
    setSending(true);
    try {
      await api.forwardMessage(message.id, selected);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden animate-zw-pop">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Forward className="w-4 h-4 text-[#7961F2]" />
            <span>{t(lang, 'forwardTo')}</span>
          </h3>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[320px] overflow-y-auto zw-scroll p-2 space-y-1">
          {chats.map((c) => {
            const label = c.type === 'saved' ? t(lang, 'savedMessages') : c.name;
            const active = selected.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggle(c.id)}
                className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl transition-colors ${
                  active ? 'bg-[#7961F2]/15' : 'hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={label}
                    src={c.avatarUrl}
                    size="sm"
                    seed={c.id}
                    icon={c.type === 'saved' ? <Bookmark className="w-4 h-4" /> : c.type === 'group' && !c.avatarUrl ? <UsersRound className="w-4 h-4" /> : undefined}
                  />
                  <span className="text-sm font-medium truncate">{label}</span>
                </div>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center border ${active ? 'bg-[#7961F2] border-[#7961F2] text-white' : 'border-slate-300 dark:border-white/20'}`}>
                  {active && <Check className="w-3 h-3" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-slate-200 dark:border-white/[0.08]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#101827]">
            {t(lang, 'cancel')}
          </button>
          <button
            type="button"
            disabled={selected.length === 0 || sending}
            onClick={submit}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#7961F2] disabled:opacity-50"
          >
            {t(lang, 'forward')} ({selected.length})
          </button>
        </div>
      </div>
    </div>
  );
}
