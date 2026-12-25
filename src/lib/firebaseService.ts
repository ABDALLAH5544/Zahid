import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  increment,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  persistenceReady,
} from './firebase';
import { BUILTIN_STICKER_PACKS, findBuiltinStickerById } from '../data/builtinStickers';
import type {
  AppNotification,
  ChatMember,
  ChatSettings,
  ChatSummary,
  Contact,
  ContactRequest,
  Language,
  Message,
  MessageType,
  Profile,
  Reaction,
  ReplyPreview,
  SearchUser,
  Sticker,
  StickerPack,
  StorageUsage,
  UserSettings,
} from '../types';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  language: 'ar',
  theme: 'dark',
  accentColor: '#7961F2',
  fontSize: 'md',
  bubblePreset: 'classic',
  lastSeenVisibility: 'everyone',
  onlineVisibility: 'everyone',
  profileVisibility: 'everyone',
  messageAlerts: true,
  groupAlerts: true,
  soundEnabled: true,
  browserNotifications: false,
  showLockPreview: false,
  autoDownloadMedia: true,
  favoriteStickers: [],
  recentStickers: [],
};

export const DEFAULT_CHAT_SETTINGS: ChatSettings = {
  wallpaperType: 'default',
  wallpaperValue: '',
  wallpaperMediaId: null,
  wallpaperBrightness: 100,
  outgoingColor: '#7961F2',
  incomingColor: '#151F30',
  bubbleStyle: 'rounded',
  bubbleRadius: 18,
  bubbleOpacity: 100,
  useGradient: true,
  fontSize: 'md',
  chatSpacing: 'comfortable',
};

// In-memory cache of public profiles to reduce redundant Firestore reads
const profileCache = new Map<string, Profile>();

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function getCurrentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  return uid;
}

function makeDirectChatId(uidA: string, uidB: string): string {
  return `dm_${[uidA, uidB].sort().join('_')}`;
}

function makeSavedChatId(uid: string): string {
  return `saved_${uid}`;
}

function makeContactRequestId(senderId: string, receiverId: string): string {
  return `${senderId}_${receiverId}`;
}

