import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import multer from 'multer';
import { z } from 'zod';
import { COMMUNITY_CHAT_ID, db, SYSTEM_GUIDE_USER_ID, UPLOADS_DIR } from './db.ts';
import {
  ALLOWED_MEDIA_MIMES,
  buildSignedMediaUrl,
  checkRateLimit,
  detectMimeFromBytes,
  generateSessionToken,
  getMediaMaxBytes,
  getMessageTypeFromMime,
  hashPassword,
  hashSessionToken,
  resolveSafeChildPath,
  sanitizeFilename,
  sanitizeSvgSnippet,
  verifyPassword,
  verifySignedMediaToken,
} from './security.ts';
import { broadcastToChat, disconnectSession, isUserOnline, sendToUser } from './ws.ts';

interface AuthRequest extends Request {
  userId?: string;
  sessionId?: string;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024 },
});

const router = Router();

// -----------------------------------------------------------------------------
// Validation Schemas
// -----------------------------------------------------------------------------
const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .regex(/^[a-zA-Z0-9_]+$/);

const registerSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1).max(64),
  password: z.string().min(8).max(128),
  language: z.enum(['ar', 'en']).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
  bio: z.string().max(240).optional(),
  profileTheme: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  avatarMediaId: z.string().uuid().nullable().optional(),
  avatarUrl: z.string().max(1000).nullable().optional(),
});

const chatSettingsSchema = z.object({
  isPinned: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  resetCustomization: z.boolean().optional(),
  wallpaperType: z.enum(['default', 'solid', 'gradient', 'builtin', 'custom']).optional(),
  wallpaperValue: z.string().max(600).optional(),
  wallpaperMediaId: z.string().max(128).nullable().optional(),
  wallpaperBrightness: z.number().int().min(25).max(150).optional(),
  outgoingColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  incomingColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  bubbleStyle: z.enum(['rounded', 'sharp', 'pill', 'classic']).optional(),
  bubbleRadius: z.number().int().min(4).max(28).optional(),
  bubbleOpacity: z.number().int().min(40).max(100).optional(),
  useGradient: z.boolean().optional(),
  fontSize: z.enum(['sm', 'md', 'lg']).optional(),
  chatSpacing: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  applyForAll: z.boolean().optional(),
});

const BUBBLE_PRESET_VALUES = [
  'classic',
  'rounded',
  'pill',
  'sharp',
  'neon',
  'glass',
  'sunset',
  'royal',
  'emerald',
  'wave',
] as const;

const userSettingsSchema = z.object({
  language: z.enum(['ar', 'en']).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  fontSize: z.enum(['sm', 'md', 'lg']).optional(),
  bubblePreset: z.enum(BUBBLE_PRESET_VALUES).optional(),
  lastSeenVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
  onlineVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
  profileVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
  messageAlerts: z.boolean().optional(),
  groupAlerts: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  browserNotifications: z.boolean().optional(),
  showLockPreview: z.boolean().optional(),
  autoDownloadMedia: z.boolean().optional(),
});

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function signedMediaUrlOrNull(mediaId: string | null | undefined): string | null {
  if (!mediaId) return null;
  return buildSignedMediaUrl(mediaId, 86_400);
}

function isContact(userA: string, userB: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM contacts WHERE user_id = ? AND contact_id = ?`).get(userA, userB));
}

function isBlockedEitherWay(userA: string, userB: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`
      )
      .get(userA, userB, userB, userA)
  );
}

function getMembership(chatId: string, userId: string) {
  return db
    .prepare(`SELECT * FROM chat_members WHERE chat_id = ? AND user_id = ?`)
    .get(chatId, userId) as Record<string, unknown> | undefined;
}

function safeJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function formatProfileRow(row: Record<string, unknown>, viewerId?: string) {
  const id = String(row.id);
  const isSelf = viewerId === id;
  let showOnline = true;
  let showLastSeen = true;

  if (!isSelf && viewerId) {
    const s = db
      .prepare(`SELECT online_visibility, last_seen_visibility FROM user_settings WHERE user_id = ?`)
      .get(id) as { online_visibility: string; last_seen_visibility: string } | undefined;
    if (s) {
      const contact = isContact(id, viewerId);
      if (s.online_visibility === 'nobody' || (s.online_visibility === 'contacts' && !contact)) showOnline = false;
      if (s.last_seen_visibility === 'nobody' || (s.last_seen_visibility === 'contacts' && !contact)) showLastSeen = false;
    }
  }

  return {
    id,
    username: String(row.username),
    displayName: String(row.display_name),
    avatarUrl: signedMediaUrlOrNull(row.avatar_media_id as string | null),
    avatarMediaId: (row.avatar_media_id as string | null) ?? null,
    bio: String(row.bio ?? ''),
    profileTheme: String(row.profile_theme ?? '#7961F2'),
    isOnline: showOnline ? (isUserOnline(id) || Boolean(row.is_online)) : false,
    lastSeen: showLastSeen ? String(row.last_seen ?? '') : null,
    createdAt: String(row.created_at ?? ''),
  };
}

