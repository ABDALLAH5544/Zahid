import type {
  AppNotification,
  ChatSettings,
  ChatSummary,
  Contact,
  ContactRequest,
  Language,
  Message,
  Profile,
  SearchUser,
  Sticker,
  StickerPack,
  StorageUsage,
  UserSettings,
} from '../types';

/**
 * STRICT NON-PERSISTENT SESSION STORAGE
 * The session token is held exclusively in JavaScript memory.
 * It is NEVER written to localStorage, sessionStorage, IndexedDB, or cookies.
 * Reloading or closing the tab immediately drops the token and requires login again.
 */
let inMemoryToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemoryToken = token;
}

export function getSessionToken(): string | null {
  return inMemoryToken;
}

export function clearSessionMemory(): void {
  inMemoryToken = null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    clearSessionMemory();
  });
  window.addEventListener('pagehide', () => {
    clearSessionMemory();
  });
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const hasJsonBody = options.body !== undefined && !(options.body instanceof FormData);
  if (hasJsonBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean; mode: string }>('/health'),

  register: async (payload: {
    username: string;
    displayName: string;
    password: string;
    language: Language;
  }) => {
    const res = await request<{ token: string; user: Profile; settings: UserSettings }>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(payload) }
    );
    setSessionToken(res.token);
    return res;
  },

  login: async (payload: { username: string; password: string }) => {
    const res = await request<{ token: string; user: Profile; settings: UserSettings }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(payload) }
    );
    setSessionToken(res.token);
    return res;
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  checkUsername: (username: string) =>
    request<{ available: boolean; valid: boolean }>(
      `/auth/check-username?username=${encodeURIComponent(username)}`
    ),

  logout: async () => {
    try {
      if (inMemoryToken) {
        await request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
      }
    } finally {
      clearSessionMemory();
    }
  },

  deleteAccount: async (password: string) => {
    const res = await request<{ ok: boolean }>('/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
    clearSessionMemory();
    return res;
  },

  updateProfile: (payload: {
    displayName?: string;
    bio?: string;
    profileTheme?: string;
    avatarUrl?: string | null;
    avatarMediaId?: string | null;
  }) =>
    request<{ user: Profile }>('/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  searchUsers: (q: string) =>
    request<{ users: SearchUser[] }>(`/users/search?q=${encodeURIComponent(q)}`),

  getContacts: () => request<{ contacts: Contact[] }>('/contacts'),

  getContactRequests: () =>
    request<{ incoming: ContactRequest[]; outgoing: ContactRequest[] }>('/contact-requests'),

  sendContactRequest: (userId: string) =>
    request<{ ok: boolean; accepted?: boolean; alreadyContact?: boolean }>('/contact-requests', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  respondContactRequest: (id: string, action: 'accept' | 'reject') =>
    request<{ ok: boolean }>(`/contact-requests/${encodeURIComponent(id)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  removeContact: (userId: string) =>
    request<{ ok: boolean }>(`/contacts/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),

  getBlocked: () => request<{ blocked: Profile[] }>('/blocked'),

  blockUser: (userId: string) =>
    request<{ ok: boolean }>('/blocked', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  unblockUser: (userId: string) =>
    request<{ ok: boolean }>(`/blocked/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),

  getChats: () => request<{ chats: ChatSummary[] }>('/chats'),

  getChat: (chatId: string) =>
    request<{ chat: ChatSummary }>(`/chats/${encodeURIComponent(chatId)}`),

  openPrivateChat: (userId: string) =>
    request<{ chat: ChatSummary }>('/chats/private', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  openSavedChat: () =>
    request<{ chat: ChatSummary }>('/chats/saved', { method: 'POST' }),

  createGroup: (payload: {
    name: string;
    description?: string;
    avatarUrl?: string | null;
    avatarMediaId?: string | null;
    memberIds: string[];
  }) =>
    request<{ chat: ChatSummary }>('/chats/group', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGroup: (
    chatId: string,
    payload: {
      name?: string;
      description?: string;
      announcement?: string;
      avatarUrl?: string | null;
      avatarMediaId?: string | null;
    }
  ) =>
    request<{ chat: ChatSummary }>(`/chats/${encodeURIComponent(chatId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addGroupMembers: (chatId: string, userIds: string[]) =>
    request<{ chat: ChatSummary }>(`/chats/${encodeURIComponent(chatId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ userIds }),
    }),

  updateGroupMember: (
    chatId: string,
    userId: string,
    payload: {
      role?: 'admin' | 'member';
      canSendMessages?: boolean;
      canAddMembers?: boolean;
      canEditInfo?: boolean;
    }
  ) =>
    request<{ chat: ChatSummary }>(
      `/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),

  removeGroupMember: (chatId: string, userId: string) =>
    request<{ ok: boolean }>(
      `/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  leaveGroup: (chatId: string) =>
    request<{ ok: boolean }>(`/chats/${encodeURIComponent(chatId)}/leave`, {
      method: 'POST',
    }),

  updateChatSettings: (
    chatId: string,
    payload: Partial<ChatSettings> & {
      isPinned?: boolean;
      isMuted?: boolean;
      isArchived?: boolean;
      resetCustomization?: boolean;
    }
  ) =>
    request<{ chat: ChatSummary; settings: ChatSettings }>(
      `/chats/${encodeURIComponent(chatId)}/settings`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),

  getMessages: (
    chatId: string,
    params: {
      limit?: number;
      before?: string;
      q?: string;
      senderId?: string;
      mediaType?: string;
      dateFrom?: string;
      dateTo?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.before) qs.set('before', params.before);
    if (params.q) qs.set('q', params.q);
    if (params.senderId) qs.set('senderId', params.senderId);
    if (params.mediaType) qs.set('mediaType', params.mediaType);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ messages: Message[]; hasMore: boolean; nextCursor: string | null }>(
      `/chats/${encodeURIComponent(chatId)}/messages${suffix}`
    );
  },

  sendMessage: (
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
  ) =>
    request<{ message: Message }>(`/chats/${encodeURIComponent(chatId)}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  editMessage: (id: string, content: string) =>
    request<{ message: Message }>(`/messages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    }),

  deleteMessage: (id: string, scope: 'me' | 'everyone' = 'everyone') =>
    request<{ ok: boolean; scope?: 'me' | 'everyone'; messageId?: string }>(
      `/messages/${encodeURIComponent(id)}?scope=${scope}`,
      { method: 'DELETE' }
    ),

  toggleReaction: (id: string, emoji: string) =>
    request<{ message: Message }>(`/messages/${encodeURIComponent(id)}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }),

  togglePinMessage: (id: string) =>
    request<{ message: Message }>(`/messages/${encodeURIComponent(id)}/pin`, {
      method: 'POST',
    }),

  forwardMessage: (id: string, targetChatIds: string[]) =>
    request<{ ok: boolean; forwarded: number }>(`/messages/${encodeURIComponent(id)}/forward`, {
      method: 'POST',
      body: JSON.stringify({ targetChatIds }),
    }),

  markChatRead: (chatId: string) =>
    request<{ ok: boolean; count: number }>(`/chats/${encodeURIComponent(chatId)}/read`, {
      method: 'POST',
    }),

  getSavedMessages: () => request<{ saved: Message[] }>('/saved-messages'),

  toggleSavedMessage: (messageId: string) =>
    request<{ saved: boolean }>('/saved-messages', {
      method: 'POST',
      body: JSON.stringify({ messageId }),
    }),

  uploadMedia: (
    file: File | Blob,
    options: {
      bucket: 'avatars' | 'chat-media' | 'stickers' | 'wallpapers';
      chatId?: string;
      filename?: string;
      onProgress?: (pct: number) => void;
    }
  ) =>
    new Promise<{
      id: string;
      url: string;
      mimeType: string;
      fileName: string;
      sizeBytes: number;
      messageType: 'image' | 'video' | 'audio' | 'file';
    }>((resolve, reject) => {
      const form = new FormData();
      const name =
        options.filename || (file instanceof File ? file.name : `upload-${Date.now()}`);
      form.append('file', file, name);
      form.append('bucket', options.bucket);
      if (options.chatId) form.append('chatId', options.chatId);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/media/upload');
      if (inMemoryToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
      }

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && options.onProgress) {
          options.onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        } catch {
          // ignore
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(
            data as {
              id: string;
              url: string;
              mimeType: string;
              fileName: string;
              sizeBytes: number;
              messageType: 'image' | 'video' | 'audio' | 'file';
            }
          );
        } else {
          reject(
            new Error(
              typeof data.error === 'string' && data.error.trim()
                ? data.error
                : `Upload failed (${xhr.status})`
            )
          );
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(form);
    }),

  getStickerPacks: () =>
    request<{ packs: StickerPack[]; favoriteIds: string[]; recentIds: string[] }>(
      '/stickers/packs'
    ),

  createCustomSticker: (payload: {
    label: string;
    keywords?: string;
    mediaId?: string;
    mediaUrl?: string;
    svgMarkup?: string;
  }) =>
    request<Sticker>('/stickers/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleFavoriteSticker: (stickerId: string) =>
    request<{ isFavorite: boolean; favoriteIds: string[] }>(
      `/stickers/${encodeURIComponent(stickerId)}/favorite`,
      { method: 'POST' }
    ),

  globalSearch: (q: string) =>
    request<{
      users: Profile[];
      chats: ChatSummary[];
      messages: Message[];
      media: Message[];
    }>(`/search?q=${encodeURIComponent(q)}`),

  getNotifications: () =>
    request<{ notifications: AppNotification[] }>('/notifications'),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/read-all', { method: 'POST' }),

  markNotificationRead: (id: string) =>
    request<{ ok: boolean }>(`/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),

  getSettings: () => request<{ settings: UserSettings }>('/settings'),

  updateSettings: (payload: Partial<UserSettings>) =>
    request<{ settings: UserSettings }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getStorageUsage: () => request<StorageUsage>('/storage/usage'),

  submitReport: (payload: {
    targetUserId?: string | null;
    targetChatId?: string | null;
    targetMessageId?: string | null;
    reason: string;
    details?: string;
  }) =>
    request<{ ok: boolean; id: string }>('/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
