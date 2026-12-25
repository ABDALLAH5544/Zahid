import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Globe, Loader2, Lock, Moon, ShieldCheck, Sun, Upload, User } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../i18n/translations';
import type { Language, Profile, ThemeMode, UserSettings } from '../types';
import { evaluatePasswordStrength, validateUsername } from '../utils/validation';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  lang: Language;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (user: Profile, settings: UserSettings) => void;
}

export function AuthScreen({ lang, theme, onToggleLang, onToggleTheme, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const strength = evaluatePasswordStrength(password);

  useEffect(() => {
    if (mode !== 'register') {
      setUsernameStatus('idle');
      return;
    }
    const clean = username.trim().replace(/^@/, '');
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    const v = validateUsername(clean);
    if (!v.valid) {
      setUsernameStatus('invalid');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await api.checkUsername(clean);
        if (!cancelled) {
          setUsernameStatus(res.valid ? (res.available ? 'available' : 'taken') : 'invalid');
        }
      } catch {
        if (!cancelled) setUsernameStatus('idle');
      }
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, mode]);

  const handleAvatarPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(t(lang, 'errorGeneric'));
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => setAvatarPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = username.trim().replace(/^@/, '');

    if (mode === 'register') {
      const check = validateUsername(cleanUser);
      if (!check.valid) {
        setError(t(lang, 'usernameInvalid'));
        return;
      }
      if (!displayName.trim()) {
        setError(t(lang, 'displayNamePlaceholder'));
        return;
      }
      if (password.length < 8) {
        setError(t(lang, 'passwordMin'));
        return;
      }
      if (password !== confirmPassword) {
        setError(t(lang, 'passwordMismatch'));
        return;
      }
      if (usernameStatus === 'taken') {
        setError(t(lang, 'usernameTaken'));
        return;
      }
    } else if (!cleanUser || !password) {
      setError(t(lang, 'errorGeneric'));
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({
          username: cleanUser,
          displayName: displayName.trim(),
          password,
          language: lang,
        });
        let user = res.user;
        if (avatarFile) {
          try {
            const uploaded = await api.uploadMedia(avatarFile, { bucket: 'avatars' });
            const updated = await api.updateProfile({ avatarMediaId: uploaded.id, avatarUrl: uploaded.url });
            user = updated.user;
          } catch {
            // proceed even if optional avatar upload fails
          }
        }
        onAuthenticated(user, res.settings);
      } else {
        const res = await api.login({ username: cleanUser, password });
        onAuthenticated(res.user, res.settings);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6FB] dark:bg-[#090D18] text-slate-900 dark:text-[#EDF1FB]">
      {/* Visual side panel (desktop) */}
      <div className="hidden lg:flex lg:w-[48%] relative overflow-hidden bg-[#090D18] border-e border-white/10">
        <img
          src="/src/assets/images/auth_backdrop_glass_1798234886290.jpg"
          alt="zahıdwats"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#090D18]/75 via-transparent to-[#090D18]/90" />
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center justify-between">
            <span dir="ltr" className="inline-flex items-center gap-2.5 drop-shadow">
              <BrandLogo size={38} showWordmark={false} />
              <span className="text-xl font-bold tracking-tight text-white">
                zahıd<span className="text-[#C4B5FD]">wats</span>
              </span>
            </span>
          </div>
          <div className="max-w-md space-y-5">
            <h1 className="text-4xl font-bold leading-tight text-white whitespace-pre-line [text-wrap:balance]">
              {t(lang, 'authHeadline')}
            </h1>
            <p className="text-[15px] leading-relaxed text-[#CBD5E1]/85">
              {t(lang, 'authSub')}
            </p>
            <div className="pt-2 flex items-center gap-2 text-xs text-[#94A3B8]">
              <ShieldCheck className="w-4 h-4 text-[#7961F2] shrink-0" />
              <span>{t(lang, 'privacyModeNote')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex-1 flex flex-col min-h-screen">
        <header className="flex items-center justify-between px-6 py-4">
          <div className="lg:hidden">
            <BrandLogo size={32} />
          </div>
          <div className="hidden lg:block text-xs text-slate-500 dark:text-[#8B98AF]">
            {t(lang, 'tagline')}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#EDF1FB] hover:border-[#7961F2]/60 transition-colors min-h-[40px]"
              aria-label="Switch language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#EDF1FB] hover:border-[#7961F2]/60 transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-8">
          <div className="w-full max-w-[420px] space-y-6 animate-zw-fade">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight">
                {mode === 'login' ? t(lang, 'signIn') : t(lang, 'createAccount')}
              </h2>
              <p className="text-sm text-slate-500 dark:text-[#8B98AF]">
                {t(lang, 'tagline')}
              </p>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#101827] border border-slate-200 dark:border-white/5">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#151F30] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AF] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(lang, 'signIn')}
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); }}
                className={`py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#151F30] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AF] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(lang, 'createAccount')}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full overflow-hidden bg-slate-200 dark:bg-[#151F30] border border-slate-300 dark:border-white/10 flex items-center justify-center shrink-0">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar preview" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-6 h-6 text-slate-400 dark:text-[#8B98AF]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 hover:border-[#7961F2] cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 text-[#7961F2]" />
                      <span>{t(lang, 'uploadPhoto')}</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleAvatarPick} />
                    </label>
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#8B98AF]">{t(lang, 'avatarOptional')}</p>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-username" className="block text-xs font-medium text-slate-600 dark:text-[#CBD5E1]">
                  {t(lang, 'username')}
                </label>
                <div className="relative" dir="ltr">
                  <span className="absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400 dark:text-[#8B98AF] pointer-events-none">
                    @
                  </span>
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="off"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="ahmad_dev"
                    dir="ltr"
                    className="w-full pl-8 pr-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#101827] border border-slate-300 dark:border-white/10 focus:outline-none focus:border-[#7961F2] focus:ring-2 focus:ring-[#7961F2]/20 transition-colors"
                    required
                  />
                </div>
                {mode === 'register' && usernameStatus !== 'idle' && (
                  <p
                    className={`text-xs ${
                      usernameStatus === 'available'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : usernameStatus === 'checking'
                          ? 'text-slate-500 dark:text-[#8B98AF]'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {usernameStatus === 'checking'
                      ? '...'
                      : usernameStatus === 'available'
                        ? t(lang, 'usernameAvailable')
                        : usernameStatus === 'taken'
                          ? t(lang, 'usernameTaken')
                          : t(lang, 'usernameInvalid')}
                  </p>
                )}
              </div>

              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-display" className="block text-xs font-medium text-slate-600 dark:text-[#CBD5E1]">
                    {t(lang, 'displayName')}
                  </label>
                  <input
                    id="auth-display"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t(lang, 'displayNamePlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#101827] border border-slate-300 dark:border-white/10 focus:outline-none focus:border-[#7961F2] focus:ring-2 focus:ring-[#7961F2]/20 transition-colors"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-600 dark:text-[#CBD5E1]">
                  {t(lang, 'password')}
                </label>
                <div className="relative" dir="ltr">
                  <input
                    id="auth-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl text-sm bg-white dark:bg-[#101827] border border-slate-300 dark:border-white/10 focus:outline-none focus:border-[#7961F2] focus:ring-2 focus:ring-[#7961F2]/20 transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute inset-y-0 right-2 flex items-center justify-center w-8 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'register' && password.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className={`rounded-full transition-colors ${
                            idx <= strength.score
                              ? strength.level === 'weak'
                                ? 'bg-rose-500'
                                : strength.level === 'fair'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              : 'bg-slate-200 dark:bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#8B98AF]">
                      {strength.level === 'weak'
                        ? t(lang, 'passwordWeak')
                        : strength.level === 'fair'
                          ? t(lang, 'passwordFair')
                          : t(lang, 'passwordStrong')}
                    </p>
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-confirm" className="block text-xs font-medium text-slate-600 dark:text-[#CBD5E1]">
                    {t(lang, 'confirmPassword')}
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="off"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#101827] border border-slate-300 dark:border-white/10 focus:outline-none focus:border-[#7961F2] focus:ring-2 focus:ring-[#7961F2]/20 transition-colors"
                    required
                  />
                </div>
              )}

              {error && (
                <div role="alert" className="px-3.5 py-2.5 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 min-h-[44px]"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'login' ? t(lang, 'signIn') : t(lang, 'createAccount')}</span>
              </button>
            </form>

            <div className="text-center">
              <button
                type="button"
                onClick={() => { setMode((m) => (m === 'login' ? 'register' : 'login')); setError(''); }}
                className="text-xs font-medium text-[#7961F2] hover:underline"
              >
                {mode === 'login' ? t(lang, 'switchToRegister') : t(lang, 'switchToLogin')}
              </button>
            </div>

            <div className="flex items-start gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10 text-xs leading-relaxed text-slate-500 dark:text-[#8B98AF]">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#7961F2]" />
              <p>{t(lang, 'sessionNotice')}</p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