function makeRandomId(prefix = 'id'): string {
  const raw = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${raw}`.slice(0, 64);
}

function mapPublicProfile(data: DocumentData, fallbackId: string): Profile {
  const id = String(data.id ?? fallbackId);
  const p: Profile = {
    id,
    username: String(data.username ?? ''),
    displayName: String(data.displayName ?? ''),
    avatarUrl: data.avatarUrl ? String(data.avatarUrl) : null,
    avatarMediaId: data.avatarMediaId ? String(data.avatarMediaId) : null,
    bio: String(data.bio ?? ''),
    profileTheme: String(data.profileTheme ?? '#7961F2'),
    isOnline: Boolean(data.isOnline),
    lastSeen: data.lastSeen ? toIso(data.lastSeen) : null,
    createdAt: toIso(data.createdAt),
  };
  profileCache.set(id, p);
  return p;
}

function mapUserSettings(data: DocumentData | undefined): UserSettings {
  if (!data) return { ...DEFAULT_USER_SETTINGS };
  return {
    language: data.language === 'en' ? 'en' : 'ar',
    theme: data.theme === 'light' ? 'light' : 'dark',
    accentColor: typeof data.accentColor === 'string' ? data.accentColor : '#7961F2',
    fontSize: data.fontSize === 'sm' || data.fontSize === 'lg' ? data.fontSize : 'md',
    bubblePreset: 'classic',
    lastSeenVisibility:
      data.lastSeenVisibility === 'contacts' || data.lastSeenVisibility === 'nobody' ? data.lastSeenVisibility : 'everyone',
    onlineVisibility:
      data.onlineVisibility === 'contacts' || data.onlineVisibility === 'nobody' ? data.onlineVisibility : 'everyone',
    profileVisibility:
      data.profileVisibility === 'contacts' || data.profileVisibility === 'nobody' ? data.profileVisibility : 'everyone',
    messageAlerts: data.messageAlerts !== false,
    groupAlerts: data.groupAlerts !== false,
    soundEnabled: data.soundEnabled !== false,
    browserNotifications: Boolean(data.browserNotifications),
    showLockPreview: Boolean(data.showLockPreview),
    autoDownloadMedia: data.autoDownloadMedia !== false,
    favoriteStickers: Array.isArray(data.favoriteStickers) ? data.favoriteStickers.map(String) : [],
    recentStickers: Array.isArray(data.recentStickers) ? data.recentStickers.map(String) : [],
  };
}

function mapChatSettings(data: DocumentData | undefined): ChatSettings {
  if (!data) return { ...DEFAULT_CHAT_SETTINGS };
  return {
    wallpaperType: ['default', 'solid', 'gradient', 'builtin', 'custom'].includes(data.wallpaperType)
      ? data.wallpaperType
      : 'default',
    wallpaperValue: typeof data.wallpaperValue === 'string' ? data.wallpaperValue : '',
    wallpaperMediaId: data.wallpaperMediaId ? String(data.wallpaperMediaId) : null,
    wallpaperBrightness: typeof data.wallpaperBrightness === 'number' ? data.wallpaperBrightness : 100,
    outgoingColor: typeof data.outgoingColor === 'string' ? data.outgoingColor : '#7961F2',
    incomingColor: typeof data.incomingColor === 'string' ? data.incomingColor : '#151F30',
    bubbleStyle: ['rounded', 'sharp', 'pill', 'classic'].includes(data.bubbleStyle) ? data.bubbleStyle : 'rounded',
    bubbleRadius: typeof data.bubbleRadius === 'number' ? data.bubbleRadius : 18,
    bubbleOpacity: typeof data.bubbleOpacity === 'number' ? data.bubbleOpacity : 100,
    useGradient: data.useGradient !== false,
    fontSize: data.fontSize === 'sm' || data.fontSize === 'lg' ? data.fontSize : 'md',
    chatSpacing:
      data.chatSpacing === 'compact' || data.chatSpacing === 'spacious' ? data.chatSpacing : 'comfortable',
  };
}

function mapReactions(raw: unknown, currentUid: string): Reaction[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  const out: Reaction[] = [];
  for (const [emoji, list] of Object.entries(obj)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const userIds = list.map(String);
    out.push({
      emoji,
      count: userIds.length,
      reactedByMe: userIds.includes(currentUid),
      userIds,
    });
  }
  return out;
}

function mapMessage(docId: string, data: DocumentData, currentUid: string, savedSet?: Set<string>): Message {
  const senderId = data.senderId ? String(data.senderId) : null;
  const senderProfile = senderId ? profileCache.get(senderId) ?? null : null;
  const fallbackSender: Profile | null = senderId
    ? senderProfile ?? {
        id: senderId,
        username: '',
        displayName: String(data.senderName ?? ''),
        avatarUrl: null,
        avatarMediaId: null,
        bio: '',
        profileTheme: '#7961F2',
        isOnline: false,
        lastSeen: null,
        createdAt: toIso(data.createdAt),
      }
    : null;

  const sticker: Sticker | null = data.stickerId
    ? {
        id: String(data.stickerId),
        label: String(data.stickerLabel ?? ''),
        svgMarkup: data.stickerSvgMarkup ? String(data.stickerSvgMarkup) : null,
        mediaUrl: data.stickerMediaUrl ? String(data.stickerMediaUrl) : null,
        isAnimated: Boolean(data.stickerIsAnimated),
      }
    : null;

  const replyTo: ReplyPreview | null =
    data.replyTo && typeof data.replyTo === 'object'
      ? {
          id: String(data.replyTo.id ?? ''),
          type: (data.replyTo.type as MessageType) ?? 'text',
          content: String(data.replyTo.content ?? ''),
          isDeleted: Boolean(data.replyTo.isDeleted),
          mediaName: data.replyTo.mediaName ? String(data.replyTo.mediaName) : null,
          senderName: String(data.replyTo.senderName ?? ''),
        }
      : null;

  const readBy = Array.isArray(data.readBy) ? data.readBy.map(String) : [];
  const status: 'sent' | 'delivered' | 'read' =
    readBy.some((id) => id !== senderId) || data.status === 'read'
      ? 'read'
      : data.status === 'delivered'
        ? 'delivered'
        : 'sent';

  return {
    id: docId,
    chatId: String(data.chatId ?? ''),
    senderId,
    sender: fallbackSender,
    type: (data.type as MessageType) ?? 'text',
    content: String(data.content ?? ''),
    mediaUrl: data.mediaUrl ? String(data.mediaUrl) : null,
    mediaId: data.mediaId ? String(data.mediaId) : null,
    mediaMime: data.mediaMime ? String(data.mediaMime) : null,
    mediaName: data.mediaName ? String(data.mediaName) : null,
    mediaSize: typeof data.mediaSize === 'number' ? data.mediaSize : null,
    mediaDuration: typeof data.mediaDuration === 'number' ? data.mediaDuration : null,
    mediaWaveform: Array.isArray(data.mediaWaveform) ? data.mediaWaveform.map(Number) : null,
    sticker,
    replyTo,
    forwardedFromId: data.forwardedFromId ? String(data.forwardedFromId) : null,
    isPinned: Boolean(data.isPinned),
    isEdited: Boolean(data.isEdited),
    isDeleted: Boolean(data.isDeleted),
    isSaved: savedSet ? savedSet.has(docId) : false,
    status,
    reactions: mapReactions(data.reactions, currentUid),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function summarizeMessage(type: MessageType, content: string, mediaName?: string | null): string {
  if (type === 'image') return '📷 صورة';
  if (type === 'video') return '🎬 فيديو';
  if (type === 'audio') return '🎙️ رسالة صوتية';
  if (type === 'sticker') return '✨ ملصق';
  if (type === 'file') return mediaName ? `📎 ${mediaName}`.slice(0, 180) : '📎 ملف';
  return content.replace(/\s+/g, ' ').trim().slice(0, 180);
}

async function fetchProfileCached(uid: string, forceRefresh = false): Promise<Profile | null> {
  if (!forceRefresh && profileCache.has(uid)) return profileCache.get(uid)!;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    return mapPublicProfile(snap.data(), snap.id);
  } catch {
    return null;
  }
}

async function setOnlineStatus(uid: string, isOnline: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      isOnline,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

// -----------------------------------------------------------------------------
// Username + Password Auth (Firebase Email/Password backed by synthetic email)
// -----------------------------------------------------------------------------
function usernameToAuthEmail(username: string): string {
  const lower = username.trim().replace(/^@/, '').toLowerCase();
  return `${lower}@users.zahidwats.app`;
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  if (code === 'auth/operation-not-allowed') {
    return 'يجب تفعيل خيار Email/Password من لوحة Firebase (Authentication > Sign-in method > Email/Password) ليعمل التسجيل باليوزر والباسورد.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'اسم المستخدم محجوز بالفعل، اختر اسمًا آخر.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  ) {
    return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور ضعيفة، يجب أن لا تقل عن 8 أحرف.';
  }
  if (code === 'auth/too-many-requests') {
    return 'محاولات كثيرة متتالية، انتظر قليلًا ثم حاول مرة أخرى.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'لأمانك، سجّل الدخول مرة أخرى قبل تنفيذ هذا الإجراء.';
  }
  return err instanceof Error ? err.message : 'حدث خطأ غير متوقع';
}

export async function checkUsernameAvailable(username: string): Promise<{ available: boolean; valid: boolean }> {
  const clean = username.trim().replace(/^@/, '');
  const valid = /^[a-zA-Z0-9_]{3,24}$/.test(clean);
  if (!valid) return { available: false, valid: false };
  const lower = clean.toLowerCase();
  try {
    const snap = await getDoc(doc(db, 'usernames', lower));
    if (!snap.exists()) return { available: true, valid: true };
    return { available: snap.data().uid === auth.currentUser?.uid, valid: true };
  } catch {
    return { available: true, valid: true };
  }
}

export async function registerWithUsernameFirebase(payload: {
  username: string;
  displayName: string;
  password: string;
  language: Language;
}): Promise<{ user: Profile; settings: UserSettings }> {
  await persistenceReady;
  const clean = payload.username.trim().replace(/^@/, '');
  const lower = clean.toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(clean)) {
    throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 24 حرفًا إنجليزيًا أو أرقامًا أو _');
  }
  if (payload.password.length < 8) {
    throw new Error('كلمة المرور يجب أن لا تقل عن 8 أحرف');
  }

  // Check reservation first (safe single-doc lookup)
  try {
    const existingUsername = await getDoc(doc(db, 'usernames', lower));
    if (existingUsername.exists()) {
      throw new Error('اسم المستخدم محجوز بالفعل، اختر اسمًا آخر.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('محجوز')) throw err;
  }

  const syntheticEmail = usernameToAuthEmail(lower);
  let uid = '';
  try {
    const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, payload.password);
    uid = cred.user.uid;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }

  const savedChatId = makeSavedChatId(uid);
  const batch = writeBatch(db);

  batch.set(doc(db, 'usernames', lower), {
    uid,
    username: clean,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicProfiles', uid), {
    id: uid,
    username: clean,
    usernameLower: lower,
    displayName: payload.displayName.trim().slice(0, 64),
    bio: '',
    profileTheme: '#7961F2',
    avatarUrl: null,
    avatarMediaId: null,
    isOnline: true,
    lastSeen: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const settingsData = {
    uid,
    email: syntheticEmail,
    language: payload.language,
    theme: 'dark' as const,
    accentColor: '#7961F2',
    fontSize: 'md' as const,
    lastSeenVisibility: 'everyone' as const,
    onlineVisibility: 'everyone' as const,
    profileVisibility: 'everyone' as const,
    messageAlerts: true,
    groupAlerts: true,
    soundEnabled: true,
    browserNotifications: false,
    showLockPreview: false,
    autoDownloadMedia: true,
    favoriteStickers: [],
    recentStickers: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'users', uid), settingsData);

  batch.set(doc(db, 'chats', savedChatId), {
    type: 'saved',
    name: 'Saved Messages',
    description: '',
    announcement: '',
    createdBy: uid,
    lastMessagePreview: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'chats', savedChatId, 'members', uid), {
    userId: uid,
    role: 'owner',
    canSendMessages: true,
    canAddMembers: false,
    canEditInfo: true,
    isPinned: false,
    isMuted: true,
    isArchived: false,
    isTyping: false,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'userChats', uid, 'items', savedChatId), {
    chatId: savedChatId,
    type: 'saved',
    name: 'Saved Messages',
    isPinned: false,
    isMuted: true,
    isArchived: false,
    unreadCount: 0,
    lastMessagePreview: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `register/${uid}`);
  }

  const profile: Profile = {
    id: uid,
    username: clean,
    displayName: payload.displayName.trim().slice(0, 64),
    avatarUrl: null,
    avatarMediaId: null,
    bio: '',
    profileTheme: '#7961F2',
    isOnline: true,
    lastSeen: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  profileCache.set(uid, profile);

  return { user: profile, settings: mapUserSettings(settingsData) };
}

export async function loginWithUsernameFirebase(payload: {
  username: string;
  password: string;
}): Promise<{ user: Profile; settings: UserSettings }> {
  await persistenceReady;
  const clean = payload.username.trim().replace(/^@/, '');
  if (!clean || !payload.password) {
    throw new Error('أدخل اسم المستخدم وكلمة المرور');
  }
  const syntheticEmail = usernameToAuthEmail(clean);
  let uid = '';
  try {
    const cred = await signInWithEmailAndPassword(auth, syntheticEmail, payload.password);
    uid = cred.user.uid;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }

  const [pubSnap, privSnap] = await Promise.all([
    getDoc(doc(db, 'publicProfiles', uid)),
    getDoc(doc(db, 'users', uid)),
  ]);
  if (!pubSnap.exists()) {
    throw new Error('لم يتم العثور على بيانات الحساب.');
  }
  await setOnlineStatus(uid, true);
  const profile = mapPublicProfile(pubSnap.data(), uid);
  const settings = mapUserSettings(privSnap.exists() ? privSnap.data() : undefined);
  return { user: { ...profile, isOnline: true }, settings };
}

export async function changePasswordFirebase(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) throw new Error('Not authenticated');
  if (newPassword.length < 8) throw new Error('كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف');
  try {
    const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    await updatePassword(fbUser, newPassword);
    return { ok: true };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function logoutFirebase(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (uid) {
    await setOnlineStatus(uid, false);
  }
  profileCache.clear();
  await signOut(auth);
}

export async function deleteAccountFirebase(password: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) throw new Error('Not authenticated');
  try {
    const credential = EmailAuthProvider.credential(fbUser.email, password);
    await reauthenticateWithCredential(fbUser, credential);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
  const uid = fbUser.uid;
  const pubSnap = await getDoc(doc(db, 'publicProfiles', uid));
  const batch = writeBatch(db);
  if (pubSnap.exists()) {
    const uname = String(pubSnap.data().usernameLower ?? '');
    if (uname) batch.delete(doc(db, 'usernames', uname));
  }
  batch.delete(doc(db, 'publicProfiles', uid));
  batch.delete(doc(db, 'users', uid));
  await batch.commit();
  await deleteUser(fbUser);
  profileCache.clear();
}

// -----------------------------------------------------------------------------
// Profile & User Search
// -----------------------------------------------------------------------------
export async function updateProfileFirebase(payload: {
  displayName?: string;
  bio?: string;
  profileTheme?: string;
  avatarUrl?: string | null;
  avatarMediaId?: string | null;
}): Promise<{ user: Profile }> {
  const uid = getCurrentUid();
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.displayName !== undefined) patch.displayName = payload.displayName.trim().slice(0, 64);
  if (payload.bio !== undefined) patch.bio = payload.bio.slice(0, 240);
  if (payload.profileTheme !== undefined) patch.profileTheme = payload.profileTheme;
  if (payload.avatarUrl !== undefined) patch.avatarUrl = payload.avatarUrl;
  if (payload.avatarMediaId !== undefined) patch.avatarMediaId = payload.avatarMediaId;

  try {
    await updateDoc(doc(db, 'publicProfiles', uid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
  const updated = await fetchProfileCached(uid, true);
  if (!updated) throw new Error('Profile not found');
  return { user: updated };
}

export async function searchUsersFirebase(q: string): Promise<{ users: SearchUser[] }> {
  const uid = getCurrentUid();
  const clean = q.trim().replace(/^@/, '').toLowerCase();
  if (!clean) return { users: [] };

  const [prefixSnap, recentSnap, contactsSnap, blockedSnap, outReqSnap, inReqSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'publicProfiles'),
        where('usernameLower', '>=', clean),
        where('usernameLower', '<=', `${clean}\uf8ff`),
        orderBy('usernameLower'),
        limit(25)
      )
    ),
    getDocs(query(collection(db, 'publicProfiles'), orderBy('usernameLower'), limit(50))),
    getDocs(query(collection(db, 'contacts', uid, 'items'), limit(200))),
    getDocs(query(collection(db, 'blockedUsers', uid, 'items'), limit(200))),
    getDocs(query(collection(db, 'contactRequests'), where('senderId', '==', uid), where('status', '==', 'pending'), limit(50))),
    getDocs(query(collection(db, 'contactRequests'), where('receiverId', '==', uid), where('status', '==', 'pending'), limit(50))),
  ]);

  const contactIds = new Set(contactsSnap.docs.map((d) => d.id));
  const blockedIds = new Set(blockedSnap.docs.map((d) => d.id));
  const pendingMap = new Map<string, { id: string; direction: 'incoming' | 'outgoing' }>();
  outReqSnap.docs.forEach((d) => pendingMap.set(String(d.data().receiverId), { id: d.id, direction: 'outgoing' }));
  inReqSnap.docs.forEach((d) => pendingMap.set(String(d.data().senderId), { id: d.id, direction: 'incoming' }));

  const seen = new Set<string>();
  const users: SearchUser[] = [];

  for (const d of [...prefixSnap.docs, ...recentSnap.docs]) {
    if (d.id === uid || seen.has(d.id)) continue;
    const p = mapPublicProfile(d.data(), d.id);
    if (
      p.username.toLowerCase().includes(clean) ||
      p.displayName.toLowerCase().includes(clean)
    ) {
      seen.add(d.id);
      users.push({
        ...p,
        isContact: contactIds.has(p.id),
        isBlocked: blockedIds.has(p.id),
        pendingRequest: pendingMap.get(p.id) ?? null,
      });
    }
  }
  return { users };
}

// -----------------------------------------------------------------------------
// Contacts, Requests & Blocking
// -----------------------------------------------------------------------------
export async function getContactsFirebase(): Promise<{ contacts: Contact[] }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'contacts', uid, 'items'), limit(200)));
  const contacts: Contact[] = [];
  for (const d of snap.docs) {
    const p = await fetchProfileCached(d.id);
    if (!p) continue;
    contacts.push({
      ...p,
      nickname: d.data().nickname ? String(d.data().nickname) : null,
      addedAt: toIso(d.data().addedAt),
    });
  }
  return { contacts };
}

export async function getContactRequestsFirebase(): Promise<{ incoming: ContactRequest[]; outgoing: ContactRequest[] }> {
  const uid = getCurrentUid();
  const [inSnap, outSnap] = await Promise.all([
    getDocs(query(collection(db, 'contactRequests'), where('receiverId', '==', uid), where('status', '==', 'pending'), limit(50))),
    getDocs(query(collection(db, 'contactRequests'), where('senderId', '==', uid), where('status', '==', 'pending'), limit(50))),
  ]);

  const incoming: ContactRequest[] = [];
  for (const d of inSnap.docs) {
    const p = await fetchProfileCached(String(d.data().senderId));
    if (!p) continue;
    incoming.push({ id: d.id, status: 'pending', createdAt: toIso(d.data().createdAt), user: p });
  }
  const outgoing: ContactRequest[] = [];
  for (const d of outSnap.docs) {
    const p = await fetchProfileCached(String(d.data().receiverId));
    if (!p) continue;
    outgoing.push({ id: d.id, status: 'pending', createdAt: toIso(d.data().createdAt), user: p });
  }
  return { incoming, outgoing };
}

export async function sendContactRequestFirebase(targetUserId: string): Promise<{ ok: boolean; accepted?: boolean; alreadyContact?: boolean }> {
  const uid = getCurrentUid();
  if (targetUserId === uid) throw new Error('Cannot add yourself');

  const existingContact = await getDoc(doc(db, 'contacts', uid, 'items', targetUserId));
  if (existingContact.exists()) return { ok: true, alreadyContact: true };

  // If peer already sent us a pending request, accept it immediately!
  const reverseReqId = makeContactRequestId(targetUserId, uid);
  const reverseSnap = await getDoc(doc(db, 'contactRequests', reverseReqId));
  if (reverseSnap.exists() && reverseSnap.data().status === 'pending') {
    await respondContactRequestFirebase(reverseReqId, 'accept');
    return { ok: true, accepted: true };
  }

  const reqId = makeContactRequestId(uid, targetUserId);
  const me = await fetchProfileCached(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'contactRequests', reqId), {
    senderId: uid,
    receiverId: targetUserId,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', targetUserId, 'items', makeRandomId('nt')), {
    type: 'contact_request',
    title: me?.displayName ?? 'طلب تواصل جديد',
    body: `@${me?.username ?? 'user'} أرسل لك طلب إضافة`,
    actorId: uid,
    isRead: false,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  return { ok: true };
}

export async function respondContactRequestFirebase(reqId: string, action: 'accept' | 'reject'): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  const reqRef = doc(db, 'contactRequests', reqId);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) throw new Error('Request not found');
  const data = reqSnap.data();
  const senderId = String(data.senderId);
  if (String(data.receiverId) !== uid) throw new Error('Unauthorized');

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: action === 'accept' ? 'accepted' : 'rejected',
    updatedAt: serverTimestamp(),
  });

  if (action === 'accept') {
    batch.set(doc(db, 'contacts', uid, 'items', senderId), {
      contactId: senderId,
      addedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contacts', senderId, 'items', uid), {
      contactId: uid,
      addedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return { ok: true };
}

export async function removeContactFirebase(peerId: string): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  await deleteDoc(doc(db, 'contacts', uid, 'items', peerId));
  return { ok: true };
}

export async function getBlockedFirebase(): Promise<{ blocked: Profile[] }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'blockedUsers', uid, 'items'), limit(200)));
  const blocked: Profile[] = [];
  for (const d of snap.docs) {
    const p = await fetchProfileCached(d.id);
    if (p) blocked.push(p);
  }
  return { blocked };
}

export async function blockUserFirebase(targetUserId: string): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  await setDoc(doc(db, 'blockedUsers', uid, 'items', targetUserId), {
    blockedId: targetUserId,
    createdAt: serverTimestamp(),
  });
  return { ok: true };
}

export async function unblockUserFirebase(targetUserId: string): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  await deleteDoc(doc(db, 'blockedUsers', uid, 'items', targetUserId));
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Chats Hydration & Live Subscriptions
// -----------------------------------------------------------------------------
async function buildChatSummary(chatId: string, uid: string): Promise<ChatSummary | null> {
  const chatSnap = await getDoc(doc(db, 'chats', chatId));
  if (!chatSnap.exists()) return null;
  const cd = chatSnap.data();

  const [membersSnap, settingsSnap] = await Promise.all([
    getDocs(query(collection(db, 'chats', chatId, 'members'), limit(100))),
    getDoc(doc(db, 'chats', chatId, 'chatSettings', uid)),
  ]);

  const members: ChatMember[] = [];
  let myDoc: DocumentData | null = null;
  let otherUser: ChatMember | null = null;

  for (const md of membersSnap.docs) {
    const mdata = md.data();
    const profile = (await fetchProfileCached(md.id)) ?? {
      id: md.id,
      username: '',
      displayName: 'User',
      avatarUrl: null,
      avatarMediaId: null,
      bio: '',
      profileTheme: '#7961F2',
      isOnline: false,
      lastSeen: null,
      createdAt: toIso(mdata.joinedAt),
    };
    const memberObj: ChatMember = {
      ...profile,
      role: (mdata.role as 'owner' | 'admin' | 'member') ?? 'member',
      canSendMessages: mdata.canSendMessages !== false,
      canAddMembers: Boolean(mdata.canAddMembers),
      canEditInfo: Boolean(mdata.canEditInfo),
      joinedAt: toIso(mdata.joinedAt),
    };
    members.push(memberObj);
    if (md.id === uid) myDoc = mdata;
    else if (cd.type === 'private') otherUser = memberObj;
  }

  let blockedByMe = false;
  let blockedMe = false;
  if (cd.type === 'private' && otherUser) {
    const [b1, b2] = await Promise.all([
      getDoc(doc(db, 'blockedUsers', uid, 'items', otherUser.id)).catch(() => null),
      getDoc(doc(db, 'blockedUsers', otherUser.id, 'items', uid)).catch(() => null),
    ]);
    blockedByMe = Boolean(b1?.exists());
    blockedMe = Boolean(b2?.exists());
  }

  const pointerSnap = await getDoc(doc(db, 'userChats', uid, 'items', chatId));
  const pdata = pointerSnap.exists() ? pointerSnap.data() : {};

  const lastMessage: Message | null = cd.lastMessagePreview
    ? {
        id: 'last',
        chatId,
        senderId: cd.lastMessageSenderId ? String(cd.lastMessageSenderId) : null,
        sender: null,
        type: 'text',
        content: String(cd.lastMessagePreview),
        mediaUrl: null,
        mediaId: null,
        mediaMime: null,
        mediaName: null,
        mediaSize: null,
        mediaDuration: null,
        mediaWaveform: null,
        sticker: null,
        replyTo: null,
        forwardedFromId: null,
        isPinned: false,
        isEdited: false,
        isDeleted: false,
        isSaved: false,
        status: 'sent',
        reactions: [],
        createdAt: toIso(cd.lastMessageAt ?? cd.updatedAt),
        updatedAt: toIso(cd.updatedAt),
      }
    : null;

  const pinnedMessage: Message | null = cd.pinnedMessageId
    ? {
        id: String(cd.pinnedMessageId),
        chatId,
        senderId: null,
        sender: null,
        type: 'text',
        content: String(cd.pinnedMessagePreview ?? ''),
        mediaUrl: null,
        mediaId: null,
        mediaMime: null,
        mediaName: null,
        mediaSize: null,
        mediaDuration: null,
        mediaWaveform: null,
        sticker: null,
        replyTo: null,
        forwardedFromId: null,
        isPinned: true,
        isEdited: false,
        isDeleted: false,
        isSaved: false,
        status: 'read',
        reactions: [],
        createdAt: toIso(cd.updatedAt),
        updatedAt: toIso(cd.updatedAt),
      }
    : null;

  const resolvedName =
    cd.type === 'private' && otherUser
      ? otherUser.displayName
      : cd.type === 'saved'
        ? 'Saved Messages'
        : String(cd.name ?? '');

  return {
    id: chatId,
    type: cd.type as 'private' | 'group' | 'saved',
    name: resolvedName,
    description: String(cd.description ?? ''),
    announcement: String(cd.announcement ?? ''),
    avatarUrl: cd.type === 'private' && otherUser ? otherUser.avatarUrl : cd.avatarUrl ? String(cd.avatarUrl) : null,
    avatarMediaId: cd.avatarMediaId ? String(cd.avatarMediaId) : null,
    otherUser,
    members,
    myRole: (myDoc?.role as 'owner' | 'admin' | 'member') ?? 'member',
    canSendMessages: myDoc?.canSendMessages !== false,
    canAddMembers: Boolean(myDoc?.canAddMembers),
    canEditInfo: Boolean(myDoc?.canEditInfo),
    isPinned: Boolean(pdata.isPinned ?? myDoc?.isPinned),
    isMuted: Boolean(pdata.isMuted ?? myDoc?.isMuted),
    isArchived: Boolean(pdata.isArchived ?? myDoc?.isArchived),
    blockedByMe,
    blockedMe,
    unreadCount: typeof pdata.unreadCount === 'number' ? pdata.unreadCount : 0,
    lastMessage,
    pinnedMessage,
    settings: mapChatSettings(settingsSnap.exists() ? settingsSnap.data() : undefined),
    createdAt: toIso(cd.createdAt),
    updatedAt: toIso(cd.updatedAt),
  };
}

export async function getChatsFirebase(): Promise<{ chats: ChatSummary[] }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'userChats', uid, 'items'), orderBy('updatedAt', 'desc'), limit(80)));
  const summaries = await Promise.all(snap.docs.map((d) => buildChatSummary(d.id, uid).catch(() => null)));
  return { chats: summaries.filter((c): c is ChatSummary => c !== null) };
}

export async function getChatFirebase(chatId: string): Promise<{ chat: ChatSummary }> {
  const uid = getCurrentUid();
  const summary = await buildChatSummary(chatId, uid);
  if (!summary) throw new Error('Chat not found');
  return { chat: summary };
}

export function subscribeUserChatsFirebase(
  uid: string,
  onChats: (chats: ChatSummary[]) => void
): Unsubscribe {
  const q = query(collection(db, 'userChats', uid, 'items'), orderBy('updatedAt', 'desc'), limit(80));
  return onSnapshot(
    q,
    async (snap) => {
      try {
        const summaries = await Promise.all(snap.docs.map((d) => buildChatSummary(d.id, uid).catch(() => null)));
        onChats(summaries.filter((c): c is ChatSummary => c !== null));
      } catch {
        // non-fatal
      }
    },
    (error) => {
      console.error('userChats subscription error:', error);
    }
  );
}

export async function openSavedChatFirebase(): Promise<{ chat: ChatSummary }> {
  const uid = getCurrentUid();
  const chatId = makeSavedChatId(uid);
  const existing = await getDoc(doc(db, 'chats', chatId));
  if (!existing.exists()) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'chats', chatId), {
      type: 'saved',
      name: 'Saved Messages',
      description: '',
      announcement: '',
      createdBy: uid,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', uid), {
      userId: uid,
      role: 'owner',
      canSendMessages: true,
      canAddMembers: false,
      canEditInfo: true,
      isPinned: false,
      isMuted: true,
      isArchived: false,
      isTyping: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userChats', uid, 'items', chatId), {
      chatId,
      type: 'saved',
      name: 'Saved Messages',
      isPinned: false,
      isMuted: true,
      isArchived: false,
      unreadCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }
  return getChatFirebase(chatId);
}

export async function openPrivateChatFirebase(peerId: string): Promise<{ chat: ChatSummary }> {
  const uid = getCurrentUid();
  if (peerId === uid) return openSavedChatFirebase();
  const chatId = makeDirectChatId(uid, peerId);
  const existing = await getDoc(doc(db, 'chats', chatId)).catch(() => null);
  if (!existing?.exists()) {
    const [me, peer] = await Promise.all([fetchProfileCached(uid), fetchProfileCached(peerId)]);
    const batch = writeBatch(db);
    batch.set(doc(db, 'chats', chatId), {
      type: 'private',
      name: peer?.displayName ?? 'Chat',
      description: '',
      announcement: '',
      createdBy: uid,
      directPairKey: [uid, peerId].sort().join('_'),
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', uid), {
      userId: uid,
      role: 'owner',
      canSendMessages: true,
      canAddMembers: false,
      canEditInfo: true,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      isTyping: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', peerId), {
      userId: peerId,
      role: 'member',
      canSendMessages: true,
      canAddMembers: false,
      canEditInfo: true,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      isTyping: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userChats', uid, 'items', chatId), {
      chatId,
      type: 'private',
      name: peer?.displayName ?? 'Chat',
      avatarUrl: peer?.avatarUrl ?? null,
      otherUserId: peerId,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      unreadCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userChats', peerId, 'items', chatId), {
      chatId,
      type: 'private',
      name: me?.displayName ?? 'Chat',
      avatarUrl: me?.avatarUrl ?? null,
      otherUserId: uid,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      unreadCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }
  return getChatFirebase(chatId);
}

export async function createGroupFirebase(payload: {
  name: string;
  description?: string;
  avatarUrl?: string | null;
  avatarMediaId?: string | null;
  memberIds: string[];
}): Promise<{ chat: ChatSummary }> {
  const uid = getCurrentUid();
  const chatId = makeRandomId('grp');
  const uniquePeers = Array.from(new Set(payload.memberIds.filter((id) => id && id !== uid))).slice(0, 50);
  const me = await fetchProfileCached(uid);
  const batch = writeBatch(db);

  batch.set(doc(db, 'chats', chatId), {
    type: 'group',
    name: payload.name.trim().slice(0, 80),
    description: (payload.description ?? '').trim().slice(0, 400),
    announcement: '',
    avatarUrl: payload.avatarUrl ?? null,
    avatarMediaId: payload.avatarMediaId ?? null,
    createdBy: uid,
    lastMessagePreview: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chats', chatId, 'members', uid), {
    userId: uid,
    role: 'owner',
    canSendMessages: true,
    canAddMembers: true,
    canEditInfo: true,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    isTyping: false,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'userChats', uid, 'items', chatId), {
    chatId,
    type: 'group',
    name: payload.name.trim().slice(0, 80),
    avatarUrl: payload.avatarUrl ?? null,
    isPinned: false,
    isMuted: false,
    isArchived: false,
    unreadCount: 0,
    lastMessagePreview: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const memberId of uniquePeers) {
    batch.set(doc(db, 'chats', chatId, 'members', memberId), {
      userId: memberId,
      role: 'member',
      canSendMessages: true,
      canAddMembers: false,
      canEditInfo: false,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      isTyping: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userChats', memberId, 'items', chatId), {
      chatId,
      type: 'group',
      name: payload.name.trim().slice(0, 80),
      avatarUrl: payload.avatarUrl ?? null,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      unreadCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', memberId, 'items', makeRandomId('nt')), {
      type: 'group_invite',
      title: payload.name.trim().slice(0, 80),
      body: `${me?.displayName ?? 'مستخدم'} أضافك إلى المجموعة`,
      relatedChatId: chatId,
      actorId: uid,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return getChatFirebase(chatId);
}

export async function updateGroupFirebase(
  chatId: string,
  payload: { name?: string; description?: string; announcement?: string; avatarUrl?: string | null; avatarMediaId?: string | null }
): Promise<{ chat: ChatSummary }> {
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.name !== undefined) patch.name = payload.name.trim().slice(0, 80);
  if (payload.description !== undefined) patch.description = payload.description.slice(0, 400);
  if (payload.announcement !== undefined) patch.announcement = payload.announcement.slice(0, 400);
  if (payload.avatarUrl !== undefined) patch.avatarUrl = payload.avatarUrl;
  if (payload.avatarMediaId !== undefined) patch.avatarMediaId = payload.avatarMediaId;
  await updateDoc(doc(db, 'chats', chatId), patch);
  return getChatFirebase(chatId);
}

export async function addGroupMembersFirebase(chatId: string, userIds: string[]): Promise<{ chat: ChatSummary }> {
  const uid = getCurrentUid();
  const chatSnap = await getDoc(doc(db, 'chats', chatId));
  if (!chatSnap.exists()) throw new Error('Chat not found');
  const cd = chatSnap.data();
  const batch = writeBatch(db);
  for (const memberId of userIds.filter((id) => id && id !== uid).slice(0, 20)) {
    batch.set(doc(db, 'chats', chatId, 'members', memberId), {
      userId: memberId,
      role: 'member',
      canSendMessages: true,
      canAddMembers: false,
      canEditInfo: false,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      isTyping: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userChats', memberId, 'items', chatId), {
      chatId,
      type: 'group',
      name: String(cd.name ?? 'Group'),
      avatarUrl: cd.avatarUrl ?? null,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      unreadCount: 0,
      lastMessagePreview: String(cd.lastMessagePreview ?? ''),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return getChatFirebase(chatId);
}

export async function updateGroupMemberFirebase(
  chatId: string,
  memberId: string,
  payload: { role?: 'admin' | 'member'; canSendMessages?: boolean; canAddMembers?: boolean; canEditInfo?: boolean }
): Promise<{ chat: ChatSummary }> {
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.role !== undefined) patch.role = payload.role;
  if (payload.canSendMessages !== undefined) patch.canSendMessages = payload.canSendMessages;
  if (payload.canAddMembers !== undefined) patch.canAddMembers = payload.canAddMembers;
  if (payload.canEditInfo !== undefined) patch.canEditInfo = payload.canEditInfo;
  await updateDoc(doc(db, 'chats', chatId, 'members', memberId), patch);
  return getChatFirebase(chatId);
}

export async function removeGroupMemberFirebase(chatId: string, memberId: string): Promise<{ ok: boolean }> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'chats', chatId, 'members', memberId));
  batch.delete(doc(db, 'userChats', memberId, 'items', chatId));
  await batch.commit();
  return { ok: true };
}

export async function leaveGroupFirebase(chatId: string): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  return removeGroupMemberFirebase(chatId, uid);
}

export async function updateChatSettingsFirebase(
  chatId: string,
  payload: Partial<ChatSettings> & { isPinned?: boolean; isMuted?: boolean; isArchived?: boolean; resetCustomization?: boolean }
): Promise<{ chat: ChatSummary; settings: ChatSettings }> {
  const uid = getCurrentUid();
  const memberPatch: Record<string, unknown> = {};
  const pointerPatch: Record<string, unknown> = {};

  if (payload.isPinned !== undefined) {
    memberPatch.isPinned = payload.isPinned;
    pointerPatch.isPinned = payload.isPinned;
  }
  if (payload.isMuted !== undefined) {
    memberPatch.isMuted = payload.isMuted;
    pointerPatch.isMuted = payload.isMuted;
  }
  if (payload.isArchived !== undefined) {
    memberPatch.isArchived = payload.isArchived;
    pointerPatch.isArchived = payload.isArchived;
  }

  if (Object.keys(memberPatch).length > 0) {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), { ...memberPatch, updatedAt: serverTimestamp() });
    await updateDoc(doc(db, 'userChats', uid, 'items', chatId), { ...pointerPatch, updatedAt: serverTimestamp() });
  }

  const hasVisualPatch =
    payload.resetCustomization ||
    payload.wallpaperType !== undefined ||
    payload.wallpaperValue !== undefined ||
    payload.wallpaperMediaId !== undefined ||
    payload.wallpaperBrightness !== undefined ||
    payload.outgoingColor !== undefined ||
    payload.incomingColor !== undefined ||
    payload.bubbleStyle !== undefined ||
    payload.bubbleRadius !== undefined ||
    payload.bubbleOpacity !== undefined ||
    payload.useGradient !== undefined ||
    payload.fontSize !== undefined ||
    payload.chatSpacing !== undefined;

  let finalSettings = { ...DEFAULT_CHAT_SETTINGS };
  if (hasVisualPatch) {
    const settingsRef = doc(db, 'chats', chatId, 'chatSettings', uid);
    if (payload.resetCustomization) {
      finalSettings = { ...DEFAULT_CHAT_SETTINGS };
    } else {
      const existing = await getDoc(settingsRef);
      const cur = mapChatSettings(existing.exists() ? existing.data() : undefined);
      finalSettings = {
        ...cur,
        wallpaperType: payload.wallpaperType ?? cur.wallpaperType,
        wallpaperValue: payload.wallpaperValue ?? cur.wallpaperValue,
        wallpaperMediaId: payload.wallpaperMediaId !== undefined ? payload.wallpaperMediaId : cur.wallpaperMediaId,
        wallpaperBrightness: payload.wallpaperBrightness ?? cur.wallpaperBrightness,
        outgoingColor: payload.outgoingColor ?? cur.outgoingColor,
        incomingColor: payload.incomingColor ?? cur.incomingColor,
        bubbleStyle: payload.bubbleStyle ?? cur.bubbleStyle,
        bubbleRadius: payload.bubbleRadius ?? cur.bubbleRadius,
        bubbleOpacity: payload.bubbleOpacity ?? cur.bubbleOpacity,
        useGradient: payload.useGradient ?? cur.useGradient,
        fontSize: payload.fontSize ?? cur.fontSize,
        chatSpacing: payload.chatSpacing ?? cur.chatSpacing,
      };
    }
    await setDoc(settingsRef, {
      wallpaperType: finalSettings.wallpaperType,
      wallpaperValue: finalSettings.wallpaperValue.slice(0, 600),
      wallpaperMediaId: finalSettings.wallpaperMediaId ?? null,
      wallpaperBrightness: finalSettings.wallpaperBrightness,
      outgoingColor: finalSettings.outgoingColor,
      incomingColor: finalSettings.incomingColor,
      bubbleStyle: finalSettings.bubbleStyle,
      bubbleRadius: finalSettings.bubbleRadius,
      bubbleOpacity: finalSettings.bubbleOpacity,
      useGradient: finalSettings.useGradient,
      fontSize: finalSettings.fontSize,
      chatSpacing: finalSettings.chatSpacing,
      updatedAt: serverTimestamp(),
    });
  }

  const { chat } = await getChatFirebase(chatId);
  return { chat, settings: chat.settings };
}

// -----------------------------------------------------------------------------
// Messages, Live Sync, Typing & Read Receipts
// -----------------------------------------------------------------------------
const messageChatIndex = new Map<string, string>();
const messageCursorCache = new Map<string, QueryDocumentSnapshot<DocumentData>>();

export async function getMessagesFirebase(
  chatId: string,
  params: { limit?: number; before?: string; q?: string; senderId?: string; mediaType?: string; dateFrom?: string; dateTo?: string } = {}
): Promise<{ messages: Message[]; hasMore: boolean; nextCursor: string | null }> {
  const uid = getCurrentUid();
  const pageSize = Math.min(params.limit ?? 40, 80);

  const constraints = [orderBy('createdAt', 'desc'), limit(pageSize + 1)];
  let qRef = query(collection(db, 'chats', chatId, 'messages'), ...constraints);
  if (params.before && messageCursorCache.has(params.before)) {
    qRef = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      startAfter(messageCursorCache.get(params.before)!),
      limit(pageSize + 1)
    );
  }

  const [snap, savedSnap] = await Promise.all([
    getDocs(qRef),
    getDocs(query(collection(db, 'savedMessages', uid, 'items'), limit(200))),
  ]);
  const savedSet = new Set(savedSnap.docs.map((d) => d.id));

  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;
  if (pageDocs.length > 0) {
    const lastDoc = pageDocs[pageDocs.length - 1];
    messageCursorCache.set(lastDoc.id, lastDoc);
  }

  let messages = pageDocs
    .map((d) => {
      messageChatIndex.set(d.id, chatId);
      return mapMessage(d.id, d.data(), uid, savedSet);
    })
    .reverse();

  // Client-side filter for search/type/date within loaded bounded slice
  if (params.q?.trim()) {
    const term = params.q.trim().toLowerCase();
    messages = messages.filter(
      (m) => m.content.toLowerCase().includes(term) || (m.mediaName ?? '').toLowerCase().includes(term)
    );
  }
  if (params.senderId) {
    messages = messages.filter((m) => m.senderId === params.senderId);
  }
  if (params.mediaType) {
    messages = messages.filter((m) => m.type === params.mediaType);
  }
  if (params.dateFrom) {
    const fromMs = Date.parse(params.dateFrom);
    if (!Number.isNaN(fromMs)) messages = messages.filter((m) => Date.parse(m.createdAt) >= fromMs);
  }
  if (params.dateTo) {
    const toMs = Date.parse(params.dateTo) + 86_400_000;
    if (!Number.isNaN(toMs)) messages = messages.filter((m) => Date.parse(m.createdAt) <= toMs);
  }

  return { messages, hasMore, nextCursor };
}

export function subscribeChatMessagesFirebase(
  chatId: string,
  uid: string,
  onMessages: (messages: Message[]) => void
): Unsubscribe {
  const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          messageChatIndex.set(d.id, chatId);
          return mapMessage(d.id, d.data(), uid);
        })
        .reverse();
      onMessages(list);
    },
    (err) => console.error('messages snapshot error:', err)
  );
}

export function subscribeChatTypingFirebase(
  chatId: string,
  uid: string,
  onTypingNames: (names: string[]) => void
): Unsubscribe {
  const q = query(collection(db, 'chats', chatId, 'members'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const names: string[] = [];
      for (const d of snap.docs) {
        if (d.id === uid) continue;
        const data = d.data();
        if (data.isTyping) {
          const updatedMs = data.typingUpdatedAt ? Date.parse(toIso(data.typingUpdatedAt)) : now;
          if (now - updatedMs < 8000) {
            names.push(String(data.typingDisplayName ?? 'Someone'));
          }
        }
      }
      onTypingNames(names);
    },
    () => undefined
  );
}

export async function sendTypingFirebase(chatId: string, isTyping: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const me = profileCache.get(uid);
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
      isTyping,
      typingDisplayName: me?.displayName ?? auth.currentUser?.displayName ?? '',
      typingUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function sendMessageFirebase(
  chatId: string,
  payload: {
    type: 'text' | 'image' | 'video' | 'audio' | 'file' | 'sticker';
    content?: string;
    mediaUrl?: string | null;
    mediaId?: string | null;
    mediaMime?: string | null;
    mediaName?: string | null;
    mediaSize?: number | null;
    mediaDuration?: number | null;
    mediaWaveform?: number[] | null;
    stickerId?: string | null;
    replyToId?: string | null;
  }
): Promise<{ message: Message }> {
  const uid = getCurrentUid();
  const me = await fetchProfileCached(uid);
  const messageId = makeRandomId('msg');

  let replyTo: ReplyPreview | null = null;
  if (payload.replyToId) {
    const rSnap = await getDoc(doc(db, 'chats', chatId, 'messages', payload.replyToId)).catch(() => null);
    if (rSnap?.exists()) {
      const rd = rSnap.data();
      replyTo = {
        id: rSnap.id,
        type: (rd.type as MessageType) ?? 'text',
        content: String(rd.content ?? '').slice(0, 140),
        isDeleted: Boolean(rd.isDeleted),
        mediaName: rd.mediaName ? String(rd.mediaName).slice(0, 100) : null,
        senderName: String(rd.senderName ?? '').slice(0, 64),
      };
    }
  }

  let stickerMeta: Sticker | null = null;
  if (payload.type === 'sticker' && payload.stickerId) {
    const builtin = findBuiltinStickerById(payload.stickerId);
    if (builtin) {
      stickerMeta = builtin;
    } else {
      const customSnap = await getDoc(doc(db, 'users', uid, 'customStickers', payload.stickerId)).catch(() => null);
      if (customSnap?.exists()) {
        const sd = customSnap.data();
        stickerMeta = {
          id: customSnap.id,
          label: String(sd.label ?? ''),
          svgMarkup: sd.svgMarkup ? String(sd.svgMarkup) : null,
          mediaUrl: sd.mediaUrl ? String(sd.mediaUrl) : null,
          isAnimated: Boolean(sd.isAnimated),
        };
      }
    }
  }

  const content = (payload.content ?? '').slice(0, 4000);
  const preview = summarizeMessage(payload.type, content, payload.mediaName);

  const msgData: Record<string, unknown> = {
    chatId,
    senderId: uid,
    senderName: me?.displayName ?? 'User',
    type: payload.type,
    content,
    mediaUrl: payload.mediaUrl ?? null,
    mediaId: payload.mediaId ?? null,
    mediaMime: payload.mediaMime ?? null,
    mediaName: payload.mediaName ? payload.mediaName.slice(0, 200) : null,
    mediaSize: typeof payload.mediaSize === 'number' ? payload.mediaSize : null,
    mediaDuration: typeof payload.mediaDuration === 'number' ? payload.mediaDuration : null,
    mediaWaveform: Array.isArray(payload.mediaWaveform) ? payload.mediaWaveform.slice(0, 80) : null,
    stickerId: stickerMeta?.id ?? null,
    stickerLabel: stickerMeta?.label ?? null,
    stickerSvgMarkup: stickerMeta?.svgMarkup ?? null,
    stickerMediaUrl: stickerMeta?.mediaUrl ?? null,
    stickerIsAnimated: stickerMeta?.isAnimated ?? false,
    replyTo,
    forwardedFromId: null,
    isPinned: false,
    isEdited: false,
    isDeleted: false,
    status: 'sent',
    reactions: {},
    readBy: [uid],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const membersSnap = await getDocs(query(collection(db, 'chats', chatId, 'members'), limit(100)));
  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', chatId, 'messages', messageId), msgData);
  batch.update(doc(db, 'chats', chatId), {
    lastMessagePreview: preview,
    lastMessageAt: serverTimestamp(),
    lastMessageSenderId: uid,
    updatedAt: serverTimestamp(),
  });

  for (const md of membersSnap.docs) {
    const targetRef = doc(db, 'userChats', md.id, 'items', chatId);
    batch.update(targetRef, {
      lastMessagePreview: preview,
      lastMessageAt: serverTimestamp(),
      lastMessageSenderId: uid,
      unreadCount: md.id === uid ? 0 : increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/messages/${messageId}`);
  }

  // Record recent sticker if applicable
  if (payload.type === 'sticker' && payload.stickerId) {
    void recordRecentSticker(uid, payload.stickerId);
  }

  messageChatIndex.set(messageId, chatId);
  return { message: mapMessage(messageId, { ...msgData, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, uid) };
}

