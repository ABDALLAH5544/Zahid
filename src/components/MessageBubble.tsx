import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  Check,
  CheckCheck,
  Copy,
  Download,
  EyeOff,
  FileText,
  Forward,
  MoreHorizontal,
  Palette,
  Pause,
  Pencil,
  Pin,
  Play,
  Reply,
  SmilePlus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BUBBLE_PRESETS, QUICK_REACTIONS, t } from '../i18n/translations';
import type { BubblePreset, ChatSettings, Language, Message } from '../types';
import { formatTimeShort } from '../utils/chatHelpers';
import { formatDuration, formatFileSize } from '../utils/validation';
import { Avatar } from './BrandLogo';

interface MessageBubbleProps {
  lang: Language;
  message: Message;
  isOwn: boolean;
  isGroup: boolean;
  canModerate: boolean;
  highlighted?: boolean;
  settings: ChatSettings;
  myBubblePreset: BubblePreset;
  onReply: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onDeleteForMe: (msg: Message) => void;
  onDeleteForEveryone: (msg: Message) => void;
  onChangeMyBubblePreset: (preset: BubblePreset) => void;
  onReact: (msg: Message, emoji: string) => void;
  onPin: (msg: Message) => void;
  onForward: (msg: Message) => void;
  onSave: (msg: Message) => void;
  onJumpToMessage?: (msgId: string) => void;
  onOpenMedia: (url: string, mime: string, name: string) => void;
}

/** Detect whether a hex background color is bright so text switches cleanly to dark/light */
export function isHexLight(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 165;
}