function formatUserSettings(userId: string) {
  let row = db.prepare(`SELECT * FROM user_settings WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
  if (!row) {
    db.prepare(`INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)`).run(userId);
    row = db.prepare(`SELECT * FROM user_settings WHERE user_id = ?`).get(userId) as Record<string, unknown>;
  }
  return {
    language: (row.language === 'en' ? 'en' : 'ar') as 'ar' | 'en',
    theme: (row.theme === 'light' ? 'light' : 'dark') as 'dark' | 'light',
    accentColor: String(row.accent_color ?? '#7961F2'),
    fontSize: (['sm', 'md', 'lg'].includes(String(row.font_size)) ? String(row.font_size) : 'md') as 'sm' | 'md' | 'lg',
    bubblePreset: (BUBBLE_PRESET_VALUES.includes(String(row.bubble_preset) as (typeof BUBBLE_PRESET_VALUES)[number])
      ? String(row.bubble_preset)
      : 'classic') as (typeof BUBBLE_PRESET_VALUES)[number],
    lastSeenVisibility: (['everyone', 'contacts', 'nobody'].includes(String(row.last_seen_visibility))
      ? String(row.last_seen_visibility)
      : 'everyone') as 'everyone' | 'contacts' | 'nobody',
    onlineVisibility: (['everyone', 'contacts', 'nobody'].includes(String(row.online_visibility))
      ? String(row.online_visibility)
      : 'everyone') as 'everyone' | 'contacts' | 'nobody',
    profileVisibility: (['everyone', 'contacts', 'nobody'].includes(String(row.profile_visibility))
      ? String(row.profile_visibility)
      : 'everyone') as 'everyone' | 'contacts' | 'nobody',
    messageAlerts: Boolean(row.message_alerts),
    groupAlerts: Boolean(row.group_alerts),
    soundEnabled: Boolean(row.sound_enabled),
    browserNotifications: Boolean(row.browser_notifications),
    showLockPreview: Boolean(row.show_lock_preview),
    autoDownloadMedia: Boolean(row.auto_download_media),
    favoriteStickers: safeJsonArray(row.favorite_stickers),
    recentStickers: safeJsonArray(row.recent_stickers),
  };
}

function normalizeWallpaperValue(type: string, raw: string): { value: string; mediaId: string | null } {
  if (type === 'custom' && raw && !raw.startsWith('http') && !raw.startsWith('/')) {
    return { value: signedMediaUrlOrNull(raw) ?? '', mediaId: raw };
  }
  return { value: raw, mediaId: null };
}

function formatChatSettings(userId: string, chatId: string) {
  const row =
    (db
      .prepare(`SELECT * FROM chat_settings WHERE user_id = ? AND chat_id = ?`)
      .get(userId, chatId) as Record<string, unknown> | undefined) ??
    (db
      .prepare(`SELECT * FROM shared_chat_settings WHERE chat_id = ?`)
      .get(chatId) as Record<string, unknown> | undefined);

  if (!row) {
    return {
      wallpaperType: 'default' as const,
      wallpaperValue: '',
      wallpaperMediaId: null,
      wallpaperBrightness: 100,
      outgoingColor: '#005C4B',
      incomingColor: '#202C33',
      bubbleStyle: 'classic' as const,
      bubbleRadius: 16,
      bubbleOpacity: 100,
      useGradient: false,
      fontSize: 'md' as const,
      chatSpacing: 'comfortable' as const,
      applyForAll: true,
    };
  }
  const wpType = String(row.wallpaper_type) as 'default' | 'solid' | 'gradient' | 'builtin' | 'custom';
  const normalized = normalizeWallpaperValue(wpType, String(row.wallpaper_value ?? ''));
  return {
    wallpaperType: wpType,
    wallpaperValue: normalized.value,
    wallpaperMediaId: normalized.mediaId,
    wallpaperBrightness: Number(row.wallpaper_brightness ?? 100),
    outgoingColor: String(row.outgoing_color ?? '#005C4B'),
    incomingColor: String(row.incoming_color ?? '#202C33'),
    bubbleStyle: String(row.bubble_style ?? 'classic') as 'rounded' | 'sharp' | 'pill' | 'classic',
    bubbleRadius: Number(row.bubble_radius ?? 16),
    bubbleOpacity: Number(row.bubble_opacity ?? 100),
    useGradient: Boolean(row.use_gradient),
    fontSize: String(row.font_size ?? 'md') as 'sm' | 'md' | 'lg',
    chatSpacing: String(row.chat_spacing ?? 'comfortable') as 'compact' | 'comfortable' | 'spacious',
    applyForAll: true,
  };
}

function formatStickerRow(row: Record<string, unknown>, favSet?: Set<string>) {
  const id = String(row.id);
  return {
    id,
    packId: row.pack_id ? String(row.pack_id) : undefined,
    label: String(row.label ?? ''),
    keywords: String(row.keywords ?? ''),
    svgMarkup: row.svg_markup ? String(row.svg_markup) : null,
    mediaUrl: signedMediaUrlOrNull(row.media_id as string | null),
    isAnimated: Boolean(row.is_animated),
    isFavorite: favSet ? favSet.has(id) : false,
  };
}

function formatMessageRow(row: Record<string, unknown>, viewerId: string) {
  const id = String(row.id);
  const senderId = row.sender_id ? String(row.sender_id) : null;
  const senderRow = senderId
    ? (db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(senderId) as Record<string, unknown> | undefined)
    : undefined;

  const stickerRow = row.sticker_id
    ? (db.prepare(`SELECT * FROM stickers WHERE id = ?`).get(String(row.sticker_id)) as Record<string, unknown> | undefined)
    : undefined;

  let replyTo = null;
  if (row.reply_to_id) {
    const r = db
      .prepare(
        `SELECT m.id, m.type, m.content, m.is_deleted, m.media_name, p.display_name AS sender_name
         FROM messages m LEFT JOIN profiles p ON p.id = m.sender_id WHERE m.id = ?`
      )
      .get(String(row.reply_to_id)) as Record<string, unknown> | undefined;
    if (r) {
      replyTo = {
        id: String(r.id),
        type: String(r.type),
        content: String(r.content ?? ''),
        isDeleted: Boolean(r.is_deleted),
        mediaName: r.media_name ? String(r.media_name) : null,
        senderName: String(r.sender_name ?? ''),
      };
    }
  }

  const reactionRows = db
    .prepare(`SELECT emoji, user_id FROM message_reactions WHERE message_id = ?`)
    .all(id) as Array<{ emoji: string; user_id: string }>;
  const reactMap = new Map<string, string[]>();
  for (const r of reactionRows) {
    const list = reactMap.get(r.emoji) ?? [];
    list.push(r.user_id);
    reactMap.set(r.emoji, list);
  }
  const reactions = Array.from(reactMap.entries()).map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    reactedByMe: userIds.includes(viewerId),
    userIds,
  }));

  const isSaved = Boolean(
    db.prepare(`SELECT 1 FROM saved_messages WHERE user_id = ? AND message_id = ?`).get(viewerId, id)
  );

  let waveform: number[] | null = null;
  if (typeof row.media_waveform === 'string' && row.media_waveform) {
    try {
      const parsed = JSON.parse(row.media_waveform);
      if (Array.isArray(parsed)) waveform = parsed.map(Number);
    } catch {
      waveform = null;
    }
  }

  return {
    id,
    chatId: String(row.chat_id),
    senderId,
    sender: senderRow ? formatProfileRow(senderRow, viewerId) : null,
    type: String(row.type ?? 'text'),
    content: String(row.content ?? ''),
    mediaUrl: signedMediaUrlOrNull(row.media_id as string | null),
    mediaId: row.media_id ? String(row.media_id) : null,
    mediaMime: row.media_mime ? String(row.media_mime) : null,
    mediaName: row.media_name ? String(row.media_name) : null,
    mediaSize: row.media_size !== null && row.media_size !== undefined ? Number(row.media_size) : null,
    mediaDuration: row.media_duration !== null && row.media_duration !== undefined ? Number(row.media_duration) : null,
    mediaWaveform: waveform,
    sticker: stickerRow ? formatStickerRow(stickerRow) : null,
    replyTo,
    forwardedFromId: row.forwarded_from_id ? String(row.forwarded_from_id) : null,
    isPinned: Boolean(row.is_pinned),
    isEdited: Boolean(row.is_edited),
    isDeleted: Boolean(row.is_deleted),
    isSaved,
    status: String(row.status ?? 'sent') as 'sent' | 'delivered' | 'read',
    reactions,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function formatChatSummary(chatId: string, viewerId: string) {
  const chat = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId) as Record<string, unknown> | undefined;
  const myMem = getMembership(chatId, viewerId);
  if (!chat || !myMem) return null;

  const memberRows = db
    .prepare(
      `SELECT cm.*, p.id AS p_id, p.username, p.display_name, p.avatar_media_id, p.bio, p.profile_theme,
              p.is_online, p.last_seen, p.created_at AS p_created_at
       FROM chat_members cm JOIN profiles p ON p.id = cm.user_id
       WHERE cm.chat_id = ?
       ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, cm.joined_at ASC`
    )
    .all(chatId) as Array<Record<string, unknown>>;

  const members = memberRows.map((m) => {
    const prof = formatProfileRow(
      {
        id: m.p_id,
        username: m.username,
        display_name: m.display_name,
        avatar_media_id: m.avatar_media_id,
        bio: m.bio,
        profile_theme: m.profile_theme,
        is_online: m.is_online,
        last_seen: m.last_seen,
        created_at: m.p_created_at,
      },
      viewerId
    );
    return {
      ...prof,
      role: String(m.role) as 'owner' | 'admin' | 'member',
      canSendMessages: Boolean(m.can_send_messages),
      canAddMembers: Boolean(m.can_add_members),
      canEditInfo: Boolean(m.can_edit_info),
      joinedAt: String(m.joined_at),
    };
  });

  const type = String(chat.type) as 'private' | 'group' | 'saved';
  const otherUser = type === 'private' ? members.find((m) => m.id !== viewerId) ?? null : null;

  const blockedByMe = otherUser
    ? Boolean(db.prepare(`SELECT 1 FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`).get(viewerId, otherUser.id))
    : false;
  const blockedMe = otherUser
    ? Boolean(db.prepare(`SELECT 1 FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`).get(otherUser.id, viewerId))
    : false;

  const unreadRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM messages m
       LEFT JOIN message_reads mr ON mr.message_id = m.id AND mr.user_id = ?
       WHERE m.chat_id = ? AND m.sender_id <> ? AND m.is_deleted = 0 AND mr.user_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM message_hidden_for hf WHERE hf.user_id = ? AND hf.message_id = m.id)`
    )
    .get(viewerId, chatId, viewerId, viewerId) as { cnt: number };

  const lastRow = db
    .prepare(
      `SELECT * FROM messages m
       WHERE m.chat_id = ?
         AND NOT EXISTS (SELECT 1 FROM message_hidden_for hf WHERE hf.user_id = ? AND hf.message_id = m.id)
       ORDER BY m.created_at DESC LIMIT 1`
    )
    .get(chatId, viewerId) as Record<string, unknown> | undefined;

  const pinnedRow = db
    .prepare(`SELECT * FROM messages WHERE chat_id = ? AND is_pinned = 1 ORDER BY updated_at DESC LIMIT 1`)
    .get(chatId) as Record<string, unknown> | undefined;

  return {
    id: chatId,
    type,
    name: type === 'private' && otherUser ? otherUser.displayName : String(chat.name ?? ''),
    description: String(chat.description ?? ''),
    announcement: String(chat.announcement ?? ''),
    avatarUrl: type === 'private' && otherUser ? otherUser.avatarUrl : signedMediaUrlOrNull(chat.avatar_media_id as string | null),
    avatarMediaId: type === 'private' && otherUser ? otherUser.avatarMediaId : ((chat.avatar_media_id as string | null) ?? null),
    otherUser,
    members,
    myRole: String(myMem.role) as 'owner' | 'admin' | 'member',
    canSendMessages: Boolean(myMem.can_send_messages),
    canAddMembers: Boolean(myMem.can_add_members),
    canEditInfo: Boolean(myMem.can_edit_info),
    isPinned: Boolean(myMem.is_pinned),
    isMuted: Boolean(myMem.is_muted),
    isArchived: Boolean(myMem.is_archived),
    blockedByMe,
    blockedMe,
    unreadCount: Number(unreadRow?.cnt ?? 0),
    lastMessage: lastRow ? formatMessageRow(lastRow, viewerId) : null,
    pinnedMessage: pinnedRow ? formatMessageRow(pinnedRow, viewerId) : null,
    settings: formatChatSettings(viewerId, chatId),
    createdAt: String(chat.created_at),
    updatedAt: String(chat.updated_at),
  };
}