async function resolveChatIdForMessage(messageId: string): Promise<string> {
  const cached = messageChatIndex.get(messageId);
  if (cached) return cached;
  throw new Error('Message chat reference unavailable');
}

export async function editMessageFirebase(messageId: string, content: string): Promise<{ message: Message }> {
  const uid = getCurrentUid();
  const chatId = await resolveChatIdForMessage(messageId);
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  await updateDoc(ref, {
    content: content.slice(0, 4000),
    isEdited: true,
    updatedAt: serverTimestamp(),
  });
  const snap = await getDoc(ref);
  return { message: mapMessage(snap.id, snap.data() ?? {}, uid) };
}

export async function deleteMessageFirebase(messageId: string): Promise<{ ok: boolean }> {
  const chatId = await resolveChatIdForMessage(messageId);
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  await updateDoc(ref, {
    content: '',
    isDeleted: true,
    mediaUrl: null,
    mediaId: null,
    mediaMime: null,
    mediaName: null,
    mediaSize: null,
    mediaDuration: null,
    mediaWaveform: null,
    stickerId: null,
    stickerLabel: null,
    stickerSvgMarkup: null,
    stickerMediaUrl: null,
    stickerIsAnimated: false,
    updatedAt: serverTimestamp(),
  });
  return { ok: true };
}