function VoicePlayer({
  url,
  duration,
  waveform,
  isOwn,
  isLightBubble,
}: {
  url: string;
  duration: number | null;
  waveform: number[] | null;
  isOwn: boolean;
  isLightBubble: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);

  const bars =
    waveform && waveform.length > 0
      ? waveform
      : Array.from({ length: 26 }, (_, i) => 0.25 + Math.abs(Math.sin(i * 0.65)) * 0.6);
  const progress = duration && duration > 0 ? Math.min(1, current / duration) : 0;

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().catch(() => undefined);
      setPlaying(true);
    }
  };

  return (
    <div className="flex items-center gap-2.5 w-[210px] sm:w-[250px] max-w-full">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onTimeUpdate={(e) => setCurrent((e.target as HTMLAudioElement).currentTime)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
          isLightBubble
            ? 'bg-[#00A884] text-white'
            : isOwn
              ? 'bg-white/25 text-white'
              : 'bg-[#00A884] text-white'
        }`}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-[2px] h-7">
          {bars.map((val, idx) => {
            const filled = idx / bars.length <= progress;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors ${
                  isLightBubble
                    ? filled
                      ? 'bg-[#00A884]'
                      : 'bg-slate-400/45'
                    : isOwn
                      ? filled
                        ? 'bg-white'
                        : 'bg-white/35'
                      : filled
                        ? 'bg-[#00A884]'
                        : 'bg-slate-400/40 dark:bg-white/20'
                }`}
                style={{ height: `${Math.max(18, Math.round(val * 100))}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] tabular-nums opacity-85">
          <span>{formatDuration(playing ? current : duration)}</span>
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))}
            className="px-1.5 py-0.5 rounded bg-black/15 hover:bg-black/25 font-medium"
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}

const SWIPE_THRESHOLD = 52;
const SWIPE_MAX = 84;
const LONG_PRESS_MS = 420;

export function MessageBubble({
  lang,
  message,
  isOwn,
  isGroup,
  canModerate,
  highlighted,
  settings,
  myBubblePreset,
  onReply,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
  onChangeMyBubblePreset,
  onReact,
  onPin,
  onForward,
  onSave,
  onJumpToMessage,
  onOpenMedia,
}: MessageBubbleProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showBubblePicker, setShowBubblePicker] = useState(false);
  const [copied, setCopied] = useState(false);

  // Swipe-to-reply gesture state
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [pressing, setPressing] = useState(false);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<{ x: number; y: number; active: boolean; axis: 'none' | 'x' | 'y' }>({
    x: 0,
    y: 0,
    active: false,
    axis: 'none',
  });
  const triggeredLongPressRef = useRef(false);

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setPressing(false);
  };

  useEffect(() => {
    return () => cancelLongPress();
  }, []);

  // Lock Escape key to close action sheet
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSheetOpen(false);
        setShowBubblePicker(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  if (message.type === 'system') {
    return (
      <div className="flex justify-center my-2.5 px-2">
        <span className="px-3.5 py-1.5 rounded-2xl text-[11.5px] font-semibold bg-[#182229]/90 text-[#FFD279] border border-white/[0.08] shadow-sm text-center max-w-[92%] break-words">
          {message.content}
        </span>
      </div>
    );
  }

  const openActionSheet = (openBubbles = false) => {
    if (message.isDeleted) return;
    setShowBubblePicker(openBubbles);
    setSheetOpen(true);
    try {
      navigator.vibrate?.(18);
    } catch {
      // ignore if unsupported
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (message.isDeleted) return;
    // Ignore non-left mouse clicks (right click opens context menu)
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Don't hijack button/link clicks inside the bubble
    const target = e.target as HTMLElement;
    if (target.closest('button, a, audio, video, input')) return;

    triggeredLongPressRef.current = false;
    startPointRef.current = { x: e.clientX, y: e.clientY, active: true, axis: 'none' };
    setPressing(true);

    cancelLongPress();
    longPressTimerRef.current = setTimeout(() => {
      if (startPointRef.current.active && startPointRef.current.axis === 'none') {
        triggeredLongPressRef.current = true;
        startPointRef.current.active = false;
        setPressing(false);
        openActionSheet(false);
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPointRef.current.active) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;

    if (startPointRef.current.axis === 'none') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        // User is scrolling vertically -> abort swipe & long-press
        startPointRef.current.axis = 'y';
        startPointRef.current.active = false;
        cancelLongPress();
        return;
      }
      if (Math.abs(dx) > 10) {
        cancelLongPress();
        if (dx < 0) {
          // Swiping LEFT triggers reply!
          startPointRef.current.axis = 'x';
          setSwiping(true);
        } else {
          startPointRef.current.axis = 'y';
          startPointRef.current.active = false;
          return;
        }
      }
    }

    if (startPointRef.current.axis === 'x') {
      const clamped = Math.max(-SWIPE_MAX, Math.min(0, dx));
      setSwipeX(clamped);
    }
  };

  const handlePointerEnd = () => {
    cancelLongPress();
    if (startPointRef.current.axis === 'x') {
      if (swipeX <= -SWIPE_THRESHOLD && !message.isDeleted) {
        try {
          navigator.vibrate?.(16);
        } catch {
          // ignore
        }
        onReply(message);
      }
    }
    startPointRef.current.active = false;
    startPointRef.current.axis = 'none';
    setSwiping(false);
    setSwipeX(0);
  };

  // Determine styling: outgoing messages obey the user's global 10-shape bubble preset!
  const effectivePreset: BubblePreset = isOwn ? myBubblePreset : 'classic';
  const presetClass =
    message.type === 'sticker'
      ? ''
      : isOwn
        ? `zw-bubble-${effectivePreset}`
        : '';

  const isCustomPresetStyled =
    isOwn &&
    message.type !== 'sticker' &&
    effectivePreset !== 'classic' &&
    effectivePreset !== 'rounded';

  const rawBgColor = isOwn ? settings.outgoingColor : settings.incomingColor;
  const isLightBubble =
    message.type !== 'sticker' &&
    !isCustomPresetStyled &&
    !(isOwn && settings.useGradient) &&
    isHexLight(rawBgColor);

  const opacity = settings.bubbleOpacity / 100;
  const bgStyle: React.CSSProperties =
    message.type === 'sticker'
      ? { background: 'transparent' }
      : isCustomPresetStyled
        ? { opacity }
        : isOwn
          ? settings.useGradient
            ? {
                background: `linear-gradient(135deg, ${settings.outgoingColor}, #4D8BFF)`,
                opacity,
              }
            : {
                backgroundColor: settings.outgoingColor,
                opacity,
              }
          : {
              backgroundColor: settings.incomingColor,
              opacity,
              borderRadius: '18px',
              borderStartStartRadius: '4px',
            };

  const fontSizeClass =
    settings.fontSize === 'sm'
      ? 'text-[13.5px]'
      : settings.fontSize === 'lg'
        ? 'text-[17px]'
        : 'text-[15px]';

  const handleCopy = () => {
    if (!message.content) return;
    navigator.clipboard?.writeText(message.content).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
    setSheetOpen(false);
  };

  // Tail only for classic preset on non-sticker messages
  const showTail =
    message.type !== 'sticker' &&
    ((isOwn && effectivePreset === 'classic') || (!isOwn && settings.bubbleStyle === 'classic'));
  const tailColor = isOwn && settings.useGradient ? settings.outgoingColor : rawBgColor;

  const swipeProgress = Math.min(1, Math.abs(swipeX) / SWIPE_THRESHOLD);

  return (
    <>
      <div
        id={`msg-${message.id}`}
        className={`group relative w-full max-w-full min-w-0 flex items-end gap-2 py-0.5 select-none sm:select-auto ${
          isOwn ? 'flex-row-reverse' : 'flex-row'
        } ${highlighted ? 'animate-zw-flash' : ''}`}
      >
        {/* Emerging Reply Arrow during swipe LEFT */}
        {swipeX < -6 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 end-2 -translate-y-1/2 z-0 flex items-center justify-center rounded-full bg-[#00A884] text-white shadow-lg"
            style={{
              width: 34,
              height: 34,
              opacity: swipeProgress,
              transform: `translateY(-50%) scale(${0.6 + swipeProgress * 0.45})`,
            }}
          >
            <Reply className="w-4 h-4" />
          </div>
        )}

        {isGroup && !isOwn && (
          <div className="shrink-0">
            <Avatar
              name={message.sender?.displayName ?? '?'}
              src={message.sender?.avatarUrl}
              size="xs"
              seed={message.sender?.username ?? message.senderId ?? 'u'}
            />
          </div>
        )}

        <div
          className={`flex flex-col min-w-0 max-w-[84%] sm:max-w-[70%] relative z-10 ${
            isOwn ? 'items-end' : 'items-start'
          } ${swiping ? '' : 'transition-transform duration-200 ease-out'}`}
          style={{
            transform: `translateX(${swipeX}px) ${pressing ? 'scale(0.97)' : 'scale(1)'}`,
            touchAction: 'pan-y',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onContextMenu={(e) => {
            if (message.isDeleted) return;
            e.preventDefault();
            openActionSheet(false);
          }}
        >
          <div
            onDoubleClick={() => {
              if (!message.isDeleted && !triggeredLongPressRef.current) {
                onReact(message, '❤️');
              }
            }}
            className={`relative max-w-full min-w-0 px-3.5 py-2 transition-all ${presetClass} ${
              message.type === 'sticker'
                ? 'p-1 shadow-none'
                : isCustomPresetStyled
                  ? ''
                  : isLightBubble
                    ? 'text-[#111B21]'
                    : isOwn
                      ? 'text-[#F0F4F8]'
                      : 'text-[#E9EDEF] border border-white/[0.06] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
            }`}
            style={bgStyle}
          >
            {/* Classic WhatsApp-style corner tail */}
            {showTail && (
              <span
                aria-hidden="true"
                className={`absolute top-0 w-2.5 h-3 pointer-events-none ${
                  isOwn ? '-end-[7px]' : '-start-[7px]'
                }`}
                style={{
                  backgroundColor: tailColor,
                  opacity,
                  clipPath:
                    lang === 'ar'
                      ? isOwn
                        ? 'polygon(0 0, 100% 0, 100% 100%)'
                        : 'polygon(0 0, 100% 0, 0 100%)'
                      : isOwn
                        ? 'polygon(0 0, 100% 0, 0 100%)'
                        : 'polygon(0 0, 100% 0, 100% 100%)',
                }}
              />
            )}

            {/* Sender name inside group */}
            {isGroup && !isOwn && message.sender && message.type !== 'sticker' && (
              <div
                className="text-[12px] font-bold mb-0.5 leading-snug truncate"
                style={{ color: message.sender.profileTheme || '#53BDEB' }}
              >
                {message.sender.displayName}
              </div>
            )}

            {/* Forwarded / Pinned tags */}
            {!message.isDeleted &&
              (message.forwardedFromId || message.isPinned) &&
              message.type !== 'sticker' && (
                <div className="flex items-center flex-wrap gap-2 text-[10.5px] opacity-80 mb-1">
                  {message.forwardedFromId && (
                    <span className="inline-flex items-center gap-1">
                      <Forward className="w-3 h-3" /> {t(lang, 'forwarded')}
                    </span>
                  )}
                  {message.isPinned && (
                    <span className="inline-flex items-center gap-1">
                      <Pin className="w-3 h-3" /> {t(lang, 'pinnedMessage')}
                    </span>
                  )}
                </div>
              )}

            {/* Clickable Reply quote */}
            {!message.isDeleted && message.replyTo && (
              <button
                type="button"
                onClick={() => onJumpToMessage?.(message.replyTo!.id)}
                className={`w-full text-start mb-2 px-2.5 py-1.5 rounded-xl text-[12px] border-s-[3px] transition-colors max-w-full overflow-hidden ${
                  isLightBubble
                    ? 'bg-black/[0.06] hover:bg-black/[0.1] border-[#00A884]'
                    : 'bg-black/25 hover:bg-black/35 border-[#00A884]'
                }`}
              >
                <div
                  className={`font-bold truncate ${
                    isLightBubble ? 'text-[#008069]' : 'text-[#53BDEB]'
                  }`}
                >
                  {message.replyTo.senderName || (lang === 'ar' ? 'رسالة' : 'Message')}
                </div>
                <div className="opacity-85 truncate">
                  {message.replyTo.isDeleted
                    ? t(lang, 'deletedMessage')
                    : message.replyTo.content ||
                      message.replyTo.mediaName ||
                      message.replyTo.type}
                </div>
              </button>
            )}

            {/* Body content */}
            {message.isDeleted ? (
              <p className="text-xs italic opacity-75">{t(lang, 'deletedMessage')}</p>
            ) : message.type === 'sticker' && message.sticker ? (
              <div
                className={`w-32 h-32 ${message.sticker.isAnimated ? 'animate-zw-sticker' : ''}`}
              >
                {message.sticker.mediaUrl ? (
                  <img
                    src={message.sticker.mediaUrl}
                    alt={message.sticker.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-lg"
                  />
                ) : message.sticker.svgMarkup ? (
                  <img
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(
                      message.sticker.svgMarkup
                    )}`}
                    alt={message.sticker.label}
                    className="w-full h-full object-contain drop-shadow-lg"
                  />
                ) : null}
              </div>
            ) : message.type === 'image' && message.mediaUrl ? (
              <div className="space-y-1.5 max-w-full">
                <button
                  type="button"
                  onClick={() =>
                    onOpenMedia(
                      message.mediaUrl!,
                      message.mediaMime ?? 'image/jpeg',
                      message.mediaName ?? 'image'
                    )
                  }
                  className="block rounded-xl overflow-hidden max-w-full sm:max-w-[320px]"
                >
                  <img
                    src={message.mediaUrl}
                    alt={message.mediaName ?? 'Image'}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[300px] object-cover hover:opacity-95 transition-opacity"
                  />
                </button>
                {message.content && (
                  <p className={`${fontSizeClass} leading-[1.55] whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}>
                    {message.content}
                  </p>
                )}
              </div>
            ) : message.type === 'video' && message.mediaUrl ? (
              <div className="space-y-1.5 max-w-full sm:max-w-[320px]">
                <video
                  src={message.mediaUrl}
                  controls
                  preload="metadata"
                  className="w-full max-h-[260px] rounded-xl bg-black"
                />
                {message.content && (
                  <p className={`${fontSizeClass} leading-[1.55] whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}>
                    {message.content}
                  </p>
                )}
              </div>
            ) : message.type === 'audio' && message.mediaUrl ? (
              <VoicePlayer
                url={message.mediaUrl}
                duration={message.mediaDuration}
                waveform={message.mediaWaveform}
                isOwn={isOwn}
                isLightBubble={isLightBubble}
              />
            ) : message.type === 'file' && message.mediaUrl ? (
              <a
                href={`${message.mediaUrl}&download=1`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 max-w-full min-w-[190px] p-2 rounded-xl bg-black/15 hover:bg-black/25 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">
                    {message.mediaName ?? 'Document'}
                  </div>
                  <div className="text-[10px] opacity-75 tabular-nums">
                    {formatFileSize(message.mediaSize)}
                  </div>
                </div>
                <Download className="w-4 h-4 shrink-0 opacity-80" />
              </a>
            ) : (
              <p
                className={`${fontSizeClass} leading-[1.6] font-normal whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}
              >
                {message.content}
              </p>
            )}

            {/* Timestamp & Read Receipts */}
            <div
              className={`mt-1 flex items-center gap-1 text-[10.5px] tabular-nums leading-none ${
                message.type === 'sticker'
                  ? 'justify-end text-slate-200 bg-black/40 px-2 py-0.5 rounded-full w-fit ms-auto'
                  : isLightBubble
                    ? 'justify-end text-[#667781]'
                    : isOwn
                      ? 'justify-end text-white/80'
                      : 'justify-end text-[#94A3B8]'
              }`}
            >
              {message.isEdited && !message.isDeleted && <span>{t(lang, 'edited')}</span>}
              {message.isSaved && <Bookmark className="w-3 h-3 fill-current" />}
              <span>{formatTimeShort(message.createdAt, lang)}</span>
              {isOwn &&
                !message.isDeleted &&
                (message.status === 'read' ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" aria-label="Read" />
                ) : (
                  <Check className="w-3.5 h-3.5 opacity-85" aria-label="Sent" />
                ))}
            </div>
          </div>

          {/* Reactions strip overlapping bottom edge */}
          {message.reactions.length > 0 && (
            <div
              className={`flex flex-wrap gap-1 -mt-2 relative z-10 px-1 max-w-full ${
                isOwn ? 'justify-end' : 'justify-start'
              }`}
            >
              {message.reactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onReact(message, r.emoji)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border shadow-md transition-transform hover:scale-110 active:scale-95 ${
                    r.reactedByMe
                      ? 'bg-[#005C4B] border-[#00A884] text-white'
                      : 'bg-[#1D2A33] border-white/15 text-[#E9EDEF]'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="tabular-nums text-[10.5px] font-semibold">{r.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Subtle quick action triggers beside bubble on desktop */}
        {!message.isDeleted && (
          <div className="hidden sm:flex items-center gap-1 self-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={() => openActionSheet(false)}
              title={lang === 'ar' ? 'تفاعل وخيارات' : 'React & Actions'}
              className="w-7 h-7 rounded-full flex items-center justify-center bg-[#182229]/80 text-white/80 hover:text-white hover:bg-[#00A884] transition-colors backdrop-blur-sm"
              aria-label="React"
            >
              <SmilePlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              title={t(lang, 'reply')}
              className="w-7 h-7 rounded-full flex items-center justify-center bg-[#182229]/80 text-white/80 hover:text-white hover:bg-[#00A884] transition-colors backdrop-blur-sm"
              aria-label={t(lang, 'reply')}
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openActionSheet(false)}
              title={lang === 'ar' ? 'المزيد' : 'More'}
              className="w-7 h-7 rounded-full flex items-center justify-center bg-[#182229]/80 text-white/80 hover:text-white hover:bg-[#7961F2] transition-colors backdrop-blur-sm"
              aria-label="More actions"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Long-Press Floating Reaction Bar & Context Action Sheet (Never clipped on mobile or desktop!) */}
      {sheetOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-sm animate-zw-fade"
          onClick={() => {
            setSheetOpen(false);
            setShowBubblePicker(false);
          }}
        >
          <div
            className="w-full max-w-md space-y-2.5 animate-zw-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Floating quick reaction emoji bar */}
            <div className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-full bg-[#182436]/95 border border-white/15 shadow-2xl mx-auto w-fit max-w-full overflow-x-auto zw-no-scrollbar">
              {QUICK_REACTIONS.map((em) => {
                const active = message.reactions.some((r) => r.emoji === em && r.reactedByMe);
                return (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      onReact(message, em);
                      setSheetOpen(false);
                    }}
                    className={`w-10 h-10 rounded-full text-xl flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shrink-0 ${
                      active ? 'bg-[#00A884]/35 ring-2 ring-[#00A884]' : 'hover:bg-white/12'
                    }`}
                    aria-label={`React ${em}`}
                  >
                    {em}
                  </button>
                );
              })}
            </div>

            {/* Action Sheet Card */}
            <div className="rounded-3xl bg-[#131D2E] text-[#EDF1FB] border border-white/12 shadow-2xl overflow-hidden">
              {/* Sheet Header Preview */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-white/[0.03]">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-[#00A884] truncate">
                    {isOwn
                      ? lang === 'ar'
                        ? 'رسالتك'
                        : 'Your message'
                      : message.sender?.displayName ?? ''}
                  </div>
                  <div className="text-xs text-slate-300 truncate mt-0.5">
                    {message.content ||
                      message.mediaName ||
                      (message.type === 'sticker'
                        ? lang === 'ar'
                          ? 'ملصق'
                          : 'Sticker'
                        : message.type)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    setShowBubblePicker(false);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 shrink-0"
                  aria-label={t(lang, 'close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Inline 10-Shape Bubble Picker (Changes ALL of the user's messages globally!) */}
              {showBubblePicker ? (
                <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto zw-scroll">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                      <span>{t(lang, 'bubbleShapesTitle')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBubblePicker(false)}
                      className="text-[11px] text-[#00A884] font-semibold hover:underline shrink-0"
                    >
                      {t(lang, 'back')}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {BUBBLE_PRESETS.map((preset) => {
                      const active = myBubblePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onChangeMyBubblePreset(preset.id);
                            setSheetOpen(false);
                            setShowBubblePicker(false);
                          }}
                          className={`group text-start p-2.5 rounded-2xl border transition-all active:scale-[0.98] ${
                            active
                              ? 'border-[#00A884] bg-[#00A884]/15 ring-1 ring-[#00A884]/40'
                              : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                          }`}
                        >
                          <div
                            className={`px-2.5 py-1.5 text-[11px] font-semibold text-white mb-2 truncate zw-bubble-${preset.id}`}
                            style={{
                              background: preset.swatch,
                            }}
                          >
                            {lang === 'ar' ? 'مرحباً! ✨' : 'Hey there! ✨'}
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate">
                              {lang === 'ar' ? preset.labelAr : preset.labelEn}
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-[#00A884] shrink-0" />}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {lang === 'ar' ? preset.descAr : preset.descEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-2 space-y-1 text-sm">
                  {/* Highlighted Bubble Shape Switcher on own messages */}
                  {isOwn && (
                    <button
                      type="button"
                      onClick={() => setShowBubblePicker(true)}
                      className="w-full px-3.5 py-3 rounded-2xl flex items-center justify-between gap-3 bg-gradient-to-r from-[#7961F2]/25 via-[#4D8BFF]/20 to-[#00A884]/20 border border-[#7961F2]/35 hover:border-[#00A884]/60 transition-all mb-1.5"
                    >
                      <span className="flex items-center gap-2.5 font-bold text-white">
                        <Palette className="w-4 h-4 text-[#A78BFA]" />
                        <span>{t(lang, 'changeMyBubbles')}</span>
                      </span>
                      <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-[#A7F3D0]">
                        {lang === 'ar'
                          ? BUBBLE_PRESETS.find((b) => b.id === myBubblePreset)?.labelAr
                          : BUBBLE_PRESETS.find((b) => b.id === myBubblePreset)?.labelEn}
                      </span>
                    </button>
                  )}

                  {/* Quick primary actions row */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onReply(message);
                        setSheetOpen(false);
                      }}
                      className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                    >
                      <Reply className="w-4 h-4 text-[#00A884]" />
                      <span>{t(lang, 'reply')}</span>
                    </button>

                    {message.type === 'text' ? (
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                      >
                        <Copy className="w-4 h-4 text-[#38BDF8]" />
                        <span>{copied ? t(lang, 'copied') : t(lang, 'copy')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onForward(message);
                          setSheetOpen(false);
                        }}
                        className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                      >
                        <Forward className="w-4 h-4 text-[#38BDF8]" />
                        <span>{t(lang, 'forward')}</span>
                      </button>
                    )}

                    {message.type === 'text' && (
                      <button
                        type="button"
                        onClick={() => {
                          onForward(message);
                          setSheetOpen(false);
                        }}
                        className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                      >
                        <Forward className="w-4 h-4 text-[#60A5FA]" />
                        <span>{t(lang, 'forward')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onPin(message);
                        setSheetOpen(false);
                      }}
                      className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                    >
                      <Pin className="w-4 h-4 text-[#FBBF24]" />
                      <span>{message.isPinned ? t(lang, 'unpin') : t(lang, 'pin')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSave(message);
                        setSheetOpen(false);
                      }}
                      className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                    >
                      <Bookmark className="w-4 h-4 text-[#C084FC]" />
                      <span>{message.isSaved ? t(lang, 'savedLabel') : t(lang, 'save')}</span>
                    </button>

                    {isOwn && message.type === 'text' && (
                      <button
                        type="button"
                        onClick={() => {
                          onEdit(message);
                          setSheetOpen(false);
                        }}
                        className="px-3 py-2.5 rounded-xl flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold"
                      >
                        <Pencil className="w-4 h-4 text-[#34D399]" />
                        <span>{t(lang, 'edit')}</span>
                      </button>
                    )}
                  </div>

                  {/* Delete options: Delete for Me & Delete for Everyone */}
                  <div className="pt-1.5 mt-1.5 border-t border-white/[0.08] space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteForMe(message);
                        setSheetOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/15 transition-colors"
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>{t(lang, 'deleteForMe')}</span>
                    </button>
                    {(isOwn || canModerate) && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteForEveryone(message);
                          setSheetOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/15 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{t(lang, 'deleteForEveryone')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
