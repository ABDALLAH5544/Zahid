import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, 'zahidwats.sqlite');
export const db = new DatabaseSync(DB_PATH);

// Enable WAL and foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_media_id TEXT,
      bio TEXT NOT NULL DEFAULT '',
      profile_theme TEXT NOT NULL DEFAULT '#7961F2',
      is_online INTEGER NOT NULL DEFAULT 0,
      last_seen TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('private', 'group', 'saved')),
      name TEXT,
      description TEXT NOT NULL DEFAULT '',
      avatar_media_id TEXT,
      announcement TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      direct_pair_key TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_members (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
      can_send_messages INTEGER NOT NULL DEFAULT 1,
      can_add_members INTEGER NOT NULL DEFAULT 0,
      can_edit_info INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_muted INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(chat_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS sticker_packs (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      is_animated INTEGER NOT NULL DEFAULT 0,
      is_builtin INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stickers (
      id TEXT PRIMARY KEY,
      pack_id TEXT NOT NULL REFERENCES sticker_packs(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      keywords TEXT NOT NULL DEFAULT '',
      media_id TEXT,
      svg_markup TEXT,
      is_animated INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_objects (
      id TEXT PRIMARY KEY,
      owner_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
      bucket TEXT NOT NULL CHECK (bucket IN ('avatars', 'chat-media', 'stickers', 'wallpapers')),
      storage_name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      sender_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      type TEXT NOT NULL DEFAULT 'text' CHECK (type IN ('text', 'image', 'video', 'audio', 'file', 'sticker', 'system')),
      content TEXT NOT NULL DEFAULT '',
      media_id TEXT REFERENCES media_objects(id) ON DELETE SET NULL,
      media_mime TEXT,
      media_name TEXT,
      media_size INTEGER,
      media_duration REAL,
      media_waveform TEXT,
      sticker_id TEXT REFERENCES stickers(id) ON DELETE SET NULL,
      reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      forwarded_from_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS message_reactions (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS message_reads (
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      read_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(message_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS message_hidden_for (
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(user_id, message_id)
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      nickname TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, contact_id)
    );

    CREATE TABLE IF NOT EXISTS contact_requests (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      receiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(sender_id, receiver_id)
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      blocker_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      language TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en')),
      theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
      accent_color TEXT NOT NULL DEFAULT '#7961F2',
      font_size TEXT NOT NULL DEFAULT 'md' CHECK (font_size IN ('sm', 'md', 'lg')),
      last_seen_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (last_seen_visibility IN ('everyone', 'contacts', 'nobody')),
      online_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (online_visibility IN ('everyone', 'contacts', 'nobody')),
      profile_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (profile_visibility IN ('everyone', 'contacts', 'nobody')),
      message_alerts INTEGER NOT NULL DEFAULT 1,
      group_alerts INTEGER NOT NULL DEFAULT 1,
      sound_enabled INTEGER NOT NULL DEFAULT 1,
      browser_notifications INTEGER NOT NULL DEFAULT 0,
      show_lock_preview INTEGER NOT NULL DEFAULT 0,
      auto_download_media INTEGER NOT NULL DEFAULT 1,
      favorite_stickers TEXT NOT NULL DEFAULT '[]',
      recent_stickers TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_settings (
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      wallpaper_type TEXT NOT NULL DEFAULT 'default' CHECK (wallpaper_type IN ('default', 'solid', 'gradient', 'builtin', 'custom')),
      wallpaper_value TEXT NOT NULL DEFAULT '',
      wallpaper_brightness INTEGER NOT NULL DEFAULT 100,
      outgoing_color TEXT NOT NULL DEFAULT '#7961F2',
      incoming_color TEXT NOT NULL DEFAULT '#151F30',
      bubble_style TEXT NOT NULL DEFAULT 'rounded' CHECK (bubble_style IN ('rounded', 'sharp', 'pill', 'classic')),
      bubble_radius INTEGER NOT NULL DEFAULT 18,
      bubble_opacity INTEGER NOT NULL DEFAULT 100,
      use_gradient INTEGER NOT NULL DEFAULT 1,
      font_size TEXT NOT NULL DEFAULT 'md' CHECK (font_size IN ('sm', 'md', 'lg')),
      chat_spacing TEXT NOT NULL DEFAULT 'comfortable' CHECK (chat_spacing IN ('compact', 'comfortable', 'spacious')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(user_id, chat_id)
    );

    CREATE TABLE IF NOT EXISTS shared_chat_settings (
      chat_id TEXT PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE,
      wallpaper_type TEXT NOT NULL DEFAULT 'default' CHECK (wallpaper_type IN ('default', 'solid', 'gradient', 'builtin', 'custom')),
      wallpaper_value TEXT NOT NULL DEFAULT '',
      wallpaper_brightness INTEGER NOT NULL DEFAULT 100,
      outgoing_color TEXT NOT NULL DEFAULT '#005C4B',
      incoming_color TEXT NOT NULL DEFAULT '#202C33',
      bubble_style TEXT NOT NULL DEFAULT 'classic' CHECK (bubble_style IN ('rounded', 'sharp', 'pill', 'classic')),
      bubble_radius INTEGER NOT NULL DEFAULT 16,
      bubble_opacity INTEGER NOT NULL DEFAULT 100,
      use_gradient INTEGER NOT NULL DEFAULT 0,
      font_size TEXT NOT NULL DEFAULT 'md' CHECK (font_size IN ('sm', 'md', 'lg')),
      chat_spacing TEXT NOT NULL DEFAULT 'comfortable' CHECK (chat_spacing IN ('compact', 'comfortable', 'spacious')),
      updated_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, message_id)
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      device_label TEXT NOT NULL DEFAULT 'Web Browser',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('message', 'group_invite', 'contact_request', 'mention', 'reply', 'reaction')),
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      related_chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
      related_message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      target_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      target_chat_id TEXT REFERENCES chats(id) ON DELETE SET NULL,
      target_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);
    CREATE INDEX IF NOT EXISTS idx_chat_members_user ON chat_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_chat_members_chat ON chat_members(chat_id);
    CREATE INDEX IF NOT EXISTS idx_messages_chat_created ON messages(chat_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reactions_message ON message_reactions(message_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_hash ON user_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_hidden_user ON message_hidden_for(user_id);
  `);

  // Safe migration for existing databases: add global bubble_preset column on user_settings
  try {
    db.exec(`ALTER TABLE user_settings ADD COLUMN bubble_preset TEXT NOT NULL DEFAULT 'classic';`);
  } catch {
    // Column already exists
  }

  seedBuiltinStickers();
  seedCommunityChat();
}

export const COMMUNITY_CHAT_ID = 'zw-community-general';
export const SYSTEM_GUIDE_USER_ID = 'zw-welcome-bot';

function seedCommunityChat(): void {
  // Create a lightweight read-only display profile for starter welcome messages (unloginable random hash)
  const existingBot = db.prepare(`SELECT id FROM profiles WHERE id = ?`).get(SYSTEM_GUIDE_USER_ID);
  if (!existingBot) {
    const unusableHash = `locked:${crypto.randomBytes(32).toString('hex')}`;
    db.prepare(
      `INSERT OR IGNORE INTO profiles (id, username, display_name, password_hash, bio, profile_theme, is_online)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    ).run(
      SYSTEM_GUIDE_USER_ID,
      'zahidwats_team',
      'فريق zahıdwats',
      unusableHash,
      'الحساب الرسمي للترحيب وشرح مميزات المنصة.',
      '#00A884'
    );
  }

  const existingChat = db.prepare(`SELECT id FROM chats WHERE id = ?`).get(COMMUNITY_CHAT_ID);
  if (!existingChat) {
    const now = new Date();
    const t1 = new Date(now.getTime() - 180_000).toISOString();
    const t2 = new Date(now.getTime() - 120_000).toISOString();
    const t3 = new Date(now.getTime() - 60_000).toISOString();

    db.prepare(
      `INSERT INTO chats (id, type, name, description, announcement, created_by, created_at, updated_at)
       VALUES (?, 'group', ?, ?, ?, ?, ?, ?)`
    ).run(
      COMMUNITY_CHAT_ID,
      'مجتمع zahıdwats العام',
      'غرفة محادثة جاهزة للتجربة والتواصل المباشر بين كل أعضاء الموقع.',
      'اضغط على أي رسالة للتفاعل أو الرد، وجرّب أيقونة الألوان بالأعلى لتغيير خلفية المحادثة عند الجميع!',
      SYSTEM_GUIDE_USER_ID,
      t1,
      t3
    );

    db.prepare(
      `INSERT OR IGNORE INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_pinned)
       VALUES (?, ?, ?, 'owner', 1, 1, 1, 1)`
    ).run(crypto.randomUUID(), COMMUNITY_CHAT_ID, SYSTEM_GUIDE_USER_ID);

    // Default WhatsApp-inspired dark emerald theme shared across the community room
    db.prepare(
      `INSERT OR IGNORE INTO shared_chat_settings (
         chat_id, wallpaper_type, wallpaper_value, wallpaper_brightness,
         outgoing_color, incoming_color, bubble_style, bubble_radius, bubble_opacity,
         use_gradient, font_size, chat_spacing, updated_by
       ) VALUES (?, 'default', '', 100, '#005C4B', '#202C33', 'classic', 16, 100, 0, 'md', 'comfortable', ?)`
    ).run(COMMUNITY_CHAT_ID, SYSTEM_GUIDE_USER_ID);

    const msg1 = 'zw-welcome-msg-1';
    const msg2 = 'zw-welcome-msg-2';
    const msg3 = 'zw-welcome-msg-3';

    const insertMsg = db.prepare(
      `INSERT OR IGNORE INTO messages (id, chat_id, sender_id, type, content, reply_to_id, status, created_at, updated_at)
       VALUES (?, ?, ?, 'text', ?, ?, 'read', ?, ?)`
    );

    insertMsg.run(
      msg1,
      COMMUNITY_CHAT_ID,
      SYSTEM_GUIDE_USER_ID,
      'أهلاً بك في zahıdwats! هذه محادثة جاهزة تقدر تكتب فيها فوراً، وترد على الرسائل، وتتفاعل بالإيموجي.',
      null,
      t1,
      t1
    );
    insertMsg.run(
      msg2,
      COMMUNITY_CHAT_ID,
      SYSTEM_GUIDE_USER_ID,
      'جرّب تضغط على زر الألوان 🎨 أعلى المحادثة لاختيار ثيم أو خلفية جديدة — وتتغير تلقائياً عند كل الموجودين في المحادثة!',
      msg1,
      t2,
      t2
    );
    insertMsg.run(
      msg3,
      COMMUNITY_CHAT_ID,
      SYSTEM_GUIDE_USER_ID,
      'اكتب رسالتك بالأسفل أو اضغط مرتين على أي رسالة لإضافة تفاعل ❤️ سريع.',
      null,
      t3,
      t3
    );

    db.prepare(
      `INSERT OR IGNORE INTO message_reactions (id, message_id, user_id, emoji) VALUES (?, ?, ?, ?)`
    ).run(crypto.randomUUID(), msg1, SYSTEM_GUIDE_USER_ID, '❤️');
    db.prepare(
      `INSERT OR IGNORE INTO message_reactions (id, message_id, user_id, emoji) VALUES (?, ?, ?, ?)`
    ).run(crypto.randomUUID(), msg2, SYSTEM_GUIDE_USER_ID, '🔥');
    db.prepare(
      `INSERT OR IGNORE INTO message_reactions (id, message_id, user_id, emoji) VALUES (?, ?, ?, ?)`
    ).run(crypto.randomUUID(), msg3, SYSTEM_GUIDE_USER_ID, '👍');
  }

  // Ensure every existing real user is also enrolled in the community chat so they immediately have an active chat
  const users = db
    .prepare(`SELECT id FROM profiles WHERE id <> ?`)
    .all(SYSTEM_GUIDE_USER_ID) as Array<{ id: string }>;
  const addMem = db.prepare(
    `INSERT OR IGNORE INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_pinned)
     VALUES (?, ?, ?, 'member', 1, 1, 1, 1)`
  );
  for (const u of users) {
    addMem.run(crypto.randomUUID(), COMMUNITY_CHAT_ID, u.id);
  }
}

function makeStickerSvg(bg1: string, bg2: string, glyph: string, caption: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g_${caption.replace(/[^a-zA-Z0-9]/g, '')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g_${caption.replace(/[^a-zA-Z0-9]/g, '')})" opacity="0.22"/><rect x="10" y="10" width="100" height="100" rx="26" fill="none" stroke="${bg1}" stroke-width="2" opacity="0.5"/><text x="60" y="64" text-anchor="middle" dominant-baseline="central" font-size="48">${glyph}</text><text x="60" y="96" text-anchor="middle" font-size="11" font-family="sans-serif" font-weight="600" fill="#EDF1FB" opacity="0.9">${caption}</text></svg>`;
}

interface PackSeed {
  slug: string;
  name: string;
  category: string;
  animated: number;
  items: Array<{ label: string; keywords: string; glyph: string; bg1: string; bg2: string; cap: string }>;
}

const BUILTIN_PACKS: PackSeed[] = [
  {
    slug: 'zw-reactions',
    name: 'Reactions',
    category: 'reactions',
    animated: 1,
    items: [
      { label: 'Spark', keywords: 'nice wow cool awesome', glyph: '✨', bg1: '#7961F2', bg2: '#4D8BFF', cap: 'WOW' },
      { label: 'Approve', keywords: 'ok yes thumbs agree', glyph: '👍', bg1: '#10B981', bg2: '#0EA5E9', cap: 'YES' },
      { label: 'Clap', keywords: 'bravo congrats applause', glyph: '👏', bg1: '#F59E0B', bg2: '#EF4444', cap: 'BRAVO' },
      { label: 'Fire', keywords: 'hot lit amazing fire', glyph: '🔥', bg1: '#F97316', bg2: '#EF4444', cap: 'FIRE' },
    ],
  },
  {
    slug: 'zw-love',
    name: 'Love',
    category: 'love',
    animated: 1,
    items: [
      { label: 'Heart', keywords: 'love heart care', glyph: '💜', bg1: '#7961F2', bg2: '#EC4899', cap: 'LOVE' },
      { label: 'Warmth', keywords: 'hug warm sweet', glyph: '🥰', bg1: '#EC4899', bg2: '#F43F5E', cap: 'SWEET' },
      { label: 'Bloom', keywords: 'rose flower gift', glyph: '🌹', bg1: '#E11D48', bg2: '#9F1239', cap: 'FOR U' },
      { label: 'Star', keywords: 'miss shine darling', glyph: '💫', bg1: '#8B5CF6', bg2: '#3B82F6', cap: 'SHINE' },
    ],
  },
  {
    slug: 'zw-funny',
    name: 'Funny',
    category: 'funny',
    animated: 0,
    items: [
      { label: 'Laugh', keywords: 'haha lol funny laugh', glyph: '😂', bg1: '#F59E0B', bg2: '#EAB308', cap: 'HAHA' },
      { label: 'Wink', keywords: 'wink joke clever', glyph: '😉', bg1: '#6366F1', bg2: '#3B82F6', cap: 'SURE' },
      { label: 'Shrug', keywords: 'idk maybe whatever', glyph: '🤷', bg1: '#64748B', bg2: '#475569', cap: 'IDK' },
      { label: 'Mind', keywords: 'shocked blown surprise', glyph: '🤯', bg1: '#F97316', bg2: '#DB2777', cap: 'WHOA' },
    ],
  },
  {
    slug: 'zw-sad',
    name: 'Sad',
    category: 'sad',
    animated: 0,
    items: [
      { label: 'Tear', keywords: 'sad cry sorry', glyph: '😢', bg1: '#3B82F6', bg2: '#1D4ED8', cap: 'SAD' },
      { label: 'Rain', keywords: 'mood gloomy blue', glyph: '🌧️', bg1: '#475569', bg2: '#1E293B', cap: 'MOOD' },
      { label: 'Broken', keywords: 'ouch hurt miss', glyph: '💔', bg1: '#9F1239', bg2: '#4C1D95', cap: 'OUCH' },
    ],
  },
  {
    slug: 'zw-angry',
    name: 'Angry',
    category: 'angry',
    animated: 0,
    items: [
      { label: 'Steamed', keywords: 'angry mad annoyed', glyph: '😤', bg1: '#EF4444', bg2: '#991B1B', cap: 'NOPE' },
      { label: 'Storm', keywords: 'fury storm upset', glyph: '⛈️', bg1: '#64748B', bg2: '#B91C1C', cap: 'UGH' },
      { label: 'Stop', keywords: 'stop wait enough', glyph: '✋', bg1: '#DC2626', bg2: '#EA580C', cap: 'STOP' },
    ],
  },
  {
    slug: 'zw-celebration',
    name: 'Celebration',
    category: 'celebration',
    animated: 1,
    items: [
      { label: 'Party', keywords: 'party congrats yay', glyph: '🎉', bg1: '#7961F2', bg2: '#EC4899', cap: 'YAY' },
      { label: 'Trophy', keywords: 'win winner best', glyph: '🏆', bg1: '#F59E0B', bg2: '#D97706', cap: 'WIN' },
      { label: 'Rocket', keywords: 'launch go fast', glyph: '🚀', bg1: '#4D8BFF', bg2: '#7961F2', cap: 'GO' },
    ],
  },
  {
    slug: 'zw-gaming',
    name: 'Gaming',
    category: 'gaming',
    animated: 1,
    items: [
      { label: 'GG', keywords: 'game gg play', glyph: '🎮', bg1: '#7961F2', bg2: '#2563EB', cap: 'GG' },
      { label: 'Shield', keywords: 'defend tank team', glyph: '🛡️', bg1: '#0EA5E9', bg2: '#1D4ED8', cap: 'DEF' },
      { label: 'Crown', keywords: 'mvp champion king', glyph: '👑', bg1: '#EAB308', bg2: '#B45309', cap: 'MVP' },
    ],
  },
  {
    slug: 'zw-animals',
    name: 'Animals',
    category: 'animals',
    animated: 0,
    items: [
      { label: 'Cat', keywords: 'cat cute meow', glyph: '🐱', bg1: '#EC4899', bg2: '#8B5CF6', cap: 'MEOW' },
      { label: 'Falcon', keywords: 'bird falcon fly', glyph: '🦅', bg1: '#0EA5E9', bg2: '#334155', cap: 'FLY' },
      { label: 'Panda', keywords: 'panda chill cute', glyph: '🐼', bg1: '#64748B', bg2: '#0F172A', cap: 'CHILL' },
    ],
  },
  {
    slug: 'zw-memes',
    name: 'Memes',
    category: 'memes',
    animated: 0,
    items: [
      { label: 'Coffee', keywords: 'coffee tired morning', glyph: '☕', bg1: '#B45309', bg2: '#78350F', cap: 'NEED' },
      { label: 'Brain', keywords: 'smart genius idea', glyph: '🧠', bg1: '#7961F2', bg2: '#4D8BFF', cap: 'BIG' },
      { label: 'Eyes', keywords: 'looking sus spy', glyph: '👀', bg1: '#10B981', bg2: '#047857', cap: 'SUS' },
    ],
  },
  {
    slug: 'zw-arabic-vibes',
    name: 'عربي',
    category: 'arabic',
    animated: 1,
    items: [
      { label: 'أهلاً', keywords: 'اهلا هلا مرحبا hi hello', glyph: '👋', bg1: '#00A884', bg2: '#0284C7', cap: 'هلا' },
      { label: 'تمام', keywords: 'تمام ok موافق ماشي', glyph: '👌', bg1: '#10B981', bg2: '#059669', cap: 'تمام' },
      { label: 'كفو', keywords: 'كفو بطل عاش bravo', glyph: '🫡', bg1: '#F59E0B', bg2: '#EA580C', cap: 'كفو' },
      { label: 'يسلمو', keywords: 'يسلمو شكرا thanks', glyph: '🌹', bg1: '#EC4899', bg2: '#9333EA', cap: 'شكراً' },
      { label: 'ضحك', keywords: 'هههه ضحك haha lol', glyph: '🤣', bg1: '#EAB308', bg2: '#F97316', cap: 'هههه' },
      { label: 'تصبح على خير', keywords: 'نوم خير ليل sleep', glyph: '🌙', bg1: '#6366F1', bg2: '#1E1B4B', cap: 'نوم' },
    ],
  },
];

function seedBuiltinStickers(): void {
  const findPack = db.prepare('SELECT id FROM sticker_packs WHERE slug = ?');
  const insertPack = db.prepare(`
    INSERT INTO sticker_packs (id, slug, name, category, is_animated, is_builtin)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  const insertSticker = db.prepare(`
    INSERT INTO stickers (id, pack_id, label, keywords, svg_markup, is_animated)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const pack of BUILTIN_PACKS) {
    const existing = findPack.get(pack.slug) as { id: string } | undefined;
    if (existing) continue;
    const packId = crypto.randomUUID();
    insertPack.run(packId, pack.slug, pack.name, pack.category, pack.animated);
    for (const item of pack.items) {
      insertSticker.run(
        crypto.randomUUID(),
        packId,
        item.label,
        item.keywords,
        makeStickerSvg(item.bg1, item.bg2, item.glyph, item.cap),
        pack.animated
      );
    }
  }
}