export async function toggleReactionFirebase(messageId: string, emoji: string): Promise<{ message: Message }> {
  const uid = getCurrentUid();
  const chatId = await resolveChatIdForMessage(messageId);
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Message not found');
  const raw = (snap.data().reactions ?? {}) as Record<string, string[]>;
  const next: Record<string, string[]> = { ...raw };
  const curList = Array.isArray(next[emoji]) ? [...next[emoji]] : [];
  if (curList.includes(uid)) {
    const filtered = curList.filter((id) => id !== uid);
    if (filtered.length === 0) delete next[emoji];
    else next[emoji] = filtered;
  } else {
    next[emoji] = [...curList, uid].slice(0, 50);
  }
  await updateDoc(ref, { reactions: next, updatedAt: serverTimestamp() });
  return { message: mapMessage(snap.id, { ...snap.data(), reactions: next }, uid) };
}

export async function togglePinMessageFirebase(messageId: string): Promise<{ message: Message }> {
  const uid = getCurrentUid();
  const chatId = await resolveChatIdForMessage(messageId);
  const ref = doc(db, 'chats', chatId, 'messages', messageId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Message not found');
  const nextPinned = !Boolean(snap.data().isPinned);
  const batch = writeBatch(db);
  batch.update(ref, { isPinned: nextPinned, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'chats', chatId), {
    pinnedMessageId: nextPinned ? messageId : null,
    pinnedMessagePreview: nextPinned ? summarizeMessage(snap.data().type, String(snap.data().content ?? ''), snap.data().mediaName) : null,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return { message: mapMessage(snap.id, { ...snap.data(), isPinned: nextPinned }, uid) };
}

export async function forwardMessageFirebase(messageId: string, targetChatIds: string[]): Promise<{ ok: boolean; forwarded: number }> {
  const chatId = await resolveChatIdForMessage(messageId);
  const snap = await getDoc(doc(db, 'chats', chatId, 'messages', messageId));
  if (!snap.exists()) throw new Error('Message not found');
  const data = snap.data();
  let count = 0;
  for (const tid of targetChatIds.slice(0, 10)) {
    await sendMessageFirebase(tid, {
      type: (data.type as 'text' | 'image' | 'video' | 'audio' | 'file' | 'sticker') ?? 'text',
      content: String(data.content ?? ''),
      mediaUrl: data.mediaUrl ?? null,
      mediaId: data.mediaId ?? null,
      mediaMime: data.mediaMime ?? null,
      mediaName: data.mediaName ?? null,
      mediaSize: data.mediaSize ?? null,
      mediaDuration: data.mediaDuration ?? null,
      mediaWaveform: data.mediaWaveform ?? null,
      stickerId: data.stickerId ?? null,
    });
    count++;
  }
  return { ok: true, forwarded: count };
}

export async function markChatReadFirebase(chatId: string): Promise<{ ok: boolean; count: number }> {
  const uid = getCurrentUid();
  await updateDoc(doc(db, 'userChats', uid, 'items', chatId), {
    unreadCount: 0,
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);
  const snap = await getDocs(query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(20)));
  const batch = writeBatch(db);
  let count = 0;
  for (const d of snap.docs) {
    const data = d.data();
    const readBy = Array.isArray(data.readBy) ? data.readBy.map(String) : [];
    if (!readBy.includes(uid) && readBy.length < 95) {
      batch.update(d.ref, {
        readBy: [...readBy, uid],
        status: data.senderId !== uid ? 'read' : data.status,
        updatedAt: serverTimestamp(),
      });
      count++;
    }
  }
  if (count > 0) await batch.commit().catch(() => undefined);
  return { ok: true, count };
}

// -----------------------------------------------------------------------------
// Saved Messages & Stickers
// -----------------------------------------------------------------------------
export async function getSavedMessagesFirebase(): Promise<{ saved: Message[] }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'savedMessages', uid, 'items'), orderBy('savedAt', 'desc'), limit(100)));
  const saved: Message[] = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      chatId: String(data.chatId ?? ''),
      chatName: data.chatName ? String(data.chatName) : undefined,
      senderId: data.senderId ? String(data.senderId) : null,
      sender: null,
      type: (data.type as MessageType) ?? 'text',
      content: String(data.content ?? ''),
      mediaUrl: data.mediaUrl ? String(data.mediaUrl) : null,
      mediaId: null,
      mediaMime: data.mediaMime ? String(data.mediaMime) : null,
      mediaName: data.mediaName ? String(data.mediaName) : null,
      mediaSize: typeof data.mediaSize === 'number' ? data.mediaSize : null,
      mediaDuration: null,
      mediaWaveform: null,
      sticker: null,
      replyTo: null,
      forwardedFromId: null,
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      isSaved: true,
      status: 'read',
      reactions: [],
      createdAt: toIso(data.savedAt),
      updatedAt: toIso(data.savedAt),
    };
  });
  return { saved };
}

