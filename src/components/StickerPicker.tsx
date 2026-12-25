import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Heart, Search, Smile, Sparkles, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import { EMOJI_CATEGORIES, STICKER_PACK_AR, t } from '../i18n/translations';
import type { Language, Sticker, StickerPack } from '../types';

interface StickerPickerProps {
  lang: Language;
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (sticker: Sticker) => void;
  onClose: () => void;
}

export function StickerPicker({ lang, onSelectEmoji, onSelectSticker, onClose }: StickerPickerProps) {
  const [tab, setTab] = useState<'stickers' | 'emoji'>('stickers');
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [activePack, setActivePack] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showUpload, setShowUpload] = useState(false);

  const loadPacks = async () => {
    try {
      const res = await api.getStickerPacks();
      setPacks(res.packs);
      setFavoriteIds(res.favoriteIds);
      setRecentIds(res.recentIds);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadPacks();
  }, []);

  const allStickers = useMemo(() => packs.flatMap((p) => p.stickers), [packs]);

  const visibleStickers = useMemo(() => {
    let list: Sticker[] = [];
    if (activePack === 'favorites') {
      list = allStickers.filter((s) => favoriteIds.includes(s.id));
    } else if (activePack === 'recent') {
      list = recentIds
        .map((id) => allStickers.find((s) => s.id === id))
        .filter((s): s is Sticker => Boolean(s));
    } else if (activePack === 'all') {
      list = allStickers;
    } else {
      list = packs.find((p) => p.id === activePack)?.stickers ?? [];
    }
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) => s.label.toLowerCase().includes(q) || (s.keywords ?? '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [activePack, allStickers, favoriteIds, packs, query, recentIds]);

  const handleToggleFav = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const res = await api.toggleFavoriteSticker(id);
      setFavoriteIds(res.favoriteIds);
    } catch {
      // ignore
    }
  };

  const handleCustomUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await api.uploadMedia(file, { bucket: 'stickers' });
      await api.createCustomSticker({
        label: customLabel.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 20),
        keywords: customLabel.trim(),
        mediaId: up.id,
        mediaUrl: up.url,
      });
      setCustomLabel('');
      setShowUpload(false);
      await loadPacks();
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="w-full sm:w-[360px] max-w-[calc(100vw-24px)] rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden animate-zw-sheet">
      {/* Header tabs */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200 dark:border-white/[0.08]">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#101827]">
          <button
            type="button"
            onClick={() => setTab('stickers')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'stickers' ? 'bg-white dark:bg-[#1E2A40] text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-[#8B98AF]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t(lang, 'stickers')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('emoji')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'emoji' ? 'bg-white dark:bg-[#1E2A40] text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-[#8B98AF]'
            }`}
          >
            <Smile className="w-3.5 h-3.5" />
            <span>{t(lang, 'emojis')}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white"
          aria-label={t(lang, 'close')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {tab === 'stickers' ? (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(lang, 'searchStickers')}
                className="w-full ps-8 pe-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#101827] border border-transparent focus:border-[#7961F2]/60 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowUpload((s) => !s)}
              title={t(lang, 'uploadSticker')}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-[#101827] text-[#7961F2] hover:bg-[#7961F2]/15 shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          </div>

          {showUpload && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-100 dark:bg-[#101827]">
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder={t(lang, 'stickerLabelPlaceholder')}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 focus:outline-none"
              />
              <label className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#7961F2] text-white cursor-pointer shrink-0">
                {uploading ? '...' : t(lang, 'uploadPhoto')}
                <input
                  type="file"
                  accept="image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={handleCustomUpload}
                  disabled={uploading}
                />
              </label>
            </div>
          )}

          {/* Category bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto zw-no-scrollbar pb-1">
            {[
              { id: 'all', label: t(lang, 'allTypes') },
              { id: 'favorites', label: t(lang, 'favorites'), icon: Heart },
              { id: 'recent', label: t(lang, 'recent'), icon: Clock },
              ...packs.map((p) => ({
                id: p.id,
                label: lang === 'ar' ? (STICKER_PACK_AR[p.category] ?? p.name) : p.name,
              })),
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActivePack(cat.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all ${
                  activePack === cat.id
                    ? 'bg-gradient-to-r from-[#7961F2] to-[#00A884] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-[#0D1524] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-2 max-h-[240px] overflow-y-auto zw-scroll pe-1">
            {visibleStickers.length === 0 ? (
              <div className="col-span-4 py-10 text-center text-xs text-slate-400 dark:text-[#8B98AF]">
                {t(lang, 'noResults')}
              </div>
            ) : (
              visibleStickers.map((st) => {
                const fav = favoriteIds.includes(st.id);
                return (
                  <div
                    key={st.id}
                    className="group relative rounded-xl p-1.5 bg-slate-50 dark:bg-[#101827]/70 hover:bg-[#7961F2]/15 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSticker(st)}
                      className={`w-full aspect-square flex items-center justify-center ${
                        st.isAnimated ? 'hover:animate-zw-sticker' : ''
                      }`}
                      title={st.label}
                    >
                      {st.mediaUrl ? (
                        <img
                          src={st.mediaUrl}
                          alt={st.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : st.svgMarkup ? (
                        <img
                          src={`data:image/svg+xml;utf8,${encodeURIComponent(st.svgMarkup)}`}
                          alt={st.label}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-xs">{st.label}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleToggleFav(e, st.id)}
                      className={`absolute top-1 end-1 w-5 h-5 rounded-full flex items-center justify-center transition-opacity ${
                        fav ? 'opacity-100 text-rose-500' : 'opacity-0 group-hover:opacity-100 text-slate-400'
                      }`}
                      aria-label={t(lang, 'favorites')}
                    >
                      <Heart className={`w-3 h-3 ${fav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="p-3 max-h-[300px] overflow-y-auto zw-scroll space-y-3">
          {EMOJI_CATEGORIES.map((cat) => (
            <div key={cat.id} className="space-y-1.5">
              <h4 className="text-[11px] font-medium text-slate-500 dark:text-[#8B98AF]">
                {lang === 'ar' ? cat.labelAr : cat.labelEn}
              </h4>
              <div className="grid grid-cols-8 gap-1">
                {cat.emojis.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onSelectEmoji(em)}
                    className="w-9 h-9 rounded-lg text-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
