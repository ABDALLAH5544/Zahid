import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { Language } from '../types';

export function ReportModal({
  lang,
  target,
  onClose,
}: {
  lang: Language;
  target: { targetUserId?: string; targetChatId?: string; targetMessageId?: string };
  onClose: () => void;
}) {
  const [reason, setReason] = useState('Spam or abuse');
  const [details, setDetails] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.submitReport({ ...target, reason, details });
      setSent(true);
      setTimeout(onClose, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 shadow-2xl p-5 space-y-4 animate-zw-pop">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-500" />
            <span>{t(lang, 'reportTitle')}</span>
          </h3>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        {sent ? (
          <p className="py-6 text-center text-sm font-medium text-emerald-500">{t(lang, 'reportSent')}</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium">{t(lang, 'reportReason')}</span>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#101827] text-sm"
              >
                <option value="Spam or abuse">{lang === 'ar' ? 'إزعاج أو إساءة' : 'Spam or abuse'}</option>
                <option value="Harassment">{lang === 'ar' ? 'مضايقة' : 'Harassment'}</option>
                <option value="Impersonation">{lang === 'ar' ? 'انتحال شخصية' : 'Impersonation'}</option>
                <option value="Illegal content">{lang === 'ar' ? 'محتوى مخالف' : 'Illegal content'}</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">{t(lang, 'reportDetails')}</span>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#101827] text-sm resize-none"
              />
            </label>
            {error && <p className="text-xs text-rose-500">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs bg-slate-100 dark:bg-[#101827]">
                {t(lang, 'cancel')}
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-white">
                {t(lang, 'submitReport')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
