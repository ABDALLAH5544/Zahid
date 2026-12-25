import React, { useState } from 'react';
import { Check, Loader2, Palette, RotateCcw, Upload, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import {
  BUILTIN_WALLPAPERS,
  CHAT_THEMES,
  GRADIENT_WALLPAPERS,
  SOLID_WALLPAPERS,
  t,
  type ChatThemePreset,
} from '../i18n/translations';
import type { ChatSettings, Language } from '../types';
import { isHexLight } from './MessageBubble';

interface ChatCustomizationDrawerProps {
  lang: Language;
  chatId: string;
  initial: ChatSettings;
  onApply: (settings: ChatSettings) => void;
  onClose: () => void;
}

const DEFAULT_DRAFT: ChatSettings = {
  wallpaperType: 'default',
  wallpaperValue: '',
  wallpaperBrightness: 100,
  outgoingColor: '#005C4B',
  incomingColor: '#202C33',
  bubbleStyle: 'classic',
  bubbleRadius: 16,
  bubbleOpacity: 100,
  useGradient: false,
  fontSize: 'md',
  chatSpacing: 'comfortable',
  applyForAll: true,
};

export function ChatCustomizationDrawer({
  lang,
  chatId,
  initial,
  onApply,
  onClose,
}: ChatCustomizationDrawerProps) {
  const [draft, setDraft] = useState<ChatSettings>({ ...initial });
  const [customMediaId, setCustomMediaId] = useState<string | null>(initial.wallpaperMediaId ?? null);
  const [applyForAll, setApplyForAll] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');

  const applyPreset = (preset: ChatThemePreset) => {
    setCustomMediaId(null);
    setDraft((d) => ({
      ...d,
      wallpaperType: preset.wallpaperType,
      wallpaperValue: preset.wallpaperValue,
      wallpaperMediaId: null,
      wallpaperBrightness: preset.wallpaperBrightness,
      outgoingColor: preset.outgoingColor,
      incomingColor: preset.incomingColor,
      bubbleStyle: preset.bubbleStyle,
      bubbleRadius: preset.bubbleRadius,
      useGradient: preset.useGradient,
    }));
  };

  const handleUploadWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await api.uploadMedia(file, { bucket: 'wallpapers', chatId });
      setCustomMediaId(up.id);
      setDraft((d) => ({
        ...d,
        wallpaperType: 'custom',
        wallpaperValue: up.url,
        wallpaperMediaId: up.id,
      }));
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const valueToPersist =
        draft.wallpaperType === 'custom' && customMediaId ? customMediaId : draft.wallpaperValue;
      const res = await api.updateChatSettings(chatId, {
        wallpaperType: draft.wallpaperType,
        wallpaperValue: valueToPersist,
        wallpaperMediaId: draft.wallpaperType === 'custom' ? customMediaId : null,
        wallpaperBrightness: draft.wallpaperBrightness,
        outgoingColor: draft.outgoingColor,
        incomingColor: draft.incomingColor,
        bubbleStyle: draft.bubbleStyle,
        bubbleRadius: draft.bubbleRadius,
        bubbleOpacity: draft.bubbleOpacity,
        useGradient: draft.useGradient,
        fontSize: draft.fontSize,
        chatSpacing: draft.chatSpacing,
        applyForAll,
      });
      onApply(res.settings);
      setNotice(t(lang, 'customizationSaved'));
      setTimeout(() => setNotice(''), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const res = await api.updateChatSettings(chatId, {
        resetCustomization: true,
        applyForAll,
      });
      setDraft({ ...DEFAULT_DRAFT });
      setCustomMediaId(null);
      onApply(res.settings);
      setNotice(t(lang, 'customizationSaved'));
      setTimeout(() => setNotice(''), 2000);
    } finally {
      setSaving(false);
    }
  };

  const isLightDefault =
    draft.wallpaperType === 'solid' && isHexLight(draft.wallpaperValue || '#0B141A');

  const previewBgClass =
    draft.wallpaperType === 'default'
      ? 'zw-doodle-dark'
      : isLightDefault
        ? 'zw-doodle-light'
        : '';

  const previewBgStyle: React.CSSProperties =
    draft.wallpaperType === 'solid'
      ? isLightDefault
        ? {}
        : { backgroundColor: draft.wallpaperValue || '#0B141A' }
      : draft.wallpaperType === 'gradient'
        ? { background: draft.wallpaperValue }
        : draft.wallpaperType === 'builtin' || draft.wallpaperType === 'custom'
          ? {
              backgroundImage: `url(${draft.wallpaperValue})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : {};

  const previewRadius =
    draft.bubbleStyle === 'sharp' ? 6 : draft.bubbleStyle === 'pill' ? 22 : draft.bubbleRadius;
  const previewFontSize =
    draft.fontSize === 'sm' ? 'text-xs' : draft.fontSize === 'lg' ? 'text-[15px]' : 'text-[13px]';
  const inIsLight = isHexLight(draft.incomingColor);
  const outIsLight = !draft.useGradient && isHexLight(draft.outgoingColor);

  return (
    <aside className="fixed inset-y-0 end-0 z-40 w-full max-w-[380px] flex flex-col bg-white dark:bg-[#101827] border-s border-slate-200 dark:border-white/10 shadow-2xl animate-zw-fade">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#00A884]" />
          <span>{t(lang, 'customizeChat')}</span>
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white"
          aria-label={t(lang, 'close')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto zw-scroll p-4 space-y-5">
        {/* Live Preview */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-[#8B98AF]">
            {t(lang, 'livePreview')}
          </p>
          <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 h-[142px]">
            <div
              className={`absolute inset-0 transition-all ${previewBgClass}`}
              style={{ ...previewBgStyle, filter: `brightness(${draft.wallpaperBrightness}%)` }}
            />
            <div className="relative z-10 h-full flex flex-col justify-center gap-2.5 p-3">
              <div
                className={`self-start max-w-[82%] px-3 py-1.5 shadow-sm ${previewFontSize} ${
                  inIsLight ? 'text-[#111B21]' : 'text-[#E9EDEF] border border-white/10'
                }`}
                style={{
                  backgroundColor: draft.incomingColor,
                  opacity: draft.bubbleOpacity / 100,
                  borderRadius: `${previewRadius}px`,
                }}
              >
                {t(lang, 'previewIncoming')}
              </div>
              <div
                className={`self-end max-w-[82%] px-3 py-1.5 shadow-sm ${previewFontSize} ${
                  outIsLight ? 'text-[#111B21]' : 'text-white'
                }`}
                style={{
                  background: draft.useGradient
                    ? `linear-gradient(135deg, ${draft.outgoingColor}, #4D8BFF)`
                    : draft.outgoingColor,
                  opacity: draft.bubbleOpacity / 100,
                  borderRadius: `${previewRadius}px`,
                }}
              >
                {t(lang, 'previewOutgoing')}
              </div>
            </div>
          </div>
        </div>

        {/* Apply for everyone toggle */}
        <label className="flex items-start gap-3 p-3 rounded-2xl bg-[#00A884]/10 border border-[#00A884]/25 cursor-pointer">
          <input
            type="checkbox"
            checked={applyForAll}
            onChange={(e) => setApplyForAll(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#00A884] shrink-0"
          />
          <div className="space-y-0.5 text-xs">
            <div className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-[#EDF1FB]">
              <Users className="w-3.5 h-3.5 text-[#00A884]" />
              <span>{t(lang, 'applyForAllLabel')}</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-[#94A3B8]">
              {t(lang, 'applyForAllHint')}
            </p>
          </div>
        </label>

        {/* One-Click Curated Themes */}
        <div className="space-y-2">
          <p className="text-xs font-semibold">{t(lang, 'readyThemes')}</p>
          <div className="grid grid-cols-2 gap-2">
            {CHAT_THEMES.map((preset) => {
              const active =
                draft.wallpaperType === preset.wallpaperType &&
                draft.wallpaperValue === preset.wallpaperValue &&
                draft.outgoingColor.toLowerCase() === preset.outgoingColor.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`relative flex items-center gap-2.5 p-2 rounded-xl border text-start transition-all ${
                    active
                      ? 'border-[#00A884] bg-[#00A884]/10'
                      : 'border-slate-200 dark:border-white/10 hover:border-[#00A884]/50 bg-slate-50 dark:bg-[#151F30]'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-lg shrink-0 border border-white/20 shadow-inner"
                    style={{ background: preset.swatch }}
                  />
                  <span className="text-xs font-semibold truncate flex-1">
                    {lang === 'ar' ? preset.labelAr : preset.labelEn}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-[#00A884] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Built-in Wallpapers */}
        <div className="space-y-2">
          <p className="text-xs font-semibold">{t(lang, 'wallpaperBuiltIn')}</p>
          <div className="grid grid-cols-3 gap-2">
            {BUILTIN_WALLPAPERS.map((wp) => {
              const selected =
                draft.wallpaperType === 'builtin' && draft.wallpaperValue === wp.url;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({ ...d, wallpaperType: 'builtin', wallpaperValue: wp.url }))
                  }
                  className={`relative rounded-xl overflow-hidden h-16 border-2 transition-all ${
                    selected ? 'border-[#00A884]' : 'border-transparent hover:border-white/30'
                  }`}
                >
                  <img src={wp.url} alt={wp.labelEn} className="w-full h-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 text-[9px] text-white bg-black/55 py-0.5 truncate px-1">
                    {lang === 'ar' ? wp.labelAr : wp.labelEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Solid & Gradient */}
        <div className="space-y-2">
          <p className="text-xs font-semibold">{t(lang, 'wallpaperSolid')}</p>
          <div className="flex flex-wrap gap-2">
            {SOLID_WALLPAPERS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() =>
                  setDraft((d) => ({ ...d, wallpaperType: 'solid', wallpaperValue: color }))
                }
                className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${
                  draft.wallpaperType === 'solid' && draft.wallpaperValue === color
                    ? 'border-[#00A884] scale-110'
                    : 'border-white/20'
                }`}
                style={{ backgroundColor: color }}
                aria-label={color}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold">{t(lang, 'wallpaperGradient')}</p>
          <div className="grid grid-cols-5 gap-2">
            {GRADIENT_WALLPAPERS.map((grad, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setDraft((d) => ({ ...d, wallpaperType: 'gradient', wallpaperValue: grad }))
                }
                className={`h-9 rounded-lg border-2 ${
                  draft.wallpaperType === 'gradient' && draft.wallpaperValue === grad
                    ? 'border-[#00A884]'
                    : 'border-white/15'
                }`}
                style={{ background: grad }}
                aria-label={`Gradient ${idx + 1}`}
              />
            ))}
          </div>
        </div>

        {/* Custom Wallpaper Upload */}
        <label className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151F30] border border-dashed border-slate-300 dark:border-white/20 hover:border-[#00A884] cursor-pointer transition-colors">
          {uploading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4 text-[#00A884]" />
          )}
          <span>{t(lang, 'wallpaperCustom')}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleUploadWallpaper}
          />
        </label>

        {/* Brightness */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span>{t(lang, 'brightness')}</span>
            <span className="tabular-nums text-slate-500 dark:text-[#8B98AF]">
              {draft.wallpaperBrightness}%
            </span>
          </div>
          <input
            type="range"
            min={35}
            max={135}
            value={draft.wallpaperBrightness}
            onChange={(e) =>
              setDraft((d) => ({ ...d, wallpaperBrightness: Number(e.target.value) }))
            }
            className="w-full accent-[#00A884]"
          />
        </div>

        {/* Bubble colors */}
        <div className="space-y-3">
          <p className="text-xs font-semibold">{t(lang, 'bubbleColors')}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-[#8B98AF]">{t(lang, 'outgoingColor')}</span>
              <input
                type="color"
                value={draft.outgoingColor}
                onChange={(e) => setDraft((d) => ({ ...d, outgoingColor: e.target.value }))}
                className="w-full h-9 rounded-lg cursor-pointer bg-transparent"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-[#8B98AF]">{t(lang, 'incomingColor')}</span>
              <input
                type="color"
                value={draft.incomingColor}
                onChange={(e) => setDraft((d) => ({ ...d, incomingColor: e.target.value }))}
                className="w-full h-9 rounded-lg cursor-pointer bg-transparent"
              />
            </label>
          </div>
          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span>{t(lang, 'useGradient')}</span>
            <input
              type="checkbox"
              checked={draft.useGradient}
              onChange={(e) => setDraft((d) => ({ ...d, useGradient: e.target.checked }))}
              className="w-4 h-4 accent-[#00A884]"
            />
          </label>
        </div>

        {/* Bubble Style */}
        <div className="space-y-2">
          <p className="text-xs font-semibold">{t(lang, 'bubbleStyle')}</p>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ['classic', 'styleClassic'],
                ['rounded', 'styleRounded'],
                ['sharp', 'styleSharp'],
                ['pill', 'stylePill'],
              ] as const
            ).map(([val, key]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDraft((d) => ({ ...d, bubbleStyle: val }))}
                className={`py-2 rounded-lg text-[11px] font-medium transition-colors ${
                  draft.bubbleStyle === val
                    ? 'bg-[#00A884] text-white'
                    : 'bg-slate-100 dark:bg-[#151F30] text-slate-600 dark:text-[#8B98AF]'
                }`}
              >
                {t(lang, key)}
              </button>
            ))}
          </div>
        </div>

        {/* Radius & Opacity */}
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span>{t(lang, 'cornerRadius')}</span>
              <span className="tabular-nums text-slate-500 dark:text-[#8B98AF]">
                {draft.bubbleRadius}px
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={28}
              value={draft.bubbleRadius}
              onChange={(e) => setDraft((d) => ({ ...d, bubbleRadius: Number(e.target.value) }))}
              className="w-full accent-[#00A884]"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span>{t(lang, 'bubbleOpacity')}</span>
              <span className="tabular-nums text-slate-500 dark:text-[#8B98AF]">
                {draft.bubbleOpacity}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={100}
              value={draft.bubbleOpacity}
              onChange={(e) => setDraft((d) => ({ ...d, bubbleOpacity: Number(e.target.value) }))}
              className="w-full accent-[#00A884]"
            />
          </div>
        </div>

        {/* Font size & Spacing */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold">{t(lang, 'fontSize')}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {([['sm', 'sizeSm'], ['md', 'sizeMd'], ['lg', 'sizeLg']] as const).map(([v, k]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, fontSize: v }))}
                  className={`py-2 rounded-lg text-xs font-medium ${
                    draft.fontSize === v
                      ? 'bg-[#00A884] text-white'
                      : 'bg-slate-100 dark:bg-[#151F30] text-slate-600 dark:text-[#8B98AF]'
                  }`}
                >
                  {t(lang, k)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">{t(lang, 'spacing')}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['compact', 'spacingCompact'],
                  ['comfortable', 'spacingComfortable'],
                  ['spacious', 'spacingSpacious'],
                ] as const
              ).map(([v, k]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, chatSpacing: v }))}
                  className={`py-2 rounded-lg text-xs font-medium ${
                    draft.chatSpacing === v
                      ? 'bg-[#00A884] text-white'
                      : 'bg-slate-100 dark:bg-[#151F30] text-slate-600 dark:text-[#8B98AF]'
                  }`}
                >
                  {t(lang, k)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {notice && (
          <p className="text-xs text-emerald-500 text-center font-semibold">{notice}</p>
        )}
      </div>

      <div className="flex items-center gap-2 p-4 border-t border-slate-200 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={handleReset}
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151F30] hover:bg-slate-200 dark:hover:bg-[#1E2B42]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t(lang, 'reset')}</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#00A884] to-[#008069] hover:opacity-95 disabled:opacity-60"
        >
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{t(lang, 'apply')}</span>
        </button>
      </div>
    </aside>
  );
}