function createNotification(params: {
  userId: string;
  type: 'message' | 'group_invite' | 'contact_request' | 'mention' | 'reply' | 'reaction';
  title: string;
  body: string;
  relatedChatId?: string | null;
  relatedMessageId?: string | null;
  actorId?: string | null;
}) {
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, body, related_chat_id, related_message_id, actor_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.type,
    params.title.slice(0, 120),
    params.body.slice(0, 240),
    params.relatedChatId ?? null,
    params.relatedMessageId ?? null,
    params.actorId ?? null
  );
  sendToUser(params.userId, 'notification:created', {
    id,
    type: params.type,
    title: params.title,
    body: params.body,
    relatedChatId: params.relatedChatId ?? null,
    relatedMessageId: params.relatedMessageId ?? null,
    actorId: params.actorId ?? null,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const hash = hashSessionToken(token);
  const row = db
    .prepare(`SELECT id, user_id FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL`)
    .get(hash) as { id: string; user_id: string } | undefined;
  if (!row) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  db.prepare(`UPDATE user_sessions SET last_active_at = datetime('now') WHERE id = ?`).run(row.id);
  req.userId = row.user_id;
  req.sessionId = row.id;
  next();
}

// -----------------------------------------------------------------------------
// Health & Auth Routes (Instant Username + Password, Zero Console Setup)
// -----------------------------------------------------------------------------
router.get('/health', (_req, res) => {
  res.json({ ok: true, mode: 'local-sqlite-realtime' });
});

router.get('/auth/check-username', (req, res) => {
  const raw = String(req.query.username ?? '').trim().replace(/^@/, '');
  const valid = /^[a-zA-Z0-9_]{3,24}$/.test(raw);
  if (!valid) {
    res.json({ available: false, valid: false });
    return;
  }
  const exists = db.prepare(`SELECT 1 FROM profiles WHERE username = ?`).get(raw.toLowerCase());
  res.json({ available: !exists, valid: true });
});

router.post('/auth/register', (req, res) => {
  const ip = req.ip ?? 'unknown';
  if (!checkRateLimit(`reg:${ip}`, 30, 60_000)) {
    res.status(429).json({ error: 'محاولات كثيرة متتالية، انتظر قليلًا.' });
    return;
  }
  const parsed = registerSchema.safeParse({
    ...req.body,
    username: typeof req.body?.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '',
  });
  if (!parsed.success) {
    res.status(400).json({ error: 'تأكد من أن اسم المستخدم (3-24 حرفًا إنجليزيًا/أرقامًا/_) وكلمة المرور (8 أحرف على الأقل).' });
    return;
  }
  const { username, displayName, password, language } = parsed.data;
  const cleanUser = username.toLowerCase();
  const exists = db.prepare(`SELECT 1 FROM profiles WHERE username = ?`).get(cleanUser);
  if (exists) {
    res.status(409).json({ error: 'اسم المستخدم محجوز بالفعل، اختر اسمًا آخر.' });
    return;
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(password);
  db.prepare(
    `INSERT INTO profiles (id, username, display_name, password_hash, is_online) VALUES (?, ?, ?, ?, 1)`
  ).run(userId, cleanUser, displayName, passwordHash);

  db.prepare(`INSERT INTO user_settings (user_id, language) VALUES (?, ?)`).run(userId, language ?? 'ar');

  // Create personal Saved Messages chat
  const savedId = crypto.randomUUID();
  db.prepare(`INSERT INTO chats (id, type, name, created_by) VALUES (?, 'saved', 'Saved Messages', ?)`).run(savedId, userId);
  db.prepare(
    `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_muted)
     VALUES (?, ?, ?, 'owner', 1, 0, 1, 1)`
  ).run(crypto.randomUUID(), savedId, userId);

  // Auto-enroll every new user into the shared community chat so they have an active chat right away
  if (db.prepare(`SELECT 1 FROM chats WHERE id = ?`).get(COMMUNITY_CHAT_ID)) {
    db.prepare(
      `INSERT OR IGNORE INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_pinned)
       VALUES (?, ?, ?, 'member', 1, 1, 1, 1)`
    ).run(crypto.randomUUID(), COMMUNITY_CHAT_ID, userId);
    broadcastToChat(COMMUNITY_CHAT_ID, 'chat:updated', { chatId: COMMUNITY_CHAT_ID }, userId);
  }

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const sessionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, device_label) VALUES (?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, String(req.headers['user-agent'] ?? 'Web Browser').slice(0, 120));

  const profileRow = db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(userId) as Record<string, unknown>;
  res.status(201).json({
    token,
    user: formatProfileRow(profileRow, userId),
    settings: formatUserSettings(userId),
  });
});

router.post('/auth/login', (req, res) => {
  const ip = req.ip ?? 'unknown';
  if (!checkRateLimit(`login:${ip}`, 40, 60_000)) {
    res.status(429).json({ error: 'محاولات كثيرة متتالية، انتظر قليلًا.' });
    return;
  }
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور.' });
    return;
  }
  const cleanUser = parsed.data.username.replace(/^@/, '').toLowerCase();
  const row = db.prepare(`SELECT * FROM profiles WHERE username = ?`).get(cleanUser) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(parsed.data.password, String(row.password_hash))) {
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
    return;
  }

  const userId = String(row.id);
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const sessionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, device_label) VALUES (?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, String(req.headers['user-agent'] ?? 'Web Browser').slice(0, 120));

  res.json({
    token,
    user: formatProfileRow(row, userId),
    settings: formatUserSettings(userId),
  });
});

router.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.sessionId) {
    db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(req.sessionId);
    disconnectSession(req.sessionId);
  }
  res.json({ ok: true });
});

router.post('/auth/change-password', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.' });
    return;
  }
  const row = db.prepare(`SELECT password_hash FROM profiles WHERE id = ?`).get(req.userId!) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
    return;
  }
  db.prepare(`UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(parsed.data.newPassword),
    req.userId!
  );
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`).run(
    req.userId!,
    req.sessionId!
  );
  res.json({ ok: true });
});

router.delete('/auth/account', requireAuth, (req: AuthRequest, res) => {
  const password = String(req.body?.password ?? '');
  const row = db.prepare(`SELECT password_hash FROM profiles WHERE id = ?`).get(req.userId!) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
    return;
  }
  db.prepare(`DELETE FROM profiles WHERE id = ?`).run(req.userId!);
  if (req.sessionId) disconnectSession(req.sessionId);
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// Media Upload & Signed URL Serving
// -----------------------------------------------------------------------------
router.post('/media/upload', requireAuth, upload.single('file'), (req: AuthRequest, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file provided' });
    return;
  }
  const bucket = String(req.body?.bucket ?? 'chat-media');
  if (!['avatars', 'chat-media', 'stickers', 'wallpapers'].includes(bucket)) {
    res.status(400).json({ error: 'Invalid upload bucket' });
    return;
  }
  const chatId = typeof req.body?.chatId === 'string' && req.body.chatId ? req.body.chatId : null;
  if (chatId && !getMembership(chatId, req.userId!)) {
    res.status(403).json({ error: 'Not a member of this chat' });
    return;
  }

  const detectedMime = detectMimeFromBytes(file.buffer, file.mimetype, file.originalname);
  if (!detectedMime || !ALLOWED_MEDIA_MIMES.has(detectedMime)) {
    res.status(400).json({ error: 'Unsupported or invalid file format' });
    return;
  }
  if ((bucket === 'avatars' || bucket === 'wallpapers' || bucket === 'stickers') && !detectedMime.startsWith('image/')) {
    res.status(400).json({ error: 'Only image files are allowed here' });
    return;
  }

  const maxBytes = getMediaMaxBytes(detectedMime);
  if (file.buffer.length > maxBytes) {
    res.status(413).json({ error: `File exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MB)` });
    return;
  }

  const mediaId = crypto.randomUUID();
  const targetPath = resolveSafeChildPath(UPLOADS_DIR, mediaId);
  if (!targetPath) {
    res.status(400).json({ error: 'Invalid storage path' });
    return;
  }
  fs.writeFileSync(targetPath, file.buffer);

  const safeName = sanitizeFilename(file.originalname);
  db.prepare(
    `INSERT INTO media_objects (id, owner_id, chat_id, bucket, storage_name, original_name, mime_type, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(mediaId, req.userId!, chatId, bucket, mediaId, safeName, detectedMime, file.buffer.length);

  res.status(201).json({
    id: mediaId,
    url: buildSignedMediaUrl(mediaId, 86_400),
    mimeType: detectedMime,
    fileName: safeName,
    sizeBytes: file.buffer.length,
    messageType: getMessageTypeFromMime(detectedMime),
  });
});

router.get('/media/:id', (req, res) => {
  const mediaId = String(req.params.id ?? '');
  const exp = String(req.query.exp ?? '');
  const sig = String(req.query.sig ?? '');

  if (!verifySignedMediaToken(mediaId, exp, sig)) {
    res.status(403).json({ error: 'Invalid or expired media link' });
    return;
  }
  const row = db
    .prepare(`SELECT storage_name, original_name, mime_type, size_bytes FROM media_objects WHERE id = ?`)
    .get(mediaId) as { storage_name: string; original_name: string; mime_type: string; size_bytes: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Media not found' });
    return;
  }
  const filePath = resolveSafeChildPath(UPLOADS_DIR, row.storage_name);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  const download = req.query.download === '1';
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const disposition = download || !row.mime_type.match(/^(image|video|audio)\//) ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disposition}; filename="${sanitizeFilename(row.original_name)}"`);
  fs.createReadStream(filePath).pipe(res);
});

