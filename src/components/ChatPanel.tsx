import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Megaphone,
  Mic,
  Palette,
  Paperclip,
  Pin,
  Search,
  Send,
  Smile,
  UsersRound,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { realtime } from '../lib/realtime';
import { t } from '../i18n/translations';
import type { BubblePreset, ChatSettings, ChatSummary, Language, Message, Sticker } from '../types';
import { formatDateHeading, formatTimeShort, groupMessagesByDate, mergeMessageIdempotent, prependMessagesDedup } from '../utils/chatHelpers';
import { Avatar } from './BrandLogo';
import { ChatCustomizationDrawer } from './ChatCustomizationDrawer';
import { isHexLight, MessageBubble } from './MessageBubble';
import { StickerPicker } from './StickerPicker';
import { VoiceRecorder } from './VoiceRecorder';

interface ChatPanelProps {
  lang: Language;
  chat: ChatSummary;
  currentUserId: string;
  myBubblePreset: BubblePreset;
  typingUsers: string[];
  onBackMobile: () => void;
  onChatUpdated: (chat: ChatSummary) => void;
  onChangeMyBubblePreset: (preset: BubblePreset) => void;
  onOpenInfo: () => void;
  onForwardMessage: (msg: Message) => void;
  onOpenMedia: (url: string, mime: string, name: string) => void;
}