export async function toggleSavedMessageFirebase(messageId: string): Promise<{ saved: boolean }> {
  const uid = getCurrentUid();
  const ref = doc(db, 'savedMessages', uid, 'items', messageId);
  const cur = await getDoc(ref);
  if (cur.exists()) {
    await deleteDoc(ref);
    return { saved: false };
  }
  const chatId = await resolveChatIdForMessage(messageId);
  const msgSnap = await getDoc(doc(db, 'chats', chatId, 'messages', messageId));
  if (!msgSnap.exists()) throw new Error('Message not found');
  const md = msgSnap.data();
  await setDoc(ref, {
    messageId,
    chatId,
    senderId: md.senderId ?? null,
    senderName: md.senderName ?? '',
    type: md.type ?? 'text',
    content: String(md.content ?? '').slice(0, 4000),
    mediaUrl: md.mediaUrl ?? null,
    mediaMime: md.mediaMime ?? null,
    mediaName: md.mediaName ?? null,
    mediaSize: typeof md.mediaSize === 'number' ? md.mediaSize : null,
    savedAt: serverTimestamp(),
  });
  return { saved: true };
}

export async function getStickerPacksFirebase(): Promise<{ packs: StickerPack[]; favoriteIds: string[]; recentIds: string[] }> {
  const uid = getCurrentUid();
  const [userSnap, customSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDocs(query(collection(db, 'users', uid, 'customStickers'), orderBy('createdAt', 'desc'), limit(40))),
  ]);
  const settings = mapUserSettings(userSnap.exists() ? userSnap.data() : undefined);
  const packs: StickerPack[] = [...BUILTIN_STICKER_PACKS];
  if (customSnap.docs.length > 0) {
    packs.unshift({
      id: 'custom',
      slug: 'custom',
      name: 'My Stickers',
      category: 'custom',
      isAnimated: false,
      isBuiltin: false,
      stickers: customSnap.docs.map((d) => ({
        id: d.id,
        packId: 'custom',
        label: String(d.data().label ?? ''),
        keywords: String(d.data().keywords ?? ''),
        svgMarkup: d.data().svgMarkup ? String(d.data().svgMarkup) : null,
        mediaUrl: d.data().mediaUrl ? String(d.data().mediaUrl) : null,
        isAnimated: Boolean(d.data().isAnimated),
      })),
    });
  }
  return {
    packs,
    favoriteIds: settings.favoriteStickers,
    recentIds: settings.recentStickers,
  };
}