// -----------------------------------------------------------------------------
// Profiles & User Search
// -----------------------------------------------------------------------------
router.patch('/profile', requireAuth, (req: AuthRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update' });
    return;
  }
  const current = db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(req.userId!) as Record<string, unknown>;
  const displayName = parsed.data.displayName ?? String(current.display_name);
  const bio = parsed.data.bio ?? String(current.bio ?? '');
  const profileTheme = parsed.data.profileTheme ?? String(current.profile_theme ?? '#7961F2');
  const avatarMediaId =
    parsed.data.avatarMediaId !== undefined ? parsed.data.avatarMediaId : (current.avatar_media_id as string | null);

  db.prepare(
    `UPDATE profiles SET display_name = ?, bio = ?, profile_theme = ?, avatar_media_id = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(displayName, bio, profileTheme, avatarMediaId, req.userId!);

  const updated = db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(req.userId!) as Record<string, unknown>;
  res.json({ user: formatProfileRow(updated, req.userId!) });
});

router.get('/users/search', requireAuth, (req: AuthRequest, res) => {
  const raw = String(req.query.q ?? '').trim().replace(/^@/, '');
  if (!raw) {
    res.json({ users: [] });
    return;
  }
  const pattern = `%${raw.toLowerCase()}%`;
  const rows = db
    .prepare(
      `SELECT * FROM profiles
       WHERE id <> ? AND id <> ? AND (LOWER(username) LIKE ? OR LOWER(display_name) LIKE ?)
       ORDER BY CASE WHEN LOWER(username) = ? THEN 0 WHEN LOWER(username) LIKE ? THEN 1 ELSE 2 END, username ASC
       LIMIT 30`
    )
    .all(req.userId!, SYSTEM_GUIDE_USER_ID, pattern, pattern, raw.toLowerCase(), `${raw.toLowerCase()}%`) as Array<Record<string, unknown>>;

  const users = rows.map((row) => {
    const pid = String(row.id);
    const contact = isContact(req.userId!, pid);
    const blocked = Boolean(
      db.prepare(`SELECT 1 FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`).get(req.userId!, pid)
    );
    const reqRow = db
      .prepare(
        `SELECT id, sender_id FROM contact_requests
         WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
         LIMIT 1`
      )
      .get(req.userId!, pid, pid, req.userId!) as { id: string; sender_id: string } | undefined;

    return {
      ...formatProfileRow(row, req.userId!),
      isContact: contact,
      isBlocked: blocked,
      pendingRequest: reqRow
        ? { id: reqRow.id, direction: reqRow.sender_id === req.userId! ? 'outgoing' : 'incoming' }
        : null,
    };
  });
  res.json({ users });
});

// -----------------------------------------------------------------------------
// Contacts, Requests & Blocking
// -----------------------------------------------------------------------------
router.get('/contacts', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.nickname, c.created_at AS added_at, p.*
       FROM contacts c JOIN profiles p ON p.id = c.contact_id
       WHERE c.user_id = ?
       ORDER BY p.display_name ASC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;
  res.json({
    contacts: rows.map((r) => ({
      ...formatProfileRow(r, req.userId!),
      nickname: r.nickname ? String(r.nickname) : null,
      addedAt: String(r.added_at),
    })),
  });
});

router.get('/contact-requests', requireAuth, (req: AuthRequest, res) => {
  const inRows = db
    .prepare(
      `SELECT cr.id AS req_id, cr.status AS req_status, cr.created_at AS req_created_at, p.*
       FROM contact_requests cr JOIN profiles p ON p.id = cr.sender_id
       WHERE cr.receiver_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;

  const outRows = db
    .prepare(
      `SELECT cr.id AS req_id, cr.status AS req_status, cr.created_at AS req_created_at, p.*
       FROM contact_requests cr JOIN profiles p ON p.id = cr.receiver_id
       WHERE cr.sender_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;

  res.json({
    incoming: inRows.map((r) => ({
      id: String(r.req_id),
      status: String(r.req_status),
      createdAt: String(r.req_created_at),
      user: formatProfileRow(r, req.userId!),
    })),
    outgoing: outRows.map((r) => ({
      id: String(r.req_id),
      status: String(r.req_status),
      createdAt: String(r.req_created_at),
      user: formatProfileRow(r, req.userId!),
    })),
  });
});

router.post('/contact-requests', requireAuth, (req: AuthRequest, res) => {
  const targetId = String(req.body?.userId ?? '');
  if (!targetId || targetId === req.userId!) {
    res.status(400).json({ error: 'Invalid user' });
    return;
  }
  if (isContact(req.userId!, targetId)) {
    res.json({ ok: true, alreadyContact: true });
    return;
  }
  if (isBlockedEitherWay(req.userId!, targetId)) {
    res.status(403).json({ error: 'Action blocked' });
    return;
  }

  const reverse = db
    .prepare(`SELECT id FROM contact_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'`)
    .get(targetId, req.userId!) as { id: string } | undefined;

  if (reverse) {
    db.prepare(`UPDATE contact_requests SET status = 'accepted', updated_at = datetime('now') WHERE id = ?`).run(reverse.id);
    db.prepare(`INSERT OR IGNORE INTO contacts (id, user_id, contact_id) VALUES (?, ?, ?)`).run(
      crypto.randomUUID(),
      req.userId!,
      targetId
    );
    db.prepare(`INSERT OR IGNORE INTO contacts (id, user_id, contact_id) VALUES (?, ?, ?)`).run(
      crypto.randomUUID(),
      targetId,
      req.userId!
    );
    sendToUser(targetId, 'contact:updated', {});
    sendToUser(req.userId!, 'contact:updated', {});
    res.json({ ok: true, accepted: true });
    return;
  }

  const reqId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO contact_requests (id, sender_id, receiver_id, status) VALUES (?, ?, ?, 'pending')
     ON CONFLICT(sender_id, receiver_id) DO UPDATE SET status = 'pending', updated_at = datetime('now')`
  ).run(reqId, req.userId!, targetId);

  const me = db.prepare(`SELECT display_name, username FROM profiles WHERE id = ?`).get(req.userId!) as {
    display_name: string;
    username: string;
  };
  createNotification({
    userId: targetId,
    type: 'contact_request',
    title: me?.display_name ?? 'طلب تواصل جديد',
    body: `@${me?.username ?? ''} أرسل لك طلب إضافة`,
    actorId: req.userId!,
  });
  sendToUser(targetId, 'contact:updated', {});
  res.json({ ok: true });
});

router.post('/contact-requests/:id/respond', requireAuth, (req: AuthRequest, res) => {
  const reqId = String(req.params.id ?? '');
  const action = req.body?.action === 'accept' ? 'accept' : 'reject';
  const row = db
    .prepare(`SELECT id, sender_id, receiver_id, status FROM contact_requests WHERE id = ? AND receiver_id = ?`)
    .get(reqId, req.userId!) as { id: string; sender_id: string; receiver_id: string; status: string } | undefined;
  if (!row || row.status !== 'pending') {
    res.status(404).json({ error: 'Contact request not found' });
    return;
  }

  db.prepare(`UPDATE contact_requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    action === 'accept' ? 'accepted' : 'rejected',
    reqId
  );
  if (action === 'accept') {
    db.prepare(`INSERT OR IGNORE INTO contacts (id, user_id, contact_id) VALUES (?, ?, ?)`).run(
      crypto.randomUUID(),
      req.userId!,
      row.sender_id
    );
    db.prepare(`INSERT OR IGNORE INTO contacts (id, user_id, contact_id) VALUES (?, ?, ?)`).run(
      crypto.randomUUID(),
      row.sender_id,
      req.userId!
    );
  }
  sendToUser(row.sender_id, 'contact:updated', {});
  sendToUser(req.userId!, 'contact:updated', {});
  res.json({ ok: true });
});

router.delete('/contacts/:userId', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`DELETE FROM contacts WHERE user_id = ? AND contact_id = ?`).run(req.userId!, String(req.params.userId));
  res.json({ ok: true });
});

router.get('/blocked', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(`SELECT p.* FROM blocked_users b JOIN profiles p ON p.id = b.blocked_id WHERE b.blocker_id = ?`)
    .all(req.userId!) as Array<Record<string, unknown>>;
  res.json({ blocked: rows.map((r) => formatProfileRow(r, req.userId!)) });
});

router.post('/blocked', requireAuth, (req: AuthRequest, res) => {
  const targetId = String(req.body?.userId ?? '');
  if (!targetId || targetId === req.userId!) {
    res.status(400).json({ error: 'Invalid user' });
    return;
  }
  db.prepare(`INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)`).run(req.userId!, targetId);
  res.json({ ok: true });
});

router.delete('/blocked/:userId', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`).run(
    req.userId!,
    String(req.params.userId)
  );
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// Chats & Groups
// -----------------------------------------------------------------------------
router.get('/chats', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.id FROM chats c
       JOIN chat_members cm ON cm.chat_id = c.id
       WHERE cm.user_id = ?
       ORDER BY cm.is_pinned DESC, c.updated_at DESC`
    )
    .all(req.userId!) as Array<{ id: string }>;
  const chats = rows.map((r) => formatChatSummary(r.id, req.userId!)).filter(Boolean);
  res.json({ chats });
});