export function ChatPanel({
  lang,
  chat,
  currentUserId,
  myBubblePreset,
  typingUsers,
  onBackMobile,
  onChatUpdated,
  onChangeMyBubblePreset,
  onOpenInfo,
  onForwardMessage,
  onOpenMedia,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [showCustomize, setShowCustomize] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // In-chat search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchType, setSearchType] = useState('');
  const [searchSender, setSearchSender] = useState('');
  const [searchDateFrom, setSearchDateFrom] = useState('');
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const onChatUpdatedRef = useRef(onChatUpdated);
  onChatUpdatedRef.current = onChatUpdated;
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const displayName = chat.type === 'saved' ? t(lang, 'savedMessages') : chat.name;
  const canModerate = chat.myRole === 'owner' || chat.myRole === 'admin';
  const sendBlocked = chat.blockedByMe || chat.blockedMe;
  const sendRestricted = !chat.canSendMessages && chat.myRole === 'member';

  // Load messages when active chat changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMessages([]);
    setReplyTo(null);
    setEditingMsg(null);
    setSearchOpen(false);
    setSearchResults(null);
    setShowPicker(false);
    setRecording(false);

    api
      .getMessages(chat.id, { limit: 40 })
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages);
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
        api.markChatRead(chat.id).catch(() => undefined);
        requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'auto' }));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [chat.id]);

  // Realtime WebSocket listeners for messages & read receipts
  useEffect(() => {
    const offCreated = realtime.on('message:created', (p) => {
      if (String(p.chatId ?? '') !== chat.id || !p.message) return;
      const incoming = p.message as Message;
      setMessages((prev) => mergeMessageIdempotent(prev, incoming));
      if (incoming.senderId && incoming.senderId !== currentUserId) {
        api.markChatRead(chat.id).catch(() => undefined);
      }
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
    });

    const offUpdated = realtime.on('message:updated', (p) => {
      if (String(p.chatId ?? '') !== chat.id || !p.message) return;
      setMessages((prev) => mergeMessageIdempotent(prev, p.message as Message));
    });

    const offDeleted = realtime.on('message:deleted', (p) => {
      if (String(p.chatId ?? '') !== chat.id || !p.message) return;
      setMessages((prev) => mergeMessageIdempotent(prev, p.message as Message));
    });

    const offRead = realtime.on('read:updated', (p) => {
      if (String(p.chatId ?? '') !== chat.id || !Array.isArray(p.messageIds)) return;
      const ids = new Set(p.messageIds.map(String));
      setMessages((prev) =>
        prev.map((m) => (ids.has(m.id) ? { ...m, status: 'read' } : m))
      );
    });

    const offTheme = realtime.on('chat:theme_updated', (p) => {
      if (String(p.chatId ?? '') !== chat.id || !p.settings) return;
      onChatUpdatedRef.current({ ...chatRef.current, settings: p.settings as ChatSettings });
    });

    return () => {
      offCreated();
      offUpdated();
      offDeleted();
      offRead();
      offTheme();
    };
  }, [chat.id, currentUserId]);

  const handleJumpToMessage = (msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(msgId);
    setTimeout(() => setHighlightedId((cur) => (cur === msgId ? null : cur)), 1600);
  };

  const handleLoadOlder = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.getMessages(chat.id, { limit: 35, before: nextCursor });
      setMessages((prev) => prependMessagesDedup(prev, res.messages));
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    realtime.sendTyping(chat.id, val.trim().length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      realtime.sendTyping(chat.id, false);
    }, 2200);
  };

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    realtime.sendTyping(chat.id, false);
    try {
      if (editingMsg) {
        const res = await api.editMessage(editingMsg.id, text);
        setMessages((prev) => mergeMessageIdempotent(prev, res.message));
        setEditingMsg(null);
        setDraft('');
      } else {
        setDraft('');
        const res = await api.sendMessage(chat.id, {
          type: 'text',
          content: text,
          replyToId: replyTo?.id ?? null,
        });
        setReplyTo(null);
        setMessages((prev) => mergeMessageIdempotent(prev, res.message));
        requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
      setTimeout(() => setUploadError(''), 3000);
    }
  };

  const handleUploadFile = async (file: File) => {
    setShowAttach(false);
    setUploadError('');
    setUploadPct(0);
    try {
      const up = await api.uploadMedia(file, {
        bucket: 'chat-media',
        chatId: chat.id,
        onProgress: (pct) => setUploadPct(pct),
      });
      const res = await api.sendMessage(chat.id, {
        type: up.messageType,
        mediaUrl: up.url,
        mediaId: up.id,
        mediaMime: up.mimeType,
        mediaName: up.fileName,
        mediaSize: up.sizeBytes,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      setMessages((prev) => mergeMessageIdempotent(prev, res.message));
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
      setTimeout(() => setUploadError(''), 3500);
    } finally {
      setUploadPct(null);
    }
  };

  const handleSendVoice = async (blob: Blob, durationSec: number, waveform: number[]) => {
    setRecording(false);
    setUploadPct(0);
    try {
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      const up = await api.uploadMedia(blob, {
        bucket: 'chat-media',
        chatId: chat.id,
        filename: `voice-${Date.now()}.${ext}`,
        onProgress: (pct) => setUploadPct(pct),
      });
      const res = await api.sendMessage(chat.id, {
        type: 'audio',
        mediaUrl: up.url,
        mediaId: up.id,
        mediaMime: up.mimeType,
        mediaName: up.fileName,
        mediaSize: up.sizeBytes,
        mediaDuration: durationSec,
        mediaWaveform: waveform,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      setMessages((prev) => mergeMessageIdempotent(prev, res.message));
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
      setTimeout(() => setUploadError(''), 3500);
    } finally {
      setUploadPct(null);
    }
  };

  const handleSendSticker = async (sticker: Sticker) => {
    setShowPicker(false);
    try {
      const res = await api.sendMessage(chat.id, {
        type: 'sticker',
        stickerId: sticker.id,
        replyToId: replyTo?.id ?? null,
      });
      setReplyTo(null);
      setMessages((prev) => mergeMessageIdempotent(prev, res.message));
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    }
  };

  const runSearch = async () => {
    if (!searchQ.trim() && !searchType && !searchSender && !searchDateFrom) {
      setSearchResults(null);
      return;
    }
    const res = await api.getMessages(chat.id, {
      limit: 60,
      q: searchQ.trim() || undefined,
      mediaType: searchType || undefined,
      senderId: searchSender || undefined,
      dateFrom: searchDateFrom || undefined,
    });
    setSearchResults(res.messages);
  };

  const displayedMessages = searchResults ?? messages;
  const grouped = useMemo(() => groupMessagesByDate(displayedMessages), [displayedMessages]);

  const spacingClass =
    chat.settings.chatSpacing === 'compact'
      ? 'space-y-1.5'
      : chat.settings.chatSpacing === 'spacious'
        ? 'space-y-4'
        : 'space-y-2.5';

  const isLightWallpaper =
    chat.settings.wallpaperType === 'solid' && isHexLight(chat.settings.wallpaperValue || '#0B141A');

  const bgClass =
    chat.settings.wallpaperType === 'default'
      ? 'zw-doodle-dark'
      : isLightWallpaper
        ? 'zw-doodle-light'
        : '';

  const bgStyle: React.CSSProperties =
    chat.settings.wallpaperType === 'solid'
      ? isLightWallpaper
        ? {}
        : { backgroundColor: chat.settings.wallpaperValue }
      : chat.settings.wallpaperType === 'gradient'
        ? { background: chat.settings.wallpaperValue }
        : chat.settings.wallpaperType === 'builtin' || chat.settings.wallpaperType === 'custom'
          ? {
              backgroundImage: `url(${chat.settings.wallpaperValue})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : {};

  const subtitle = useMemo(() => {
    if (typingUsers.length > 0) return t(lang, 'typing');
    if (chat.type === 'saved') return t(lang, 'savedDesc');
    if (chat.type === 'group') return `${chat.members.length} ${t(lang, 'members')}`;
    if (chat.otherUser?.isOnline) return t(lang, 'online');
    if (chat.otherUser?.lastSeen) return `${t(lang, 'lastSeen')} ${formatTimeShort(chat.otherUser.lastSeen, lang)}`;
    return t(lang, 'offline');
  }, [chat, lang, typingUsers]);

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <section
      className="relative flex-1 flex flex-col min-w-0 max-w-full overflow-x-hidden h-full bg-[#0B141A]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file && !sendBlocked && !sendRestricted) handleUploadFile(file);
      }}
    >
      {/* Wallpaper layer */}
      <div
        className={`absolute inset-0 pointer-events-none transition-all ${bgClass}`}
        style={{ ...bgStyle, filter: `brightness(${chat.settings.wallpaperBrightness}%)` }}
        aria-hidden="true"
      />

      {/* Header */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-white/90 dark:bg-[#101827]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
            aria-label={t(lang, 'back')}
          >
            <BackIcon className="w-5 h-5" />
          </button>
          <button type="button" onClick={onOpenInfo} className="flex items-center gap-2.5 min-w-0 text-start">
            <Avatar
              name={displayName}
              src={chat.avatarUrl}
              size="sm"
              online={chat.type === 'private' && Boolean(chat.otherUser?.isOnline)}
              seed={chat.id}
              icon={
                chat.type === 'saved' ? (
                  <Bookmark className="w-4 h-4" />
                ) : chat.type === 'group' && !chat.avatarUrl ? (
                  <UsersRound className="w-4 h-4" />
                ) : undefined
              }
            />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">{displayName}</h2>
              <p className={`text-[11px] truncate ${typingUsers.length > 0 ? 'text-[#7961F2] font-medium' : 'text-slate-500 dark:text-[#8B98AF]'}`}>
                {subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            title={t(lang, 'searchInChat')}
            aria-label={t(lang, 'searchInChat')}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              searchOpen ? 'bg-[#7961F2]/15 text-[#7961F2]' : 'text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            title={t(lang, 'customizeChat')}
            aria-label={t(lang, 'customizeChat')}
            className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg text-xs font-medium transition-colors ${
              showCustomize
                ? 'bg-[#00A884] text-white'
                : 'bg-[#00A884]/12 text-[#00A884] hover:bg-[#00A884]/20'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span className="hidden sm:inline">{lang === 'ar' ? 'الثيمات' : 'Themes'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenInfo}
            title={t(lang, 'chatInfo')}
            aria-label={t(lang, 'chatInfo')}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* In-chat search bar */}
      {searchOpen && (
        <div className="relative z-20 px-4 py-2.5 bg-white/95 dark:bg-[#101827]/95 border-b border-slate-200 dark:border-white/[0.08] space-y-2 animate-zw-fade">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              placeholder={t(lang, 'searchInChat')}
              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#151F30] focus:outline-none focus:ring-1 focus:ring-[#7961F2]"
            />
            <select
              value={searchType}
              onChange={(e) => setSearchType(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#151F30]"
            >
              <option value="">{t(lang, 'allTypes')}</option>
              <option value="text">{t(lang, 'typeText')}</option>
              <option value="image">{t(lang, 'typeImage')}</option>
              <option value="video">{t(lang, 'typeVideo')}</option>
              <option value="audio">{t(lang, 'typeAudio')}</option>
              <option value="file">{t(lang, 'typeFile')}</option>
            </select>
            {chat.type === 'group' && (
              <select
                value={searchSender}
                onChange={(e) => setSearchSender(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#151F30]"
              >
                <option value="">{t(lang, 'allSenders')}</option>
                {chat.members.map((m) => (
                  <option key={m.id} value={m.id}>{m.displayName}</option>
                ))}
              </select>
            )}
            <input
              type="date"
              value={searchDateFrom}
              onChange={(e) => setSearchDateFrom(e.target.value)}
              className="px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#151F30]"
            />
            <button
              type="button"
              onClick={runSearch}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#7961F2] text-white"
            >
              {t(lang, 'allTypes') === 'All' ? 'Filter' : 'بحث'}
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={() => { setSearchQ(''); setSearchType(''); setSearchSender(''); setSearchDateFrom(''); setSearchResults(null); }}
                className="px-2.5 py-1.5 rounded-lg text-xs text-rose-500 hover:bg-rose-500/10"
              >
                {t(lang, 'reset')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Group Announcement */}
      {chat.type === 'group' && chat.announcement && (
        <div
          className={`relative z-10 flex items-center gap-2.5 px-4 py-2 backdrop-blur-md border-b text-xs font-medium ${
            isLightWallpaper
              ? 'bg-white/90 text-[#111B21] border-black/10'
              : 'bg-[#182229]/90 text-[#E9EDEF] border-white/[0.08]'
          }`}
        >
          <Megaphone className="w-4 h-4 text-[#00A884] shrink-0" />
          <span className="truncate">{chat.announcement}</span>
        </div>
      )}

      {/* Pinned Message Bar */}
      {chat.pinnedMessage && !chat.pinnedMessage.isDeleted && (
        <div className="relative z-10 flex items-center justify-between gap-2 px-4 py-2 bg-white/85 dark:bg-[#151F30]/85 backdrop-blur-sm border-b border-slate-200 dark:border-white/[0.06] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-[#7961F2] shrink-0" />
            <span className="font-semibold text-[#7961F2] shrink-0">{t(lang, 'pinnedMessage')}:</span>
            <span className="truncate text-slate-600 dark:text-[#CBD5E1]">
              {chat.pinnedMessage.content || chat.pinnedMessage.mediaName || chat.pinnedMessage.type}
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              await api.togglePinMessage(chat.pinnedMessage!.id);
              const refreshed = await api.getChat(chat.id);
              onChatUpdated(refreshed.chat);
            }}
            className="text-slate-400 hover:text-slate-800 dark:hover:text-white"
            aria-label={t(lang, 'unpin')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Messages area */}
      <div className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden zw-scroll px-2.5 sm:px-6 py-4">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-6 h-6 animate-spin text-[#7961F2]" />
          </div>
        ) : (
          <div className="max-w-4xl mx-auto">
            {hasMore && !searchResults && (
              <div className="flex justify-center mb-4">
                <button
                  type="button"
                  onClick={handleLoadOlder}
                  disabled={loadingMore}
                  className="px-4 py-1.5 rounded-full text-xs font-medium bg-white/90 dark:bg-[#151F30]/90 border border-slate-200 dark:border-white/10 hover:border-[#7961F2] transition-colors"
                >
                  {loadingMore ? '...' : t(lang, 'loadOlder')}
                </button>
              </div>
            )}

            {grouped.length === 0 ? (
              <div className="py-20 text-center text-xs text-slate-500 dark:text-[#8B98AF]">
                {searchResults ? t(lang, 'noResults') : (lang === 'ar' ? 'ابدأ المحادثة بإرسال أول رسالة.' : 'Start the conversation by sending a message.')}
              </div>
            ) : (
              grouped.map((g) => (
                <div key={g.dateKey} className="mb-4">
                  <div className="flex justify-center my-3">
                    <span
                      className={`px-3.5 py-1 rounded-xl text-[11px] font-semibold shadow-sm backdrop-blur-sm ${
                        isLightWallpaper
                          ? 'bg-white/90 text-[#54656F] border border-black/[0.06]'
                          : 'bg-[#182229]/90 text-[#8696A0] border border-white/[0.06]'
                      }`}
                    >
                      {formatDateHeading(g.dateKey, lang)}
                    </span>
                  </div>
                  <div className={spacingClass}>
                    {g.items.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        lang={lang}
                        message={msg}
                        isOwn={msg.senderId === currentUserId}
                        isGroup={chat.type === 'group'}
                        canModerate={canModerate}
                        highlighted={highlightedId === msg.id}
                        settings={chat.settings}
                        myBubblePreset={myBubblePreset}
                        onReply={(m) => {
                          setEditingMsg(null);
                          setReplyTo(m);
                          requestAnimationFrame(() => composerRef.current?.focus());
                        }}
                        onEdit={(m) => {
                          setReplyTo(null);
                          setEditingMsg(m);
                          setDraft(m.content);
                          requestAnimationFrame(() => composerRef.current?.focus());
                        }}
                        onDeleteForMe={async (m) => {
                          setMessages((prev) => prev.filter((it) => it.id !== m.id));
                          await api.deleteMessage(m.id, 'me');
                        }}
                        onDeleteForEveryone={async (m) => {
                          await api.deleteMessage(m.id, 'everyone');
                          setMessages((prev) =>
                            prev.map((it) =>
                              it.id === m.id
                                ? { ...it, isDeleted: true, content: '', mediaUrl: null, sticker: null }
                                : it
                            )
                          );
                        }}
                        onChangeMyBubblePreset={onChangeMyBubblePreset}
                        onReact={async (m, emoji) => {
                          const res = await api.toggleReaction(m.id, emoji);
                          setMessages((prev) => mergeMessageIdempotent(prev, res.message));
                        }}
                        onPin={async (m) => {
                          const res = await api.togglePinMessage(m.id);
                          setMessages((prev) => mergeMessageIdempotent(prev, res.message));
                          const refreshed = await api.getChat(chat.id);
                          onChatUpdated(refreshed.chat);
                        }}
                        onForward={onForwardMessage}
                        onSave={async (m) => {
                          const res = await api.toggleSavedMessage(m.id);
                          setMessages((prev) => prev.map((it) => (it.id === m.id ? { ...it, isSaved: res.saved } : it)));
                        }}
                        onJumpToMessage={handleJumpToMessage}
                        onOpenMedia={onOpenMedia}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="relative z-20 px-2.5 sm:px-5 py-2.5 pb-safe bg-white/95 dark:bg-[#101827]/95 backdrop-blur-xl border-t border-slate-200 dark:border-white/[0.06] max-w-full">
        {uploadPct !== null && (
          <div className="mb-2 space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#8B98AF]">
              <span>{t(lang, 'uploading')}</span>
              <span className="tabular-nums">{uploadPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div className="h-full bg-[#7961F2] transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
          </div>
        )}

        {uploadError && (
          <div className="mb-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500">
            {uploadError}
          </div>
        )}

        {(replyTo || editingMsg) && (
          <div className="mb-2 flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#151F30] text-xs border-s-2 border-[#7961F2]">
            <div className="min-w-0">
              <div className="font-semibold text-[#7961F2]">
                {editingMsg ? t(lang, 'edit') : `${t(lang, 'reply')}: ${replyTo?.sender?.displayName ?? ''}`}
              </div>
              <div className="truncate text-slate-500 dark:text-[#8B98AF]">
                {(editingMsg ?? replyTo)?.content || (editingMsg ?? replyTo)?.mediaName || (editingMsg ?? replyTo)?.type}
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setReplyTo(null); setEditingMsg(null); setDraft(''); }}
              className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              aria-label={t(lang, 'cancel')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {sendBlocked ? (
          <div className="py-2.5 text-center text-xs text-rose-500 font-medium">{t(lang, 'blockedBanner')}</div>
        ) : sendRestricted ? (
          <div className="py-2.5 text-center text-xs text-slate-500 dark:text-[#8B98AF]">{t(lang, 'restrictedBanner')}</div>
        ) : recording ? (
          <VoiceRecorder lang={lang} onSend={handleSendVoice} onCancel={() => setRecording(false)} />
        ) : (
          <form onSubmit={handleSendText} className="relative flex items-end gap-2 max-w-4xl mx-auto">
            {showPicker && (
              <div className="fixed bottom-20 inset-x-3 sm:absolute sm:bottom-14 sm:inset-x-auto sm:start-0 z-40">
                <StickerPicker
                  lang={lang}
                  onSelectEmoji={(em) => setDraft((d) => d + em)}
                  onSelectSticker={handleSendSticker}
                  onClose={() => setShowPicker(false)}
                />
              </div>
            )}

            {showAttach && (
              <div className="absolute bottom-14 start-10 z-30 w-48 py-1.5 rounded-2xl bg-white dark:bg-[#151F30] border border-slate-200 dark:border-white/10 shadow-2xl animate-zw-pop text-xs">
                <button
                  type="button"
                  onClick={() => { setShowAttach(false); mediaInputRef.current?.click(); }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <ImageIcon className="w-4 h-4 text-[#7961F2]" />
                  <span>{t(lang, 'photoOrVideo')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setShowAttach(false); docInputRef.current?.click(); }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <FileText className="w-4 h-4 text-[#4D8BFF]" />
                  <span>{t(lang, 'document')}</span>
                </button>
              </div>
            )}

            <input
              ref={mediaInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadFile(file);
                e.target.value = '';
              }}
            />
            <input
              ref={docInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.zip,application/pdf,application/zip,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => { setShowPicker((v) => !v); setShowAttach(false); }}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/10 hover:text-[#7961F2] shrink-0"
              aria-label={t(lang, 'stickers')}
            >
              <Smile className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => { setShowAttach((v) => !v); setShowPicker(false); }}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/10 hover:text-[#7961F2] shrink-0"
              aria-label={t(lang, 'attach')}
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <textarea
              ref={composerRef}
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendText();
                }
              }}
              placeholder={t(lang, 'messagePlaceholder')}
              className="flex-1 max-h-28 resize-none px-4 py-2.5 rounded-2xl text-[15px] bg-slate-100 dark:bg-[#1E2A33] border border-transparent focus:border-[#00A884]/70 focus:outline-none placeholder:text-slate-400 dark:placeholder:text-[#8696A0]"
            />

            {draft.trim().length > 0 ? (
              <button
                type="submit"
                className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#02b992] text-white flex items-center justify-center shrink-0 active:scale-95 transition-all shadow-sm"
                aria-label={t(lang, 'send')}
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRecording(true)}
                className="w-10 h-10 rounded-full bg-[#00A884]/15 text-[#00A884] hover:bg-[#00A884] hover:text-white flex items-center justify-center shrink-0 transition-colors"
                aria-label={t(lang, 'voiceRecord')}
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Customization Drawer */}
      {showCustomize && (
        <ChatCustomizationDrawer
          lang={lang}
          chatId={chat.id}
          initial={chat.settings}
          onApply={(nextSettings: ChatSettings) => {
            onChatUpdated({ ...chat, settings: nextSettings });
          }}
          onClose={() => setShowCustomize(false)}
        />
      )}
    </section>
  );
}
