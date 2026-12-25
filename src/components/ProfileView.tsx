import React, { useState } from 'react';
import { Loader2, LogOut, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { ACCENT_COLORS, t } from '../i18n/translations';
import type { Language, Profile } from '../types';
import { Avatar } from './BrandLogo';

interface ProfileViewProps {
  lang: Language;
  user: Profile;
  onUpdated: (user: Profile) => void;
  onLogout: () => void;
}

export function ProfileView({ lang, user, onUpdated, onLogout }: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [profileTheme, setProfileTheme] = useState(user.profileTheme || '#7961F2');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await api.uploadMedia(file, { bucket: 'avatars' });
      const res = await api.updateProfile({ avatarMediaId: up.id, avatarUrl: up.url });
      onUpdated(res.user);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await api.updateProfile({ displayName: displayName.trim() || user.displayName, bio, profileTheme });
      onUpdated(res.user);
      setSavedMsg(t(lang, 'profileSaved'));
      setTimeout(() => setSavedMsg(''), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto zw-scroll p-4 sm:p-8 pb-24 md:pb-8 bg-[#F4F6FB] dark:bg-[#090D18]">
      <div className="max-w-xl mx-auto space-y-6 animate-zw-fade">
        <h1 className="text-2xl font-bold tracking-tight">{t(lang, 'navProfile')}</h1>

        <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/[0.06]">
          <div className="h-24 w-full" style={{ background: `linear-gradient(135deg, ${profileTheme}, #4D8BFF)` }} />
          <div className="px-6 pb-6">
            <div className="-mt-10 flex items-end justify-between gap-4 mb-5">
              <div className="relative rounded-full ring-4 ring-white dark:ring-[#151F30]">
                <Avatar name={user.displayName} src={user.avatarUrl} size="xl" seed={user.username} />
                <label className="absolute bottom-0 end-0 w-8 h-8 rounded-full bg-[#7961F2] text-white flex items-center justify-center cursor-pointer shadow-lg">
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleAvatar} />
                </label>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-500 bg-rose-500/10 hover:bg-rose-500/20"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'logout')}</span>
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">
                @{user.username} · {t(lang, 'memberSince')} {new Date(user.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
              </div>

              <label className="block space-y-1.5 text-xs font-medium">
                <span>{t(lang, 'displayName')}</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-[#101827]"
                />
              </label>

              <label className="block space-y-1.5 text-xs font-medium">
                <span>{t(lang, 'biography')}</span>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-[#101827] resize-none"
                />
              </label>

              <div className="space-y-2">
                <span className="text-xs font-medium">{t(lang, 'accentColor')}</span>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setProfileTheme(c)}
                      className={`w-8 h-8 rounded-full border-2 ${profileTheme === c ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#7961F2] to-[#4D8BFF]"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t(lang, 'save')}</span>
                </button>
                {savedMsg && <span className="text-xs text-emerald-500">{savedMsg}</span>}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