router.get('/chats/:chatId', requireAuth, (req: AuthRequest, res) => {
  const chat = formatChatSummary(String(req.params.chatId), req.userId!);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found' });
    return;
  }
  res.json({ chat });
});

router.post('/chats/saved', requireAuth, (req: AuthRequest, res) => {
  let row = db
    .prepare(`SELECT id FROM chats WHERE type = 'saved' AND created_by = ? LIMIT 1`)
    .get(req.userId!) as { id: string } | undefined;
  if (!row) {
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO chats (id, type, name, created_by) VALUES (?, 'saved', 'Saved Messages', ?)`).run(
      id,
      req.userId!
    );
    db.prepare(
      `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_muted)
       VALUES (?, ?, ?, 'owner', 1, 0, 1, 1)`
    ).run(crypto.randomUUID(), id, req.userId!);
    row = { id };
  }
  res.json({ chat: formatChatSummary(row.id, req.userId!) });
});

router.post('/chats/private', requireAuth, (req: AuthRequest, res) => {
  const otherId = String(req.body?.userId ?? '');
  if (!otherId) {
    res.status(400).json({ error: 'Invalid user' });
    return;
  }
  if (otherId === req.userId!) {
    let row = db
      .prepare(`SELECT id FROM chats WHERE type = 'saved' AND created_by = ? LIMIT 1`)
      .get(req.userId!) as { id: string } | undefined;
    if (!row) {
      const id = crypto.randomUUID();
      db.prepare(`INSERT INTO chats (id, type, name, created_by) VALUES (?, 'saved', 'Saved Messages', ?)`).run(id, req.userId!);
      db.prepare(
        `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info, is_muted)
         VALUES (?, ?, ?, 'owner', 1, 0, 1, 1)`
      ).run(crypto.randomUUID(), id, req.userId!);
      row = { id };
    }
    res.json({ chat: formatChatSummary(row.id, req.userId!) });
    return;
  }

  const pairKey = [req.userId!, otherId].sort().join(':');
  let chatRow = db.prepare(`SELECT id FROM chats WHERE direct_pair_key = ?`).get(pairKey) as { id: string } | undefined;
  if (!chatRow) {
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO chats (id, type, name, created_by, direct_pair_key) VALUES (?, 'private', '', ?, ?)`
    ).run(id, req.userId!, pairKey);
    db.prepare(
      `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info)
       VALUES (?, ?, ?, 'member', 1, 0, 0)`
    ).run(crypto.randomUUID(), id, req.userId!);
    db.prepare(
      `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info)
       VALUES (?, ?, ?, 'member', 1, 0, 0)`
    ).run(crypto.randomUUID(), id, otherId);
    chatRow = { id };
    sendToUser(otherId, 'chat:updated', { chatId: id });
  }
  res.json({ chat: formatChatSummary(chatRow.id, req.userId!) });
});

router.post('/chats/group', requireAuth, (req: AuthRequest, res) => {
  const name = String(req.body?.name ?? '').trim().slice(0, 80);
  if (!name) {
    res.status(400).json({ error: 'Group name required' });
    return;
  }
  const description = String(req.body?.description ?? '').trim().slice(0, 400);
  const avatarMediaId = typeof req.body?.avatarMediaId === 'string' ? req.body.avatarMediaId : null;
  const memberIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String) : [];

  const chatId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO chats (id, type, name, description, avatar_media_id, created_by) VALUES (?, 'group', ?, ?, ?, ?)`
  ).run(chatId, name, description, avatarMediaId, req.userId!);

  db.prepare(
    `INSERT INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info)
     VALUES (?, ?, ?, 'owner', 1, 1, 1)`
  ).run(crypto.randomUUID(), chatId, req.userId!);

  const me = db.prepare(`SELECT display_name FROM profiles WHERE id = ?`).get(req.userId!) as { display_name: string };
  for (const uid of new Set(memberIds)) {
    if (!uid || uid === req.userId!) continue;
    db.prepare(
      `INSERT OR IGNORE INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info)
       VALUES (?, ?, ?, 'member', 1, 0, 0)`
    ).run(crypto.randomUUID(), chatId, uid);
    createNotification({
      userId: uid,
      type: 'group_invite',
      title: name,
      body: `${me?.display_name ?? 'مستخدم'} أضافك إلى المجموعة`,
      relatedChatId: chatId,
      actorId: req.userId!,
    });
    sendToUser(uid, 'chat:updated', { chatId });
  }
  res.status(201).json({ chat: formatChatSummary(chatId, req.userId!) });
});

router.patch('/chats/:chatId', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  const mem = getMembership(chatId, req.userId!);
  if (!mem || (mem.role === 'member' && !mem.can_edit_info)) {
    res.status(403).json({ error: 'Not allowed to edit this group' });
    return;
  }
  const cur = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId) as Record<string, unknown>;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : String(cur.name ?? '');
  const description =
    typeof req.body?.description === 'string' ? req.body.description.slice(0, 400) : String(cur.description ?? '');
  const announcement =
    typeof req.body?.announcement === 'string' ? req.body.announcement.slice(0, 400) : String(cur.announcement ?? '');
  const avatarMediaId =
    req.body?.avatarMediaId !== undefined ? (req.body.avatarMediaId as string | null) : (cur.avatar_media_id as string | null);

  db.prepare(
    `UPDATE chats SET name = ?, description = ?, announcement = ?, avatar_media_id = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(name, description, announcement, avatarMediaId, chatId);

  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.json({ chat: formatChatSummary(chatId, req.userId!) });
});

router.post('/chats/:chatId/members', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  const mem = getMembership(chatId, req.userId!);
  if (!mem || (mem.role === 'member' && !mem.can_add_members)) {
    res.status(403).json({ error: 'Not allowed to add members' });
    return;
  }
  const userIds: string[] = Array.isArray(req.body?.userIds) ? req.body.userIds.map(String) : [];
  for (const uid of new Set(userIds)) {
    db.prepare(
      `INSERT OR IGNORE INTO chat_members (id, chat_id, user_id, role, can_send_messages, can_add_members, can_edit_info)
       VALUES (?, ?, ?, 'member', 1, 0, 0)`
    ).run(crypto.randomUUID(), chatId, uid);
    sendToUser(uid, 'chat:updated', { chatId });
  }
  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.json({ chat: formatChatSummary(chatId, req.userId!) });
});

router.patch('/chats/:chatId/members/:userId', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  const targetId = String(req.params.userId);
  const myMem = getMembership(chatId, req.userId!);
  if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
    res.status(403).json({ error: 'Admin permission required' });
    return;
  }
  const target = getMembership(chatId, targetId);
  if (!target || target.role === 'owner') {
    res.status(403).json({ error: 'Cannot modify this member' });
    return;
  }
  const role =
    myMem.role === 'owner' && (req.body?.role === 'admin' || req.body?.role === 'member')
      ? req.body.role
      : String(target.role);
  const canSend = req.body?.canSendMessages !== undefined ? (req.body.canSendMessages ? 1 : 0) : Number(target.can_send_messages);
  const canAdd = req.body?.canAddMembers !== undefined ? (req.body.canAddMembers ? 1 : 0) : Number(target.can_add_members);
  const canEdit = req.body?.canEditInfo !== undefined ? (req.body.canEditInfo ? 1 : 0) : Number(target.can_edit_info);

  db.prepare(
    `UPDATE chat_members SET role = ?, can_send_messages = ?, can_add_members = ?, can_edit_info = ?
     WHERE chat_id = ? AND user_id = ?`
  ).run(role, canSend, canAdd, canEdit, chatId, targetId);

  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.json({ chat: formatChatSummary(chatId, req.userId!) });
});

router.delete('/chats/:chatId/members/:userId', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  const targetId = String(req.params.userId);
  const myMem = getMembership(chatId, req.userId!);
  if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  db.prepare(`DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?`).run(chatId, targetId);
  sendToUser(targetId, 'chat:removed', { chatId });
  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.json({ ok: true });
});

router.post('/chats/:chatId/leave', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  db.prepare(`DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?`).run(chatId, req.userId!);
  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.json({ ok: true });
});