export async function createCustomStickerFirebase(payload: {
  label: string;
  keywords?: string;
  mediaId?: string;
  mediaUrl?: string;
  svgMarkup?: string;
}): Promise<Sticker> {
  const uid = getCurrentUid();
  const id = makeRandomId('stk');
  await setDoc(doc(db, 'users', uid, 'customStickers', id), {
    id,
    ownerId: uid,
    label: payload.label.trim().slice(0, 40) || 'Sticker',
    keywords: (payload.keywords ?? '').slice(0, 120),
    mediaUrl: payload.mediaUrl ?? null,
    mediaId: payload.mediaId ?? null,
    svgMarkup: payload.svgMarkup ? payload.svgMarkup.slice(0, 8000) : null,
    isAnimated: false,
    createdAt: serverTimestamp(),
  });
  return {
    id,
    packId: 'custom',
    label: payload.label.trim().slice(0, 40) || 'Sticker',
    keywords: payload.keywords ?? '',
    mediaUrl: payload.mediaUrl ?? null,
    svgMarkup: payload.svgMarkup ?? null,
    isAnimated: false,
  };
}

export async function toggleFavoriteStickerFirebase(stickerId: string): Promise<{ isFavorite: boolean; favoriteIds: string[] }> {
  const uid = getCurrentUid();
  const ref = doc(db, 'users', uid);
  const snap = await getDoc(ref);
  const cur = mapUserSettings(snap.exists() ? snap.data() : undefined).favoriteStickers;
  const exists = cur.includes(stickerId);
  const next = exists ? cur.filter((id) => id !== stickerId) : [stickerId, ...cur].slice(0, 60);
  await updateDoc(ref, { favoriteStickers: next, updatedAt: serverTimestamp() });
  return { isFavorite: !exists, favoriteIds: next };
}

