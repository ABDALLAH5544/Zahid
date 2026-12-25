import type { StickerPack } from '../types';

function makeStickerSvg(bg1: string, bg2: string, glyph: string, caption: string): string {
  const gradId = `g_${caption.replace(/[^a-zA-Z0-9]/g, '')}_${bg1.replace('#', '')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect x="8" y="8" width="104" height="104" rx="28" fill="url(#${gradId})" opacity="0.22"/><rect x="10" y="10" width="100" height="100" rx="26" fill="none" stroke="${bg1}" stroke-width="2" opacity="0.5"/><text x="60" y="64" text-anchor="middle" dominant-baseline="central" font-size="48">${glyph}</text><text x="60" y="96" text-anchor="middle" font-size="11" font-family="sans-serif" font-weight="600" fill="#EDF1FB" opacity="0.9">${caption}</text></svg>`;
}

interface PackSeed {
  slug: string;
  name: string;
  category: string;
  animated: boolean;
  items: Array<{ id: string; label: string; keywords: string; glyph: string; bg1: string; bg2: string; cap: string }>;
}

const SEEDS: PackSeed[] = [
  {
    slug: 'zw-reactions',
    name: 'Reactions',
    category: 'reactions',
    animated: true,
    items: [
      { id: 'st_react_spark', label: 'Spark', keywords: 'nice wow cool awesome', glyph: '✨', bg1: '#7961F2', bg2: '#4D8BFF', cap: 'WOW' },
      { id: 'st_react_approve', label: 'Approve', keywords: 'ok yes thumbs agree', glyph: '👍', bg1: '#10B981', bg2: '#0EA5E9', cap: 'YES' },
      { id: 'st_react_clap', label: 'Clap', keywords: 'bravo congrats applause', glyph: '👏', bg1: '#F59E0B', bg2: '#EF4444', cap: 'BRAVO' },
      { id: 'st_react_fire', label: 'Fire', keywords: 'hot lit amazing fire', glyph: '🔥', bg1: '#F97316', bg2: '#EF4444', cap: 'FIRE' },
    ],
  },
  {
    slug: 'zw-love',
    name: 'Love',
    category: 'love',
    animated: true,
    items: [
      { id: 'st_love_heart', label: 'Heart', keywords: 'love heart care', glyph: '💜', bg1: '#7961F2', bg2: '#EC4899', cap: 'LOVE' },
      { id: 'st_love_warmth', label: 'Warmth', keywords: 'hug warm sweet', glyph: '🥰', bg1: '#EC4899', bg2: '#F43F5E', cap: 'SWEET' },
      { id: 'st_love_bloom', label: 'Bloom', keywords: 'rose flower gift', glyph: '🌹', bg1: '#E11D48', bg2: '#9F1239', cap: 'FOR U' },
      { id: 'st_love_star', label: 'Star', keywords: 'miss shine darling', glyph: '💫', bg1: '#8B5CF6', bg2: '#3B82F6', cap: 'SHINE' },
    ],
  },
  {
    slug: 'zw-funny',
    name: 'Funny',
    category: 'funny',
    animated: false,
    items: [
      { id: 'st_fun_laugh', label: 'Laugh', keywords: 'haha lol funny laugh', glyph: '😂', bg1: '#F59E0B', bg2: '#EAB308', cap: 'HAHA' },
      { id: 'st_fun_wink', label: 'Wink', keywords: 'wink joke clever', glyph: '😉', bg1: '#6366F1', bg2: '#3B82F6', cap: 'SURE' },
      { id: 'st_fun_shrug', label: 'Shrug', keywords: 'idk maybe whatever', glyph: '🤷', bg1: '#64748B', bg2: '#475569', cap: 'IDK' },
      { id: 'st_fun_mind', label: 'Mind', keywords: 'shocked blown surprise', glyph: '🤯', bg1: '#F97316', bg2: '#DB2777', cap: 'WHOA' },
    ],
  },
  {
    slug: 'zw-sad',
    name: 'Sad',
    category: 'sad',
    animated: false,
    items: [
      { id: 'st_sad_tear', label: 'Tear', keywords: 'sad cry sorry', glyph: '😢', bg1: '#3B82F6', bg2: '#1D4ED8', cap: 'SAD' },
      { id: 'st_sad_rain', label: 'Rain', keywords: 'mood gloomy blue', glyph: '🌧️', bg1: '#475569', bg2: '#1E293B', cap: 'MOOD' },
      { id: 'st_sad_broken', label: 'Broken', keywords: 'ouch hurt miss', glyph: '💔', bg1: '#9F1239', bg2: '#4C1D95', cap: 'OUCH' },
    ],
  },
  {
    slug: 'zw-angry',
    name: 'Angry',
    category: 'angry',
    animated: false,
    items: [
      { id: 'st_ang_steam', label: 'Steamed', keywords: 'angry mad annoyed', glyph: '😤', bg1: '#EF4444', bg2: '#991B1B', cap: 'NOPE' },
      { id: 'st_ang_storm', label: 'Storm', keywords: 'fury storm upset', glyph: '⛈️', bg1: '#64748B', bg2: '#B91C1C', cap: 'UGH' },
      { id: 'st_ang_stop', label: 'Stop', keywords: 'stop wait enough', glyph: '✋', bg1: '#DC2626', bg2: '#EA580C', cap: 'STOP' },
    ],
  },
  {
    slug: 'zw-celebration',
    name: 'Celebration',
    category: 'celebration',
    animated: true,
    items: [
      { id: 'st_cel_party', label: 'Party', keywords: 'party congrats yay', glyph: '🎉', bg1: '#7961F2', bg2: '#EC4899', cap: 'YAY' },
      { id: 'st_cel_trophy', label: 'Trophy', keywords: 'win winner best', glyph: '🏆', bg1: '#F59E0B', bg2: '#D97706', cap: 'WIN' },
      { id: 'st_cel_rocket', label: 'Rocket', keywords: 'launch go fast', glyph: '🚀', bg1: '#4D8BFF', bg2: '#7961F2', cap: 'GO' },
    ],
  },
  {
    slug: 'zw-gaming',
    name: 'Gaming',
    category: 'gaming',
    animated: true,
    items: [
      { id: 'st_gam_gg', label: 'GG', keywords: 'game gg play', glyph: '🎮', bg1: '#7961F2', bg2: '#2563EB', cap: 'GG' },
      { id: 'st_gam_shield', label: 'Shield', keywords: 'defend tank team', glyph: '🛡️', bg1: '#0EA5E9', bg2: '#1D4ED8', cap: 'DEF' },
      { id: 'st_gam_crown', label: 'Crown', keywords: 'mvp champion king', glyph: '👑', bg1: '#EAB308', bg2: '#B45309', cap: 'MVP' },
    ],
  },
  {
    slug: 'zw-animals',
    name: 'Animals',
    category: 'animals',
    animated: false,
    items: [
      { id: 'st_ani_cat', label: 'Cat', keywords: 'cat cute meow', glyph: '🐱', bg1: '#EC4899', bg2: '#8B5CF6', cap: 'MEOW' },
      { id: 'st_ani_falcon', label: 'Falcon', keywords: 'bird falcon fly', glyph: '🦅', bg1: '#0EA5E9', bg2: '#334155', cap: 'FLY' },
      { id: 'st_ani_panda', label: 'Panda', keywords: 'panda chill cute', glyph: '🐼', bg1: '#64748B', bg2: '#0F172A', cap: 'CHILL' },
    ],
  },
  {
    slug: 'zw-memes',
    name: 'Memes',
    category: 'memes',
    animated: false,
    items: [
      { id: 'st_mem_coffee', label: 'Coffee', keywords: 'coffee tired morning', glyph: '☕', bg1: '#B45309', bg2: '#78350F', cap: 'NEED' },
      { id: 'st_mem_brain', label: 'Brain', keywords: 'smart genius idea', glyph: '🧠', bg1: '#7961F2', bg2: '#4D8BFF', cap: 'BIG' },
      { id: 'st_mem_eyes', label: 'Eyes', keywords: 'looking sus spy', glyph: '👀', bg1: '#10B981', bg2: '#047857', cap: 'SUS' },
    ],
  },
];

export const BUILTIN_STICKER_PACKS: StickerPack[] = SEEDS.map((pack) => ({
  id: pack.slug,
  slug: pack.slug,
  name: pack.name,
  category: pack.category,
  isAnimated: pack.animated,
  isBuiltin: true,
  stickers: pack.items.map((item) => ({
    id: item.id,
    packId: pack.slug,
    label: item.label,
    keywords: item.keywords,
    svgMarkup: makeStickerSvg(item.bg1, item.bg2, item.glyph, item.cap),
    mediaUrl: null,
    isAnimated: pack.animated,
  })),
}));

export function findBuiltinStickerById(stickerId: string) {
  for (const pack of BUILTIN_STICKER_PACKS) {
    const found = pack.stickers.find((s) => s.id === stickerId);
    if (found) return found;
  }
  return null;
}