router.patch('/chats/:chatId/settings', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  if (!getMembership(chatId, req.userId!)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const parsed = chatSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }
  const p = parsed.data;
  if (p.isPinned !== undefined) {
    db.prepare(`UPDATE chat_members SET is_pinned = ? WHERE chat_id = ? AND user_id = ?`).run(
      p.isPinned ? 1 : 0,
      chatId,
      req.userId!
    );
  }
  if (p.isMuted !== undefined) {
    db.prepare(`UPDATE chat_members SET is_muted = ? WHERE chat_id = ? AND user_id = ?`).run(
      p.isMuted ? 1 : 0,
      chatId,
      req.userId!
    );
  }
  if (p.isArchived !== undefined) {
    db.prepare(`UPDATE chat_members SET is_archived = ? WHERE chat_id = ? AND user_id = ?`).run(
      p.isArchived ? 1 : 0,
      chatId,
      req.userId!
    );
  }

  const applyForAll = p.applyForAll !== false;
  const hasThemeChange =
    p.wallpaperType !== undefined ||
    p.wallpaperValue !== undefined ||
    p.wallpaperMediaId !== undefined ||
    p.wallpaperBrightness !== undefined ||
    p.outgoingColor !== undefined ||
    p.incomingColor !== undefined ||
    p.bubbleStyle !== undefined ||
    p.bubbleRadius !== undefined ||
    p.bubbleOpacity !== undefined ||
    p.useGradient !== undefined ||
    p.fontSize !== undefined ||
    p.chatSpacing !== undefined;

  if (p.resetCustomization) {
    if (applyForAll) {
      db.prepare(`DELETE FROM shared_chat_settings WHERE chat_id = ?`).run(chatId);
      db.prepare(`DELETE FROM chat_settings WHERE chat_id = ?`).run(chatId);
      const settings = formatChatSettings(req.userId!, chatId);
      broadcastToChat(chatId, 'chat:theme_updated', { chatId, settings });
      broadcastToChat(chatId, 'chat:updated', { chatId });
    } else {
      db.prepare(`DELETE FROM chat_settings WHERE user_id = ? AND chat_id = ?`).run(req.userId!, chatId);
    }
  } else if (hasThemeChange) {
    const cur = formatChatSettings(req.userId!, chatId);
    const nextWallpaperType = p.wallpaperType ?? cur.wallpaperType;
    const rawWallpaperValue =
      nextWallpaperType === 'custom' && p.wallpaperMediaId
        ? p.wallpaperMediaId
        : p.wallpaperValue !== undefined
          ? p.wallpaperValue
          : cur.wallpaperMediaId ?? cur.wallpaperValue;
    const nextBrightness = p.wallpaperBrightness ?? cur.wallpaperBrightness;
    const nextOut = p.outgoingColor ?? cur.outgoingColor;
    const nextIn = p.incomingColor ?? cur.incomingColor;
    const nextStyle = p.bubbleStyle ?? cur.bubbleStyle;
    const nextRadius = p.bubbleRadius ?? cur.bubbleRadius;
    const nextOpacity = p.bubbleOpacity ?? cur.bubbleOpacity;
    const nextGrad = (p.useGradient ?? cur.useGradient) ? 1 : 0;
    const nextFont = p.fontSize ?? cur.fontSize;
    const nextSpacing = p.chatSpacing ?? cur.chatSpacing;

    const upsertUserSettings = db.prepare(
      `INSERT INTO chat_settings (
         user_id, chat_id, wallpaper_type, wallpaper_value, wallpaper_brightness,
         outgoing_color, incoming_color, bubble_style, bubble_radius, bubble_opacity,
         use_gradient, font_size, chat_spacing, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, chat_id) DO UPDATE SET
         wallpaper_type = excluded.wallpaper_type,
         wallpaper_value = excluded.wallpaper_value,
         wallpaper_brightness = excluded.wallpaper_brightness,
         outgoing_color = excluded.outgoing_color,
         incoming_color = excluded.incoming_color,
         bubble_style = excluded.bubble_style,
         bubble_radius = excluded.bubble_radius,
         bubble_opacity = excluded.bubble_opacity,
         use_gradient = excluded.use_gradient,
         font_size = excluded.font_size,
         chat_spacing = excluded.chat_spacing,
         updated_at = datetime('now')`
    );

    if (applyForAll) {
      db.prepare(
        `INSERT INTO shared_chat_settings (
           chat_id, wallpaper_type, wallpaper_value, wallpaper_brightness,
           outgoing_color, incoming_color, bubble_style, bubble_radius, bubble_opacity,
           use_gradient, font_size, chat_spacing, updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(chat_id) DO UPDATE SET
           wallpaper_type = excluded.wallpaper_type,
           wallpaper_value = excluded.wallpaper_value,
           wallpaper_brightness = excluded.wallpaper_brightness,
           outgoing_color = excluded.outgoing_color,
           incoming_color = excluded.incoming_color,
           bubble_style = excluded.bubble_style,
           bubble_radius = excluded.bubble_radius,
           bubble_opacity = excluded.bubble_opacity,
           use_gradient = excluded.use_gradient,
           font_size = excluded.font_size,
           chat_spacing = excluded.chat_spacing,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      ).run(
        chatId,
        nextWallpaperType,
        rawWallpaperValue,
        nextBrightness,
        nextOut,
        nextIn,
        nextStyle,
        nextRadius,
        nextOpacity,
        nextGrad,
        nextFont,
        nextSpacing,
        req.userId!
      );

      const members = db
        .prepare(`SELECT user_id FROM chat_members WHERE chat_id = ?`)
        .all(chatId) as Array<{ user_id: string }>;
      for (const m of members) {
        upsertUserSettings.run(
          m.user_id,
          chatId,
          nextWallpaperType,
          rawWallpaperValue,
          nextBrightness,
          nextOut,
          nextIn,
          nextStyle,
          nextRadius,
          nextOpacity,
          nextGrad,
          nextFont,
          nextSpacing
        );
      }

      // Add a crisp WhatsApp-style system message notifying everyone in the chat
      const actor = db
        .prepare(`SELECT display_name FROM profiles WHERE id = ?`)
        .get(req.userId!) as { display_name?: string } | undefined;
      const sysId = crypto.randomUUID();
      const now = new Date().toISOString();
      const sysText = `قام ${actor?.display_name ?? 'أحد الأعضاء'} بتغيير خلفية وثيم المحادثة للجميع 🎨`;
      db.prepare(
        `INSERT INTO messages (id, chat_id, sender_id, type, content, status, created_at, updated_at)
         VALUES (?, ?, ?, 'system', ?, 'read', ?, ?)`
      ).run(sysId, chatId, req.userId!, sysText, now, now);
      db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, chatId);

      const sysRow = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(sysId) as Record<string, unknown>;
      const formattedSettings = formatChatSettings(req.userId!, chatId);
      broadcastToChat(chatId, 'chat:theme_updated', {
        chatId,
        settings: formattedSettings,
        changedByName: actor?.display_name ?? '',
      });
      broadcastToChat(chatId, 'message:created', {
        chatId,
        message: formatMessageRow(sysRow, req.userId!),
      });
      broadcastToChat(chatId, 'chat:updated', { chatId });
    } else {
      upsertUserSettings.run(
        req.userId!,
        chatId,
        nextWallpaperType,
        rawWallpaperValue,
        nextBrightness,
        nextOut,
        nextIn,
        nextStyle,
        nextRadius,
        nextOpacity,
        nextGrad,
        nextFont,
        nextSpacing
      );
    }
  }

  const settings = formatChatSettings(req.userId!, chatId);
  const chat = formatChatSummary(chatId, req.userId!);
  res.json({ chat, settings });
});

// -----------------------------------------------------------------------------
// Messages
// -----------------------------------------------------------------------------
router.get('/chats/:chatId/messages', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  if (!getMembership(chatId, req.userId!)) {
    res.status(403).json({ error: 'Not a member of this chat' });
    return;
  }
  const limit = Math.min(Math.max(Number(req.query.limit ?? 40), 1), 100);
  const before = typeof req.query.before === 'string' && req.query.before ? req.query.before : null;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const senderId = typeof req.query.senderId === 'string' ? req.query.senderId : '';
  const mediaType = typeof req.query.mediaType === 'string' ? req.query.mediaType : '';
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : '';

  const where: string[] = [
    'chat_id = ?',
    'NOT EXISTS (SELECT 1 FROM message_hidden_for hf WHERE hf.user_id = ? AND hf.message_id = messages.id)',
  ];
  const params: Array<string | number> = [chatId, req.userId!];
  if (before) {
    where.push('created_at < ?');
    params.push(before);
  }
  if (q) {
    where.push('(LOWER(content) LIKE ? OR LOWER(COALESCE(media_name, "")) LIKE ?)');
    params.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`);
  }
  if (senderId) {
    where.push('sender_id = ?');
    params.push(senderId);
  }
  if (mediaType) {
    where.push('type = ?');
    params.push(mediaType);
  }
  if (dateFrom) {
    where.push('date(created_at) >= date(?)');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('date(created_at) <= date(?)');
    params.push(dateTo);
  }

  const rows = db
    .prepare(`SELECT * FROM messages WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
    .all(...params, limit + 1) as Array<Record<string, unknown>>;

  const hasMore = rows.length > limit;
  const slice = (hasMore ? rows.slice(0, limit) : rows).reverse();
  const nextCursor = slice.length > 0 ? String(slice[0].created_at) : null;

  res.json({
    messages: slice.map((r) => formatMessageRow(r, req.userId!)),
    hasMore,
    nextCursor,
  });
});

router.post('/chats/:chatId/messages', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  const mem = getMembership(chatId, req.userId!);
  if (!mem || (mem.role === 'member' && !mem.can_send_messages)) {
    res.status(403).json({ error: 'You cannot send messages in this chat' });
    return;
  }
  const type = String(req.body?.type ?? 'text');
  if (!['text', 'image', 'video', 'audio', 'file', 'sticker'].includes(type)) {
    res.status(400).json({ error: 'Invalid message type' });
    return;
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.slice(0, 4000) : '';
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const waveform = Array.isArray(req.body?.mediaWaveform) ? JSON.stringify(req.body.mediaWaveform.slice(0, 80)) : null;

  db.prepare(
    `INSERT INTO messages (
       id, chat_id, sender_id, type, content, media_id, media_mime, media_name,
       media_size, media_duration, media_waveform, sticker_id, reply_to_id, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
  ).run(
    id,
    chatId,
    req.userId!,
    type,
    content,
    req.body?.mediaId ?? null,
    req.body?.mediaMime ?? null,
    req.body?.mediaName ?? null,
    req.body?.mediaSize ?? null,
    req.body?.mediaDuration ?? null,
    waveform,
    req.body?.stickerId ?? null,
    req.body?.replyToId ?? null,
    now,
    now
  );

  db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, chatId);

  if (type === 'sticker' && typeof req.body?.stickerId === 'string') {
    const cur = safeJsonArray(
      (db.prepare(`SELECT recent_stickers FROM user_settings WHERE user_id = ?`).get(req.userId!) as { recent_stickers?: string } | undefined)
        ?.recent_stickers
    );
    const next = [req.body.stickerId, ...cur.filter((s) => s !== req.body.stickerId)].slice(0, 20);
    db.prepare(`UPDATE user_settings SET recent_stickers = ? WHERE user_id = ?`).run(JSON.stringify(next), req.userId!);
  }

  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown>;
  const msg = formatMessageRow(row, req.userId!);
  broadcastToChat(chatId, 'message:created', { chatId, message: msg });
  broadcastToChat(chatId, 'chat:updated', { chatId });
  res.status(201).json({ message: msg });
});