async function recordRecentSticker(uid: string, stickerId: string): Promise<void> {
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const cur = mapUserSettings(snap.data()).recentStickers;
    const next = [stickerId, ...cur.filter((id) => id !== stickerId)].slice(0, 20);
    await updateDoc(ref, { recentStickers: next, updatedAt: serverTimestamp() });
  } catch {
    // non-fatal
  }
}

// -----------------------------------------------------------------------------
// Notifications, Settings, Search, Storage & Reports
// -----------------------------------------------------------------------------
export async function getNotificationsFirebase(): Promise<{ notifications: AppNotification[] }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'notifications', uid, 'items'), orderBy('createdAt', 'desc'), limit(60)));
  return {
    notifications: snap.docs.map((d) => ({
      id: d.id,
      type: d.data().type as AppNotification['type'],
      title: String(d.data().title ?? ''),
      body: String(d.data().body ?? ''),
      relatedChatId: d.data().relatedChatId ? String(d.data().relatedChatId) : null,
      relatedMessageId: d.data().relatedMessageId ? String(d.data().relatedMessageId) : null,
      actorId: d.data().actorId ? String(d.data().actorId) : null,
      isRead: Boolean(d.data().isRead),
      createdAt: toIso(d.data().createdAt),
    })),
  };
}

export function subscribeNotificationsFirebase(uid: string, onNotifs: (notifs: AppNotification[]) => void): Unsubscribe {
  const q = query(collection(db, 'notifications', uid, 'items'), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onNotifs(
        snap.docs.map((d) => ({
          id: d.id,
          type: d.data().type as AppNotification['type'],
          title: String(d.data().title ?? ''),
          body: String(d.data().body ?? ''),
          relatedChatId: d.data().relatedChatId ? String(d.data().relatedChatId) : null,
          relatedMessageId: d.data().relatedMessageId ? String(d.data().relatedMessageId) : null,
          actorId: d.data().actorId ? String(d.data().actorId) : null,
          isRead: Boolean(d.data().isRead),
          createdAt: toIso(d.data().createdAt),
        }))
      );
    },
    () => undefined
  );
}

