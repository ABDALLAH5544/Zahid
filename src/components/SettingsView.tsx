import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Globe,
  HardDrive,
  Lock,
  Moon,
  Palette,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Type,
  User,
  UserX,
  Volume2,
  Wifi,
} from 'lucide-react';
import { api } from '../lib/api';
import { ACCENT_COLORS, BUBBLE_PRESETS, t } from '../i18n/translations';
import type { BubblePreset, Language, Profile, StorageUsage, ThemeMode, UserSettings } from '../types';
import { formatFileSize } from '../utils/validation';
import { Avatar } from './BrandLogo';

interface SettingsViewProps {
  lang: Language;
  theme: ThemeMode;
  user: Profile;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onAccountDeleted: () => void;
}

type Tab = 'appearance' | 'account' | 'privacy' | 'notifications' | 'storage' | 'language';

function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-slate-50/90 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06] hover:border-[#7961F2]/40 transition-all text-start"
    >
      <div className="min-w-0">
        <div className="text-sm font-semibold text-slate-900 dark:text-white">{label}</div>
        {hint && <div className="text-[11.5px] text-slate-500 dark:text-[#8B98AF] mt-0.5">{hint}</div>}
      </div>
      <span
        className={`relative w-12 h-7 rounded-full shrink-0 transition-colors duration-200 ${
          checked ? 'bg-gradient-to-r from-[#7961F2] to-[#00A884]' : 'bg-slate-300 dark:bg-white/15'
        }`}
      >
        <span
          className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow-md transition-all duration-200 ${
            checked ? 'start-6' : 'start-1'
          }`}
        />
      </span>
    </button>
  );
}

export function SettingsView({
  lang,
  user,
  settings,
  onUpdateSettings,
  onAccountDeleted,
}: SettingsViewProps) {
  const [tab, setTab] = useState<Tab>('appearance');
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [delPass, setDelPass] = useState('');
  const [delErr, setDelErr] = useState('');
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [cacheMsg, setCacheMsg] = useState('');
  const [savedToast, setSavedToast] = useState('');
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  useEffect(() => {
    if (tab === 'privacy') {
      api.getBlocked().then((res) => setBlocked(res.blocked)).catch(() => undefined);
    } else if (tab === 'storage') {
      api.getStorageUsage().then(setUsage).catch(() => undefined);
    }
  }, [tab]);

  const flashSaved = (msg?: string) => {
    setSavedToast(msg ?? (lang === 'ar' ? 'تم حفظ الإعدادات' : 'Settings saved'));
    setTimeout(() => setSavedToast(''), 2000);
  };

  const applySetting = async (patch: Partial<UserSettings>, msg?: string) => {
    await onUpdateSettings(patch);
    flashSaved(msg);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    try {
      await api.changePassword(curPass, newPass);
      setCurPass('');
      setNewPass('');
      setPassMsg(t(lang, 'passwordUpdated'));
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelErr('');
    try {
      await api.deleteAccount(delPass);
      onAccountDeleted();
    } catch (err) {
      setDelErr(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    }
  };

  const handleRequestBrowserNotifs = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      await applySetting({ browserNotifications: true });
    }
  };

  const activePresetMeta =
    BUBBLE_PRESETS.find((b) => b.id === (settings.bubblePreset ?? 'classic')) ?? BUBBLE_PRESETS[0];

  const tabs: Array<{ id: Tab; icon: React.ComponentType<{ className?: string }>; label: string }> = [
    { id: 'appearance', icon: Palette, label: lang === 'ar' ? 'المظهر والفقاعات' : 'Appearance' },
    { id: 'account', icon: User, label: t(lang, 'settingsAccount') },
    { id: 'privacy', icon: Shield, label: t(lang, 'settingsPrivacy') },
    { id: 'notifications', icon: Bell, label: t(lang, 'settingsNotifications') },
    { id: 'storage', icon: HardDrive, label: t(lang, 'settingsStorage') },
    { id: 'language', icon: Globe, label: t(lang, 'settingsLanguage') },
  ];

  const totalBytes = Math.max(usage?.totalBytes ?? 0, 1);

  return (
    <div className="flex-1 min-w-0 max-w-full overflow-y-auto overflow-x-hidden zw-scroll bg-gradient-to-br from-[#F4F6FB] via-[#EEF2FF]/60 to-[#ECFEFF]/50 dark:from-[#070B14] dark:via-[#0B1120] dark:to-[#0A1622] pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto p-4 sm:p-7 space-y-6 animate-zw-fade">
        {/* Hero Profile Command Header */}
        <section className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#131C31] via-[#1B2242] to-[#0E2F2C] text-white border border-white/10 shadow-2xl">
          <div
            aria-hidden="true"
            className="absolute -top-16 -end-16 w-56 h-56 rounded-full bg-[#7961F2]/30 blur-3xl pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-16 -start-12 w-56 h-56 rounded-full bg-[#00A884]/25 blur-3xl pointer-events-none"
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="p-1 rounded-full bg-gradient-to-tr from-[#7961F2] via-[#4D8BFF] to-[#00A884] shrink-0">
                <Avatar name={user.displayName} src={user.avatarUrl} size="lg" seed={user.username} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                    {user.displayName}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#00A884]/25 text-[#6EE7B7] border border-[#00A884]/35">
                    <Sparkles className="w-3 h-3" />
                    {lang === 'ar' ? activePresetMeta.labelAr : activePresetMeta.labelEn}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 mt-0.5 truncate" dir="ltr">
                  @{user.username} · {t(lang, 'navSettings')}
                </p>
              </div>
            </div>

            {/* Quick Mode Controls */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => applySetting({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md transition-all active:scale-95"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-300" />
                    <span>{lang === 'ar' ? 'فاتح' : 'Light'}</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-indigo-300" />
                    <span>{lang === 'ar' ? 'داكن' : 'Dark'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => applySetting({ language: settings.language === 'ar' ? 'en' : 'ar' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md transition-all active:scale-95"
              >
                <Globe className="w-4 h-4 text-[#38BDF8]" />
                <span>{settings.language === 'ar' ? 'English' : 'العربية'}</span>
              </button>
            </div>
          </div>
          {savedToast && (
            <div className="relative z-10 mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-[11.5px] font-bold text-emerald-200 animate-zw-pop">
              <Check className="w-3.5 h-3.5" />
              <span>{savedToast}</span>
            </div>
          )}
        </section>

        <div className="grid md:grid-cols-[240px_1fr] gap-5 items-start">
          {/* Navigation Tabs */}
          <div className="flex md:flex-col gap-1.5 overflow-x-auto zw-no-scrollbar md:overflow-visible pb-1 md:pb-0 md:sticky md:top-6">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold whitespace-nowrap shrink-0 transition-all active:scale-[0.98] ${
                    active
                      ? 'bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white shadow-lg shadow-[#7961F2]/25'
                      : 'bg-white/85 dark:bg-[#111A2B]/85 text-slate-600 dark:text-[#CBD5E1] border border-slate-200/70 dark:border-white/[0.06] hover:bg-white dark:hover:bg-[#18243A]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Main Content Card */}
          <div className="rounded-3xl bg-white/90 dark:bg-[#111A2B]/90 backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.07] shadow-xl p-5 sm:p-7 space-y-6 min-w-0">
            {tab === 'appearance' && (
              <div className="space-y-7">
                {/* Live Interactive Chat Preview */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-extrabold flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#00A884]" />
                      <span>{t(lang, 'livePreview')}</span>
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-[#8B98AF]">
                      {lang === 'ar' ? activePresetMeta.labelAr : activePresetMeta.labelEn}
                    </span>
                  </div>

                  <div className="zw-doodle-dark rounded-3xl p-4 sm:p-5 space-y-3 border border-white/10 shadow-inner overflow-hidden">
                    {/* Incoming bubble preview */}
                    <div className="flex items-end gap-2">
                      <div className="max-w-[82%] px-3.5 py-2.5 rounded-2xl rounded-ss-sm bg-[#202C33] text-[#E9EDEF] border border-white/[0.06] shadow">
                        <p className={`${settings.fontSize === 'sm' ? 'text-[13px]' : settings.fontSize === 'lg' ? 'text-[16.5px]' : 'text-[14.5px]'} leading-relaxed`}>
                          {lang === 'ar' ? 'يا هلا! إيه رأيك في شكل الفقاعات الجديد؟ 😍' : 'Hey! How do you like the new bubble styles?'}
                        </p>
                        <div className="text-[10px] text-[#8696A0] text-end mt-1 tabular-nums">14:22</div>
                      </div>
                    </div>

                    {/* Outgoing bubble preview with active global preset */}
                    <div className="flex items-end justify-end">
                      <div
                        className={`max-w-[85%] px-4 py-2.5 transition-all zw-bubble-${settings.bubblePreset ?? 'classic'}`}
                        style={
                          settings.bubblePreset === 'classic' || settings.bubblePreset === 'rounded'
                            ? {
                                background: `linear-gradient(135deg, ${settings.accentColor}, #00A884)`,
                                color: '#fff',
                              }
                            : undefined
                        }
                      >
                        <p className={`${settings.fontSize === 'sm' ? 'text-[13px]' : settings.fontSize === 'lg' ? 'text-[16.5px]' : 'text-[14.5px]'} font-medium leading-relaxed`}>
                          {lang === 'ar'
                            ? 'تحفة بجد! والفقاعة بتتغير على كل رسايلي فوراً 🔥✨'
                            : 'Looks awesome! Changes all my messages instantly!'}
                        </p>
                        <div className="flex items-center justify-end gap-1 text-[10px] opacity-85 mt-1 tabular-nums">
                          <span>14:23</span>
                          <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 10 Awesome Bubble Shapes Grid */}
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-extrabold">{t(lang, 'bubbleShapesTitle')}</h3>
                    <p className="text-xs text-slate-500 dark:text-[#8B98AF] mt-0.5">
                      {lang === 'ar'
                        ? 'اضغط على أي شكل لتطبيقه فوراً على جميع رسائلك في كل المحادثات (أو عبر الضغط المطول على رسالتك داخل الشات).'
                        : 'Tap any style to apply it globally to all messages you send.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {BUBBLE_PRESETS.map((preset) => {
                      const active = (settings.bubblePreset ?? 'classic') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            applySetting(
                              { bubblePreset: preset.id as BubblePreset },
                              t(lang, 'bubbleUpdatedToast')
                            )
                          }
                          className={`group text-start p-3 rounded-2xl border transition-all duration-200 active:scale-95 ${
                            active
                              ? 'border-[#00A884] bg-[#00A884]/10 dark:bg-[#00A884]/15 ring-2 ring-[#00A884]/35 shadow-md'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#0C1423] hover:border-[#7961F2]/50'
                          }`}
                        >
                          <div
                            className={`px-2.5 py-2 text-[10.5px] font-bold text-white mb-2.5 truncate zw-bubble-${preset.id}`}
                            style={{ background: preset.swatch }}
                          >
                            {lang === 'ar' ? 'أهلاً ✨' : 'Hi ✨'}
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate text-slate-900 dark:text-white">
                              {lang === 'ar' ? preset.labelAr : preset.labelEn}
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-[#00A884] shrink-0" />}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-[#8B98AF] truncate mt-0.5">
                            {lang === 'ar' ? preset.descAr : preset.descEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme Mode & Accent & Font Size */}
                <div className="grid sm:grid-cols-2 gap-5 pt-4 border-t border-slate-200/70 dark:border-white/[0.06]">
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Moon className="w-4 h-4 text-[#7961F2]" />
                      <span>{lang === 'ar' ? 'وضع الإضاءة' : 'Display Mode'}</span>
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => applySetting({ theme: 'dark' })}
                        className={`flex flex-col items-center gap-2 py-4 rounded-2xl border text-xs font-bold transition-all active:scale-95 ${
                          settings.theme === 'dark'
                            ? 'border-[#7961F2] bg-[#7961F2]/15 text-[#7961F2] dark:text-[#A78BFA] shadow-sm'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1423]'
                        }`}
                      >
                        <Moon className="w-5 h-5" />
                        <span>{t(lang, 'themeDark')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applySetting({ theme: 'light' })}
                        className={`flex flex-col items-center gap-2 py-4 rounded-2xl border text-xs font-bold transition-all active:scale-95 ${
                          settings.theme === 'light'
                            ? 'border-[#7961F2] bg-[#7961F2]/15 text-[#7961F2] shadow-sm'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1423]'
                        }`}
                      >
                        <Sun className="w-5 h-5" />
                        <span>{t(lang, 'themeLight')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Type className="w-4 h-4 text-[#00A884]" />
                      <span>{t(lang, 'fontSize')}</span>
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      {([['sm', 'sizeSm'], ['md', 'sizeMd'], ['lg', 'sizeLg']] as const).map(([v, k]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => applySetting({ fontSize: v })}
                          className={`py-4 rounded-2xl border text-xs font-bold transition-all active:scale-95 ${
                            settings.fontSize === v
                              ? 'border-[#00A884] bg-[#00A884] text-white shadow-sm'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1423]'
                          }`}
                        >
                          {t(lang, k)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Accent Color Swatches */}
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold">{t(lang, 'accentColor')}</h3>
                  <div className="flex flex-wrap gap-3">
                    {ACCENT_COLORS.map((c) => {
                      const active = settings.accentColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => applySetting({ accentColor: c })}
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all active:scale-90 ${
                            active ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#111A2B] ring-white scale-110 shadow-lg' : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={c}
                        >
                          {active && <Check className="w-4 h-4 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06]">
                  <Avatar name={user.displayName} src={user.avatarUrl} size="md" seed={user.username} />
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold truncate">{user.displayName}</h2>
                    <p className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">
                      @{user.username}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handlePasswordChange}
                  className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06] space-y-3"
                >
                  <h3 className="text-sm font-extrabold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#7961F2]" />
                    <span>{t(lang, 'changePassword')}</span>
                  </h3>
                  <input
                    type="password"
                    required
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder={t(lang, 'currentPassword')}
                    dir="ltr"
                    className="w-full px-4 py-3 rounded-2xl text-sm bg-white dark:bg-[#141E30] border border-slate-200 dark:border-white/10 focus:border-[#7961F2] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder={t(lang, 'newPassword')}
                    dir="ltr"
                    className="w-full px-4 py-3 rounded-2xl text-sm bg-white dark:bg-[#141E30] border border-slate-200 dark:border-white/10 focus:border-[#7961F2] focus:outline-none"
                  />
                  {passMsg && <p className="text-xs font-semibold text-emerald-500">{passMsg}</p>}
                  {passErr && <p className="text-xs font-semibold text-rose-500">{passErr}</p>}
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-2xl text-xs font-bold bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white shadow-md hover:opacity-95 active:scale-95 transition-all"
                  >
                    {t(lang, 'save')}
                  </button>
                </form>

                <form
                  onSubmit={handleDeleteAccount}
                  className="p-4 sm:p-5 rounded-2xl bg-rose-500/[0.06] border border-rose-500/25 space-y-3"
                >
                  <h3 className="text-sm font-extrabold text-rose-500 flex items-center gap-2">
                    <Trash2 className="w-4 h-4" />
                    <span>{t(lang, 'deleteAccount')}</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-[#CBD5E1]">{t(lang, 'deleteAccountWarn')}</p>
                  <input
                    type="password"
                    required
                    value={delPass}
                    onChange={(e) => setDelPass(e.target.value)}
                    placeholder={t(lang, 'password')}
                    dir="ltr"
                    className="w-full px-4 py-3 rounded-2xl text-sm bg-white dark:bg-[#141E30] border border-rose-500/25 focus:border-rose-500 focus:outline-none"
                  />
                  {delErr && <p className="text-xs font-semibold text-rose-500">{delErr}</p>}
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-2xl text-xs font-bold bg-rose-500 hover:bg-rose-600 text-white active:scale-95 transition-all"
                  >
                    {t(lang, 'deleteAccount')}
                  </button>
                </form>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-5">
                <div className="p-3.5 rounded-2xl bg-[#00A884]/10 border border-[#00A884]/25 text-xs font-medium text-[#008069] dark:text-[#6EE7B7] flex items-center gap-2.5">
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'privacyModeNote')}</span>
                </div>

                <div className="space-y-2.5">
                  {(
                    [
                      ['lastSeenVisibility', t(lang, 'lastSeenVisibility')],
                      ['onlineVisibility', t(lang, 'onlineVisibility')],
                      ['profileVisibility', t(lang, 'profileVisibility')],
                    ] as const
                  ).map(([field, label]) => (
                    <div
                      key={field}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-slate-50/90 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06]"
                    >
                      <span className="text-sm font-semibold">{label}</span>
                      <select
                        value={settings[field]}
                        onChange={(e) =>
                          applySetting({
                            [field]: e.target.value as 'everyone' | 'contacts' | 'nobody',
                          })
                        }
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#141E30] border border-slate-200 dark:border-white/10 focus:outline-none focus:border-[#7961F2]"
                      >
                        <option value="everyone">{t(lang, 'everyone')}</option>
                        <option value="contacts">{t(lang, 'contactsOnly')}</option>
                        <option value="nobody">{t(lang, 'nobody')}</option>
                      </select>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.06] space-y-3">
                  <h3 className="text-sm font-extrabold flex items-center gap-2">
                    <UserX className="w-4 h-4 text-rose-400" />
                    <span>{t(lang, 'blockedUsers')}</span>
                  </h3>
                  {blocked.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#8B98AF] p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1626] text-center">
                      {t(lang, 'noBlockedUsers')}
                    </p>
                  ) : (
                    blocked.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={b.displayName} src={b.avatarUrl} size="xs" seed={b.username} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{b.displayName}</div>
                            <div className="text-[11px] text-slate-500 truncate" dir="ltr">@{b.username}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.unblockUser(b.id);
                            setBlocked((prev) => prev.filter((x) => x.id !== b.id));
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#7961F2]/15 text-[#7961F2] hover:bg-[#7961F2] hover:text-white transition-colors shrink-0"
                        >
                          {t(lang, 'unblockUser')}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-3">
                <ToggleSwitch
                  checked={Boolean(settings.messageAlerts)}
                  onChange={(v) => applySetting({ messageAlerts: v })}
                  label={t(lang, 'messageAlerts')}
                  hint={lang === 'ar' ? 'تنبيه فوري داخل التطبيق عند وصول رسالة جديدة' : 'Show live banner for incoming messages'}
                />
                <ToggleSwitch
                  checked={Boolean(settings.groupAlerts)}
                  onChange={(v) => applySetting({ groupAlerts: v })}
                  label={t(lang, 'groupAlerts')}
                />
                <ToggleSwitch
                  checked={Boolean(settings.soundEnabled)}
                  onChange={(v) => applySetting({ soundEnabled: v })}
                  label={t(lang, 'soundAlerts')}
                  hint={lang === 'ar' ? 'تشغيل صوت خفيف عند الإرسال والاستقبال' : 'Play a gentle sound for new alerts'}
                />
                <ToggleSwitch
                  checked={Boolean(settings.showLockPreview)}
                  onChange={(v) => applySetting({ showLockPreview: v })}
                  label={t(lang, 'lockPreview')}
                />

                <div className="pt-3 flex items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-[#7961F2]/12 to-[#00A884]/12 border border-[#7961F2]/25">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Volume2 className="w-5 h-5 text-[#7961F2] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {notifPerm === 'granted' ? t(lang, 'browserNotifsEnabled') : t(lang, 'enableBrowserNotifs')}
                      </div>
                    </div>
                  </div>
                  {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                    <button
                      type="button"
                      onClick={handleRequestBrowserNotifs}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7961F2] text-white shrink-0"
                    >
                      {lang === 'ar' ? 'تفعيل' : 'Enable'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {tab === 'storage' && (
              <div className="space-y-5">
                <div className="p-5 rounded-2xl bg-gradient-to-r from-[#131C31] to-[#172D2B] text-white border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Wifi className="w-3.5 h-3.5 text-[#00A884]" />
                      {t(lang, 'storageUsed')}
                    </span>
                    <span className="text-xs text-[#6EE7B7] tabular-nums">
                      {usage?.totalCount ?? 0} {lang === 'ar' ? 'ملف' : 'items'}
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold tabular-nums">
                    {formatFileSize(usage?.totalBytes ?? 0)}
                  </p>
                  {/* Segmented breakdown bar */}
                  <div className="h-2.5 rounded-full bg-white/10 overflow-hidden flex">
                    <div
                      className="bg-[#7961F2] h-full"
                      style={{ width: `${Math.round(((usage?.images ?? 0) / totalBytes) * 100)}%` }}
                    />
                    <div
                      className="bg-[#38BDF8] h-full"
                      style={{ width: `${Math.round(((usage?.videos ?? 0) / totalBytes) * 100)}%` }}
                    />
                    <div
                      className="bg-[#10B981] h-full"
                      style={{ width: `${Math.round(((usage?.audio ?? 0) / totalBytes) * 100)}%` }}
                    />
                    <div
                      className="bg-[#F59E0B] h-full"
                      style={{ width: `${Math.round(((usage?.files ?? 0) / totalBytes) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {(
                    [
                      ['#7961F2', t(lang, 'images'), usage?.images ?? 0],
                      ['#38BDF8', t(lang, 'videos'), usage?.videos ?? 0],
                      ['#10B981', t(lang, 'audio'), usage?.audio ?? 0],
                      ['#F59E0B', t(lang, 'files'), usage?.files ?? 0],
                    ] as const
                  ).map(([color, label, bytes]) => (
                    <div
                      key={label}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1626] border border-slate-200/70 dark:border-white/[0.06]"
                    >
                      <div className="flex items-center gap-1.5 text-slate-500 dark:text-[#8B98AF]">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                        <span>{label}</span>
                      </div>
                      <div className="font-extrabold text-sm mt-1.5 tabular-nums">{formatFileSize(bytes)}</div>
                    </div>
                  ))}
                </div>

                <ToggleSwitch
                  checked={settings.autoDownloadMedia}
                  onChange={(v) => applySetting({ autoDownloadMedia: v })}
                  label={t(lang, 'autoDownload')}
                />

                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setCacheMsg(t(lang, 'cacheCleared'));
                      setTimeout(() => setCacheMsg(''), 2200);
                    }}
                    className="px-4 py-2.5 rounded-2xl text-xs font-bold bg-slate-100 dark:bg-[#0E1626] border border-slate-200 dark:border-white/10 hover:border-[#7961F2] transition-all"
                  >
                    {t(lang, 'clearCache')}
                  </button>
                  {cacheMsg && <span className="text-xs font-bold text-emerald-500">{cacheMsg}</span>}
                </div>
              </div>
            )}

            {tab === 'language' && (
              <div className="space-y-4">
                <h3 className="text-sm font-extrabold">{t(lang, 'languageLabel')}</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => applySetting({ language: 'ar' })}
                    className={`p-5 rounded-2xl text-start border transition-all active:scale-[0.98] ${
                      settings.language === 'ar'
                        ? 'border-[#00A884] bg-[#00A884]/12 ring-2 ring-[#00A884]/30'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1626]'
                    }`}
                  >
                    <div className="text-lg font-extrabold">العربية</div>
                    <div className="text-xs text-slate-500 dark:text-[#8B98AF] mt-1">
                      اتجاه من اليمين إلى اليسار (RTL)
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => applySetting({ language: 'en' })}
                    className={`p-5 rounded-2xl text-start border transition-all active:scale-[0.98] ${
                      settings.language === 'en'
                        ? 'border-[#00A884] bg-[#00A884]/12 ring-2 ring-[#00A884]/30'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1626]'
                    }`}
                  >
                    <div className="text-lg font-extrabold">English</div>
                    <div className="text-xs text-slate-500 dark:text-[#8B98AF] mt-1">
                      Left-to-right layout (LTR)
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