router.patch('/messages/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row || String(row.sender_id) !== req.userId!) {
    res.status(403).json({ error: 'Cannot edit this message' });
    return;
  }
  const content = String(req.body?.content ?? '').slice(0, 4000);
  db.prepare(`UPDATE messages SET content = ?, is_edited = 1, updated_at = datetime('now') WHERE id = ?`).run(content, id);
  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown>;
  const msg = formatMessageRow(updated, req.userId!);
  broadcastToChat(String(row.chat_id), 'message:updated', { chatId: String(row.chat_id), message: msg });
  res.json({ message: msg });
});

router.delete('/messages/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const scope = req.query.scope === 'me' ? 'me' : 'everyone';
  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const mem = getMembership(String(row.chat_id), req.userId!);
  if (!mem) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  if (scope === 'me') {
    db.prepare(`INSERT OR IGNORE INTO message_hidden_for (user_id, message_id) VALUES (?, ?)`).run(
      req.userId!,
      id
    );
    sendToUser(req.userId!, 'chat:updated', { chatId: String(row.chat_id) });
    res.json({ ok: true, scope: 'me', messageId: id });
    return;
  }

  const isMod = mem.role === 'owner' || mem.role === 'admin';
  if (String(row.sender_id) !== req.userId! && !isMod) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  db.prepare(`UPDATE messages SET content = '', is_deleted = 1, media_id = NULL, sticker_id = NULL, updated_at = datetime('now') WHERE id = ?`).run(id);
  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown>;
  const msg = formatMessageRow(updated, req.userId!);
  broadcastToChat(String(row.chat_id), 'message:deleted', { chatId: String(row.chat_id), message: msg });
  broadcastToChat(String(row.chat_id), 'chat:updated', { chatId: String(row.chat_id) });
  res.json({ ok: true, scope: 'everyone', messageId: id });
});

router.post('/messages/:id/reactions', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const emoji = String(req.body?.emoji ?? '').slice(0, 12);
  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row || !getMembership(String(row.chat_id), req.userId!)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const existing = db
    .prepare(`SELECT id FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`)
    .get(id, req.userId!, emoji) as { id: string } | undefined;
  if (existing) {
    db.prepare(`DELETE FROM message_reactions WHERE id = ?`).run(existing.id);
  } else {
    db.prepare(`INSERT INTO message_reactions (id, message_id, user_id, emoji) VALUES (?, ?, ?, ?)`).run(
      crypto.randomUUID(),
      id,
      req.userId!,
      emoji
    );
  }
  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown>;
  const msg = formatMessageRow(updated, req.userId!);
  broadcastToChat(String(row.chat_id), 'message:updated', { chatId: String(row.chat_id), message: msg });
  res.json({ message: msg });
});

router.post('/messages/:id/pin', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row || !getMembership(String(row.chat_id), req.userId!)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const nextPin = row.is_pinned ? 0 : 1;
  db.prepare(`UPDATE messages SET is_pinned = ?, updated_at = datetime('now') WHERE id = ?`).run(nextPin, id);
  const updated = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown>;
  const msg = formatMessageRow(updated, req.userId!);
  broadcastToChat(String(row.chat_id), 'message:updated', { chatId: String(row.chat_id), message: msg });
  broadcastToChat(String(row.chat_id), 'chat:updated', { chatId: String(row.chat_id) });
  res.json({ message: msg });
});