export async function markNotificationReadFirebase(id: string): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  await updateDoc(doc(db, 'notifications', uid, 'items', id), { isRead: true });
  return { ok: true };
}

export async function markAllNotificationsReadFirebase(): Promise<{ ok: boolean }> {
  const uid = getCurrentUid();
  const snap = await getDocs(query(collection(db, 'notifications', uid, 'items'), where('isRead', '==', false), limit(50)));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, { isRead: true }));
  if (snap.docs.length > 0) await batch.commit();
  return { ok: true };
}

export async function getSettingsFirebase(): Promise<{ settings: UserSettings }> {
  const uid = getCurrentUid();
  const snap = await getDoc(doc(db, 'users', uid));
  return { settings: mapUserSettings(snap.exists() ? snap.data() : undefined) };
}

export async function updateSettingsFirebase(patch: Partial<UserSettings>): Promise<{ settings: UserSettings }> {
  const uid = getCurrentUid();
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const allowed: Array<keyof UserSettings> = [
    'language',
    'theme',
    'accentColor',
    'fontSize',
    'lastSeenVisibility',
    'onlineVisibility',
    'profileVisibility',
    'messageAlerts',
    'groupAlerts',
    'soundEnabled',
    'browserNotifications',
    'showLockPreview',
    'autoDownloadMedia',
    'favoriteStickers',
    'recentStickers',
  ];
  for (const k of allowed) {
    if (patch[k] !== undefined) cleanPatch[k] = patch[k];
  }
  await updateDoc(doc(db, 'users', uid), cleanPatch);
  return getSettingsFirebase();
}

export async function globalSearchFirebase(q: string): Promise<{
  users: Profile[];
  chats: ChatSummary[];
  messages: Message[];
  media: Message[];
}> {
  const term = q.trim().toLowerCase();
  if (!term) return { users: [], chats: [], messages: [], media: [] };
  const [usersRes, chatsRes] = await Promise.all([searchUsersFirebase(q), getChatsFirebase()]);
  const matchedChats = chatsRes.chats.filter((c) => c.name.toLowerCase().includes(term));

  const messages: Message[] = [];
  const media: Message[] = [];
  for (const c of chatsRes.chats.slice(0, 8)) {
    const res = await getMessagesFirebase(c.id, { limit: 25 }).catch(() => ({ messages: [] }));
    for (const m of res.messages) {
      if (m.content.toLowerCase().includes(term) || (m.mediaName ?? '').toLowerCase().includes(term)) {
        const enriched = { ...m, chatName: c.name, chatType: c.type };
        if (m.type === 'image' || m.type === 'video' || m.type === 'audio' || m.type === 'file') media.push(enriched);
        else messages.push(enriched);
      }
    }
  }
  return { users: usersRes.users, chats: matchedChats, messages, media };
}

export async function getStorageUsageFirebase(): Promise<StorageUsage> {
  const chatsRes = await getChatsFirebase();
  let images = 0;
  let videos = 0;
  let audio = 0;
  let files = 0;
  let totalBytes = 0;
  let totalCount = 0;

  for (const c of chatsRes.chats.slice(0, 15)) {
    const res = await getMessagesFirebase(c.id, { limit: 40 }).catch(() => ({ messages: [] }));
    for (const m of res.messages) {
      if (!m.mediaUrl && !m.mediaSize) continue;
      const bytes = m.mediaSize ?? 0;
      totalBytes += bytes;
      totalCount++;
      if (m.type === 'image') images += bytes;
      else if (m.type === 'video') videos += bytes;
      else if (m.type === 'audio') audio += bytes;
      else if (m.type === 'file') files += bytes;
    }
  }
  return { images, videos, audio, files, totalBytes, totalCount };
}

export async function submitReportFirebase(payload: {
  targetUserId?: string | null;
  targetChatId?: string | null;
  targetMessageId?: string | null;
  reason: string;
  details?: string;
}): Promise<{ ok: boolean; id: string }> {
  const uid = getCurrentUid();
  const id = makeRandomId('rpt');
  await setDoc(doc(db, 'reports', id), {
    reporterId: uid,
    targetUserId: payload.targetUserId ?? null,
    targetChatId: payload.targetChatId ?? null,
    targetMessageId: payload.targetMessageId ?? null,
    reason: payload.reason.trim().slice(0, 80) || 'other',
    details: (payload.details ?? '').trim().slice(0, 1000),
    status: 'open',
    createdAt: serverTimestamp(),
  });
  return { ok: true, id };
}

// -----------------------------------------------------------------------------
// Authenticated Media Upload (via Express signed-URL store, verified by Firebase ID Token)
// -----------------------------------------------------------------------------
export async function uploadMediaFirebase(
  file: File | Blob,
  options: { bucket: 'avatars' | 'chat-media' | 'stickers' | 'wallpapers'; chatId?: string; filename?: string; onProgress?: (pct: number) => void }
): Promise<{ id: string; url: string; mimeType: string; fileName: string; sizeBytes: number; messageType: 'image' | 'video' | 'audio' | 'file' }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');
  const idToken = await user.getIdToken();

  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append('bucket', options.bucket);
    if (options.chatId) fd.append('chatId', options.chatId);
    const name = options.filename ?? (file instanceof File ? file.name : 'recording.webm');
    fd.append('file', file, name);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && options.onProgress) {
        options.onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data?.error || 'Upload failed'));
        }
      } catch {
        reject(new Error('Upload failed'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(fd);
  });
}
