export type Language = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light';
export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'sticker' | 'system';
export type NavSection = 'chats' | 'contacts' | 'groups' | 'saved' | 'archived' | 'settings' | 'profile';
export type BubblePreset =
  | 'classic'
  | 'rounded'
  | 'pill'
  | 'sharp'
  | 'neon'
  | 'glass'
  | 'sunset'
  | 'royal'
  | 'emerald'
  | 'wave';

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarMediaId: string | null;
  bio: string;
  profileTheme: string;
  isOnline: boolean;
  lastSeen: string | null;
  createdAt: string;
}

export interface SearchUser extends Profile {
  isContact: boolean;
  isBlocked: boolean;
  pendingRequest: {
    id: string;
    direction: 'incoming' | 'outgoing';
  } | null;
}

export interface Contact extends Profile {
  nickname: string | null;
  addedAt: string;
}

export interface ContactRequest {
  id: string;
  status: string;
  createdAt: string;
  user: Profile;
}

export interface ChatMember extends Profile {
  role: 'owner' | 'admin' | 'member';
  canSendMessages: boolean;
  canAddMembers: boolean;
  canEditInfo: boolean;
  joinedAt: string;
}

export interface Reaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  userIds: string[];
}

export interface Sticker {
  id: string;
  packId?: string;
  label: string;
  keywords?: string;
  svgMarkup: string | null;
  mediaUrl: string | null;
  isAnimated: boolean;
  isFavorite?: boolean;
}

export interface StickerPack {
  id: string;
  slug: string | null;
  name: string;
  category: string;
  isAnimated: boolean;
  isBuiltin: boolean;
  stickers: Sticker[];
}

export interface ReplyPreview {
  id: string;
  type: MessageType;
  content: string;
  isDeleted: boolean;
  mediaName: string | null;
  senderName: string;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string | null;
  sender: Profile | null;
  type: MessageType;
  content: string;
  mediaUrl: string | null;
  mediaId: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  mediaSize: number | null;
  mediaDuration: number | null;
  mediaWaveform: number[] | null;
  sticker: Sticker | null;
  replyTo: ReplyPreview | null;
  forwardedFromId: string | null;
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  isSaved: boolean;
  status: 'sent' | 'delivered' | 'read';
  reactions: Reaction[];
  createdAt: string;
  updatedAt: string;
  chatName?: string | null;
  chatType?: string;
}

export interface ChatSettings {
  wallpaperType: 'default' | 'solid' | 'gradient' | 'builtin' | 'custom';
  wallpaperValue: string;
  wallpaperMediaId?: string | null;
  wallpaperBrightness: number;
  outgoingColor: string;
  incomingColor: string;
  bubbleStyle: 'rounded' | 'sharp' | 'pill' | 'classic';
  bubbleRadius: number;
  bubbleOpacity: number;
  useGradient: boolean;
  fontSize: 'sm' | 'md' | 'lg';
  chatSpacing: 'compact' | 'comfortable' | 'spacious';
  applyForAll?: boolean;
}

export interface ChatSummary {
  id: string;
  type: 'private' | 'group' | 'saved';
  name: string;
  description: string;
  announcement: string;
  avatarUrl: string | null;
  avatarMediaId: string | null;
  otherUser: ChatMember | null;
  members: ChatMember[];
  myRole: 'owner' | 'admin' | 'member';
  canSendMessages: boolean;
  canAddMembers: boolean;
  canEditInfo: boolean;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  blockedByMe: boolean;
  blockedMe: boolean;
  unreadCount: number;
  lastMessage: Message | null;
  pinnedMessage: Message | null;
  settings: ChatSettings;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  language: Language;
  theme: ThemeMode;
  accentColor: string;
  fontSize: 'sm' | 'md' | 'lg';
  bubblePreset: BubblePreset;
  lastSeenVisibility: 'everyone' | 'contacts' | 'nobody';
  onlineVisibility: 'everyone' | 'contacts' | 'nobody';
  profileVisibility: 'everyone' | 'contacts' | 'nobody';
  messageAlerts: boolean;
  groupAlerts: boolean;
  soundEnabled: boolean;
  browserNotifications: boolean;
  showLockPreview: boolean;
  autoDownloadMedia: boolean;
  favoriteStickers: string[];
  recentStickers: string[];
}

export interface AppNotification {
  id: string;
  type: 'message' | 'group_invite' | 'contact_request' | 'mention' | 'reply' | 'reaction';
  title: string;
  body: string;
  relatedChatId: string | null;
  relatedMessageId: string | null;
  actorId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface StorageUsage {
  images: number;
  videos: number;
  audio: number;
  files: number;
  totalBytes: number;
  totalCount: number;
}