router.post('/messages/:id/forward', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const src = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!src || !getMembership(String(src.chat_id), req.userId!)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const targetChatIds = Array.isArray(req.body?.targetChatIds) ? req.body.targetChatIds.map(String) : [];
  let forwarded = 0;
  for (const tid of targetChatIds.slice(0, 10)) {
    if (!getMembership(tid, req.userId!)) continue;
    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO messages (
         id, chat_id, sender_id, type, content, media_id, media_mime, media_name,
         media_size, media_duration, media_waveform, sticker_id, forwarded_from_id, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`
    ).run(
      newId,
      tid,
      req.userId!,
      String(src.type ?? 'text'),
      String(src.content ?? ''),
      (src.media_id as string | null) ?? null,
      (src.media_mime as string | null) ?? null,
      (src.media_name as string | null) ?? null,
      src.media_size !== null && src.media_size !== undefined ? Number(src.media_size) : null,
      src.media_duration !== null && src.media_duration !== undefined ? Number(src.media_duration) : null,
      (src.media_waveform as string | null) ?? null,
      (src.sticker_id as string | null) ?? null,
      id,
      now,
      now
    );
    db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, tid);
    const created = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(newId) as Record<string, unknown>;
    broadcastToChat(tid, 'message:created', { chatId: tid, message: formatMessageRow(created, req.userId!) });
    broadcastToChat(tid, 'chat:updated', { chatId: tid });
    forwarded++;
  }
  res.json({ ok: true, forwarded });
});

router.post('/chats/:chatId/read', requireAuth, (req: AuthRequest, res) => {
  const chatId = String(req.params.chatId);
  if (!getMembership(chatId, req.userId!)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const unread = db
    .prepare(
      `SELECT m.id FROM messages m
       LEFT JOIN message_reads mr ON mr.message_id = m.id AND mr.user_id = ?
       WHERE m.chat_id = ? AND m.sender_id <> ? AND mr.user_id IS NULL`
    )
    .all(req.userId!, chatId, req.userId!) as Array<{ id: string }>;

  for (const m of unread) {
    db.prepare(`INSERT OR IGNORE INTO message_reads (message_id, user_id) VALUES (?, ?)`).run(m.id, req.userId!);
    db.prepare(`UPDATE messages SET status = 'read' WHERE id = ?`).run(m.id);
  }
  if (unread.length > 0) {
    broadcastToChat(chatId, 'read:updated', { chatId, messageIds: unread.map((u) => u.id) });
    sendToUser(req.userId!, 'chat:updated', { chatId });
  }
  res.json({ ok: true, count: unread.length });
});

// -----------------------------------------------------------------------------
// Saved Messages, Stickers, Search, Notifications, Settings, Storage & Reports
// -----------------------------------------------------------------------------
router.get('/saved-messages', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT m.*, c.name AS chat_name, c.type AS chat_type
       FROM saved_messages sm
       JOIN messages m ON m.id = sm.message_id
       JOIN chats c ON c.id = m.chat_id
       WHERE sm.user_id = ? ORDER BY sm.created_at DESC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;
  res.json({
    saved: rows.map((r) => ({
      ...formatMessageRow(r, req.userId!),
      chatName: r.chat_name ? String(r.chat_name) : null,
      chatType: r.chat_type ? String(r.chat_type) : undefined,
    })),
  });
});

router.post('/saved-messages', requireAuth, (req: AuthRequest, res) => {
  const messageId = String(req.body?.messageId ?? '');
  const existing = db
    .prepare(`SELECT id FROM saved_messages WHERE user_id = ? AND message_id = ?`)
    .get(req.userId!, messageId) as { id: string } | undefined;
  if (existing) {
    db.prepare(`DELETE FROM saved_messages WHERE id = ?`).run(existing.id);
    res.json({ saved: false });
  } else {
    db.prepare(`INSERT INTO saved_messages (id, user_id, message_id) VALUES (?, ?, ?)`).run(
      crypto.randomUUID(),
      req.userId!,
      messageId
    );
    res.json({ saved: true });
  }
});

router.get('/stickers/packs', requireAuth, (req: AuthRequest, res) => {
  const settings = formatUserSettings(req.userId!);
  const favSet = new Set(settings.favoriteStickers);
  const packs = db
    .prepare(`SELECT * FROM sticker_packs WHERE is_builtin = 1 OR created_by = ? ORDER BY is_builtin DESC, created_at ASC`)
    .all(req.userId!) as Array<Record<string, unknown>>;
  const result = packs.map((p) => {
    const stickers = db
      .prepare(`SELECT * FROM stickers WHERE pack_id = ? ORDER BY created_at ASC`)
      .all(String(p.id)) as Array<Record<string, unknown>>;
    return {
      id: String(p.id),
      slug: p.slug ? String(p.slug) : null,
      name: String(p.name),
      category: String(p.category),
      isAnimated: Boolean(p.is_animated),
      isBuiltin: Boolean(p.is_builtin),
      stickers: stickers.map((s) => formatStickerRow(s, favSet)),
    };
  });
  res.json({ packs: result, favoriteIds: settings.favoriteStickers, recentIds: settings.recentStickers });
});

router.post('/stickers/custom', requireAuth, (req: AuthRequest, res) => {
  let pack = db
    .prepare(`SELECT id FROM sticker_packs WHERE created_by = ? AND is_builtin = 0 LIMIT 1`)
    .get(req.userId!) as { id: string } | undefined;
  if (!pack) {
    const pid = crypto.randomUUID();
    db.prepare(
      `INSERT INTO sticker_packs (id, name, category, is_animated, is_builtin, created_by) VALUES (?, 'My Stickers', 'custom', 0, 0, ?)`
    ).run(pid, req.userId!);
    pack = { id: pid };
  }
  const id = crypto.randomUUID();
  const label = String(req.body?.label ?? 'Sticker').trim().slice(0, 40) || 'Sticker';
  const keywords = String(req.body?.keywords ?? '').slice(0, 120);
  const svgMarkup =
    typeof req.body?.svgMarkup === 'string' && sanitizeSvgSnippet(req.body.svgMarkup)
      ? req.body.svgMarkup
      : null;
  const mediaId = typeof req.body?.mediaId === 'string' ? req.body.mediaId : null;
  db.prepare(
    `INSERT INTO stickers (id, pack_id, label, keywords, media_id, svg_markup, is_animated, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, pack.id, label, keywords, mediaId, svgMarkup, req.userId!);
  const row = db.prepare(`SELECT * FROM stickers WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(formatStickerRow(row));
});

router.post('/stickers/:id/favorite', requireAuth, (req: AuthRequest, res) => {
  const stickerId = String(req.params.id);
  const cur = formatUserSettings(req.userId!).favoriteStickers;
  const exists = cur.includes(stickerId);
  const next = exists ? cur.filter((x) => x !== stickerId) : [stickerId, ...cur].slice(0, 60);
  db.prepare(`UPDATE user_settings SET favorite_stickers = ? WHERE user_id = ?`).run(JSON.stringify(next), req.userId!);
  res.json({ isFavorite: !exists, favoriteIds: next });
});

router.get('/search', requireAuth, (req: AuthRequest, res) => {
  const raw = String(req.query.q ?? '').trim().replace(/^@/, '');
  if (!raw) {
    res.json({ users: [], chats: [], messages: [], media: [] });
    return;
  }
  const pattern = `%${raw.toLowerCase()}%`;
  const userRows = db
    .prepare(
      `SELECT * FROM profiles WHERE id <> ? AND (LOWER(username) LIKE ? OR LOWER(display_name) LIKE ?) LIMIT 20`
    )
    .all(req.userId!, pattern, pattern) as Array<Record<string, unknown>>;

  const chatRows = db
    .prepare(
      `SELECT c.id FROM chats c JOIN chat_members cm ON cm.chat_id = c.id
       WHERE cm.user_id = ? AND LOWER(COALESCE(c.name, '')) LIKE ? LIMIT 20`
    )
    .all(req.userId!, pattern) as Array<{ id: string }>;

  const msgRows = db
    .prepare(
      `SELECT m.*, c.name AS chat_name, c.type AS chat_type
       FROM messages m
       JOIN chat_members cm ON cm.chat_id = m.chat_id
       JOIN chats c ON c.id = m.chat_id
       WHERE cm.user_id = ? AND m.is_deleted = 0
         AND (LOWER(m.content) LIKE ? OR LOWER(COALESCE(m.media_name, '')) LIKE ?)
       ORDER BY m.created_at DESC LIMIT 30`
    )
    .all(req.userId!, pattern, pattern) as Array<Record<string, unknown>>;

  const formattedMsgs = msgRows.map((r) => ({
    ...formatMessageRow(r, req.userId!),
    chatName: r.chat_name ? String(r.chat_name) : null,
    chatType: r.chat_type ? String(r.chat_type) : undefined,
  }));

  res.json({
    users: userRows.map((r) => formatProfileRow(r, req.userId!)),
    chats: chatRows.map((c) => formatChatSummary(c.id, req.userId!)).filter(Boolean),
    messages: formattedMsgs.filter((m) => m.type === 'text' || m.type === 'sticker'),
    media: formattedMsgs.filter((m) => ['image', 'video', 'audio', 'file'].includes(m.type)),
  });
});

router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
    .all(req.userId!) as Array<Record<string, unknown>>;
  res.json({
    notifications: rows.map((r) => ({
      id: String(r.id),
      type: String(r.type),
      title: String(r.title),
      body: String(r.body ?? ''),
      relatedChatId: r.related_chat_id ? String(r.related_chat_id) : null,
      relatedMessageId: r.related_message_id ? String(r.related_message_id) : null,
      actorId: r.actor_id ? String(r.actor_id) : null,
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    })),
  });
});

router.post('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.userId!);
  res.json({ ok: true });
});

router.post('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(String(req.params.id), req.userId!);
  res.json({ ok: true });
});

router.get('/settings', requireAuth, (req: AuthRequest, res) => {
  res.json({ settings: formatUserSettings(req.userId!) });
});

router.patch('/settings', requireAuth, (req: AuthRequest, res) => {
  const parsed = userSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings' });
    return;
  }
  const cur = formatUserSettings(req.userId!);
  const p = parsed.data;
  db.prepare(
    `UPDATE user_settings SET
       language = ?, theme = ?, accent_color = ?, font_size = ?, bubble_preset = ?,
       last_seen_visibility = ?, online_visibility = ?, profile_visibility = ?,
       message_alerts = ?, group_alerts = ?, sound_enabled = ?,
       browser_notifications = ?, show_lock_preview = ?, auto_download_media = ?,
       updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    p.language ?? cur.language,
    p.theme ?? cur.theme,
    p.accentColor ?? cur.accentColor,
    p.fontSize ?? cur.fontSize,
    p.bubblePreset ?? cur.bubblePreset,
    p.lastSeenVisibility ?? cur.lastSeenVisibility,
    p.onlineVisibility ?? cur.onlineVisibility,
    p.profileVisibility ?? cur.profileVisibility,
    (p.messageAlerts ?? cur.messageAlerts) ? 1 : 0,
    (p.groupAlerts ?? cur.groupAlerts) ? 1 : 0,
    (p.soundEnabled ?? cur.soundEnabled) ? 1 : 0,
    (p.browserNotifications ?? cur.browserNotifications) ? 1 : 0,
    (p.showLockPreview ?? cur.showLockPreview) ? 1 : 0,
    (p.autoDownloadMedia ?? cur.autoDownloadMedia) ? 1 : 0,
    req.userId!
  );
  res.json({ settings: formatUserSettings(req.userId!) });
});

router.get('/storage/usage', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(`SELECT mime_type, size_bytes FROM media_objects WHERE owner_id = ?`)
    .all(req.userId!) as Array<{ mime_type: string; size_bytes: number }>;
  let images = 0;
  let videos = 0;
  let audio = 0;
  let files = 0;
  for (const r of rows) {
    if (r.mime_type.startsWith('image/')) images += r.size_bytes;
    else if (r.mime_type.startsWith('video/')) videos += r.size_bytes;
    else if (r.mime_type.startsWith('audio/')) audio += r.size_bytes;
    else files += r.size_bytes;
  }
  res.json({ images, videos, audio, files, totalBytes: images + videos + audio + files, totalCount: rows.length });
});

router.post('/reports', requireAuth, (req: AuthRequest, res) => {
  const id = crypto.randomUUID();
  const reason = String(req.body?.reason ?? 'other').trim().slice(0, 80) || 'other';
  const details = String(req.body?.details ?? '').trim().slice(0, 1000);
  db.prepare(
    `INSERT INTO reports (id, reporter_id, target_user_id, target_chat_id, target_message_id, reason, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.userId!,
    req.body?.targetUserId ?? null,
    req.body?.targetChatId ?? null,
    req.body?.targetMessageId ?? null,
    reason,
    details
  );
  res.status(201).json({ ok: true, id });
});

export default router;
