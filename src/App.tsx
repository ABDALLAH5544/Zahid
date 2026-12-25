import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { api } from './lib/api';
import { realtime } from './lib/realtime';
import { t } from './i18n/translations';
import type {
  BubblePreset,
  ChatSummary,
  Language,
  Message,
  NavSection,
  Profile,
  ThemeMode,
  UserSettings,
} from './types';
import { computeTotalUnread } from './utils/chatHelpers';
import { AuthScreen } from './components/AuthScreen';
import { BrandLogo } from './components/BrandLogo';
import { ChatInfoPanel } from './components/ChatInfoPanel';
import { ChatList } from './components/ChatList';
import { ChatPanel } from './components/ChatPanel';
import { ContactsView } from './components/ContactsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ForwardModal } from './components/ForwardModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { GroupsView } from './components/GroupsView';
import { LightboxModal } from './components/LightboxModal';
import { ProfileView } from './components/ProfileView';
import { ReportModal } from './components/ReportModal';
import { SettingsView } from './components/SettingsView';
import { SidebarNav } from './components/SidebarNav';

const DEFAULT_SETTINGS: UserSettings = {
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

function MessengerApp() {
  const [user, setUser] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [activeNav, setActiveNav] = useState<NavSection>('chats');
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [openCreateGroup, setOpenCreateGroup] = useState(false);
  const [typingByChat, setTypingByChat] = useState<Record<string, string[]>>({});
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [reportTarget, setReportTarget] = useState<{ targetUserId?: string; targetChatId?: string; targetMessageId?: string } | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string; mime: string; name: string } | null>(null);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);

  const lang: Language = settings.language;
  const theme: ThemeMode = settings.theme;
  const settingsRef = useRef(settings);
  const langRef = useRef(lang);
  settingsRef.current = settings;
  langRef.current = lang;

  // Sync HTML dir, lang, theme class, and accent CSS var
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.setProperty('--zw-accent', settings.accentColor || '#7961F2');
  }, [lang, theme, settings.accentColor]);

  const loadChats = useCallback(async () => {
    try {
      const res = await api.getChats();
      setChats(res.chats);
      setActiveChatId((cur) => {
        if (cur && res.chats.some((c) => c.id === cur)) return cur;
        if (typeof window !== 'undefined' && window.innerWidth >= 768 && res.chats.length > 0) {
          const community = res.chats.find((c) => c.id === 'zw-community-general');
          return community?.id ?? res.chats[0].id;
        }
        return cur;
      });
    } catch {
      // ignore
    }
  }, []);

  // Connect authenticated WebSocket & load chats once authenticated
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setChatsLoading(true);
    loadChats().finally(() => {
      if (!cancelled) setChatsLoading(false);
    });
    realtime.connect();

    const offChatUpdated = realtime.on('chat:updated', () => {
      void loadChats();
    });

    const offThemeUpdated = realtime.on('chat:theme_updated', (p) => {
      const cid = String(p.chatId ?? '');
      if (!cid || !p.settings) return;
      const nextSettings = p.settings as ChatSummary['settings'];
      setChats((prev) =>
        prev.map((c) => (c.id === cid ? { ...c, settings: nextSettings } : c))
      );
      if (settingsRef.current.messageAlerts && p.changedByName) {
        setToast({
          title: t(langRef.current, 'themeChangedToast'),
          body: String(p.changedByName),
        });
        setTimeout(() => setToast(null), 3000);
      }
    });

    const offChatRemoved = realtime.on('chat:removed', (p) => {
      const cid = String(p.chatId ?? '');
      if (!cid) return;
      setChats((prev) => prev.filter((c) => c.id !== cid));
      setActiveChatId((prev) => (prev === cid ? null : prev));
    });

    const offPresence = realtime.on('presence:update', (p) => {
      const uid = String(p.userId ?? '');
      if (!uid) return;
      const isOnline = Boolean(p.isOnline);
      const lastSeen = typeof p.lastSeen === 'string' ? p.lastSeen : null;
      setChats((prev) =>
        prev.map((c) => {
          const nextOther =
            c.otherUser && c.otherUser.id === uid
              ? { ...c.otherUser, isOnline, lastSeen: lastSeen ?? c.otherUser.lastSeen }
              : c.otherUser;
          const nextMembers = c.members.map((m) =>
            m.id === uid ? { ...m, isOnline, lastSeen: lastSeen ?? m.lastSeen } : m
          );
          return nextOther !== c.otherUser || nextMembers.some((m, i) => m !== c.members[i])
            ? { ...c, otherUser: nextOther, members: nextMembers }
            : c;
        })
      );
    });

    const offTyping = realtime.on('typing:update', (p) => {
      const cid = String(p.chatId ?? '');
      if (!cid) return;
      const name = String(p.displayName || p.username || '');
      const isTyping = Boolean(p.isTyping);
      if (!name) return;
      setTypingByChat((prev) => {
        const cur = prev[cid] ?? [];
        const next = isTyping
          ? cur.includes(name)
            ? cur
            : [...cur, name]
          : cur.filter((n) => n !== name);
        return { ...prev, [cid]: next };
      });
    });

    const offNotif = realtime.on('notification:created', (p) => {
      const title = String(p.title ?? '');
      const body = String(p.body ?? '');
      const curSettings = settingsRef.current;
      const curLang = langRef.current;
      if (curSettings.messageAlerts) {
        setToast({
          title,
          body: curSettings.showLockPreview ? body : (curLang === 'ar' ? 'إشعار جديد' : 'New alert'),
        });
        setTimeout(() => setToast(null), 3500);
      }
      if (
        curSettings.browserNotifications &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        new Notification(title, {
          body: curSettings.showLockPreview ? body : t(curLang, 'tagline'),
        });
      }
    });

    return () => {
      cancelled = true;
      offChatUpdated();
      offThemeUpdated();
      offChatRemoved();
      offPresence();
      offTyping();
      offNotif();
      realtime.disconnect();
    };
  }, [user, loadChats]);

  const activeChat = useMemo(() => chats.find((c) => c.id === activeChatId) ?? null, [chats, activeChatId]);
  const unreadMessages = useMemo(() => computeTotalUnread(chats), [chats]);
  const groups = useMemo(() => chats.filter((c) => c.type === 'group'), [chats]);

  const handleLogout = async () => {
    await api.logout();
    realtime.disconnect();
    setUser(null);
    setChats([]);
    setActiveChatId(null);
    setShowInfo(false);
    setActiveNav('chats');
  };

  const handleNavSelect = async (section: NavSection) => {
    setOpenCreateGroup(false);
    setShowInfo(false);
    if (section === 'saved') {
      const res = await api.openSavedChat();
      setChats((prev) => (prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]));
      setActiveChatId(res.chat.id);
      setActiveNav('chats');
      return;
    }
    setActiveNav(section);
  };

  const handleStartPrivateChat = async (userId: string) => {
    const res = await api.openPrivateChat(userId);
    setChats((prev) => {
      const exists = prev.some((c) => c.id === res.chat.id);
      return exists ? prev.map((c) => (c.id === res.chat.id ? res.chat : c)) : [res.chat, ...prev];
    });
    setActiveChatId(res.chat.id);
    setActiveNav('chats');
  };

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (user) {
      const res = await api.updateSettings(patch);
      setSettings(res.settings);
    }
  };

  const handleChatUpdated = (updated: ChatSummary) => {
    setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  if (!user) {
    return (
      <AuthScreen
        lang={lang}
        theme={theme}
        onToggleLang={() => setSettings((s) => ({ ...s, language: s.language === 'ar' ? 'en' : 'ar' }))}
        onToggleTheme={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}
        onAuthenticated={(u, s) => {
          setSettings(s);
          setUser(u);
          setActiveNav('chats');
        }}
      />
    );
  }

  const showSplitChat = activeNav === 'chats' || activeNav === 'archived';

  const hideMobileNav = showSplitChat && Boolean(activeChatId);

  return (
    <div className="h-[100dvh] w-full max-w-[100vw] flex overflow-hidden bg-[#F4F6FB] dark:bg-[#090D18] text-slate-900 dark:text-[#EDF1FB]">
      <SidebarNav
        lang={lang}
        active={activeNav}
        user={user}
        unreadMessages={unreadMessages}
        hideMobileNav={hideMobileNav}
        onSelect={handleNavSelect}
        onLogout={handleLogout}
      />

      {showSplitChat ? (
        <div className="flex-1 flex min-w-0 h-full overflow-hidden">
          <div className={`${activeChatId ? 'hidden md:flex' : 'flex'} h-full w-full md:w-auto`}>
            <ChatList
              lang={lang}
              mode={activeNav === 'archived' ? 'archived' : 'chats'}
              chats={chats}
              activeChatId={activeChatId}
              typingByChat={typingByChat}
              loading={chatsLoading}
              onSelectChat={(id) => {
                setActiveChatId(id);
                setChats((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
              }}
              onOpenSearch={() => setShowSearch(true)}
              onGoContacts={() => setActiveNav('contacts')}
              onNewGroup={() => { setOpenCreateGroup(true); setActiveNav('groups'); }}
            />
          </div>

          <main className={`${activeChatId ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 h-full`}>
            {activeChat ? (
              <ChatPanel
                lang={lang}
                chat={activeChat}
                currentUserId={user.id}
                myBubblePreset={settings.bubblePreset ?? 'classic'}
                typingUsers={typingByChat[activeChat.id] ?? []}
                onBackMobile={() => setActiveChatId(null)}
                onChatUpdated={handleChatUpdated}
                onChangeMyBubblePreset={async (preset: BubblePreset) => {
                  await handleUpdateSettings({ bubblePreset: preset });
                  setToast({
                    title: t(lang, 'bubbleUpdatedToast'),
                    body: lang === 'ar' ? 'تم تطبيق الشكل على جميع رسائلك' : 'Applied to all your messages',
                  });
                  setTimeout(() => setToast(null), 2600);
                }}
                onOpenInfo={() => setShowInfo((v) => !v)}
                onForwardMessage={(m) => setForwardMsg(m)}
                onOpenMedia={(url, mime, name) => setLightboxMedia({ url, mime, name })}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <BrandLogo size={52} showWordmark={false} />
                <div className="space-y-1.5 max-w-sm">
                  <h2 className="text-xl font-bold">{t(lang, 'selectChatTitle')}</h2>
                  <p className="text-sm text-slate-500 dark:text-[#8B98AF]">{t(lang, 'selectChatDesc')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('contacts')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#7961F2] to-[#4D8BFF]"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t(lang, 'findUsers')}</span>
                </button>
              </div>
            )}
          </main>

          {showInfo && activeChat && (
            <ChatInfoPanel
              lang={lang}
              chat={activeChat}
              currentUserId={user.id}
              onClose={() => setShowInfo(false)}
              onChatUpdated={handleChatUpdated}
              onLeftGroup={(id) => {
                setChats((prev) => prev.filter((c) => c.id !== id));
                setActiveChatId(null);
                setShowInfo(false);
              }}
              onReport={(tgt) => setReportTarget(tgt)}
              onOpenMedia={(url, mime, name) => setLightboxMedia({ url, mime, name })}
            />
          )}
        </div>
      ) : activeNav === 'contacts' ? (
        <ContactsView lang={lang} onStartPrivateChat={handleStartPrivateChat} />
      ) : activeNav === 'groups' ? (
        <GroupsView
          lang={lang}
          groups={groups}
          openCreateInitially={openCreateGroup}
          onSelectGroup={(id) => { setActiveChatId(id); setActiveNav('chats'); }}
          onGroupCreated={(chat) => {
            setChats((prev) => [chat, ...prev]);
            setActiveChatId(chat.id);
            setActiveNav('chats');
          }}
        />
      ) : activeNav === 'settings' ? (
        <SettingsView
          lang={lang}
          theme={theme}
          user={user}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onAccountDeleted={handleLogout}
        />
      ) : (
        <ProfileView lang={lang} user={user} onUpdated={setUser} onLogout={handleLogout} />
      )}

      {/* Modals */}
      {showSearch && (
        <GlobalSearchModal
          lang={lang}
          onClose={() => setShowSearch(false)}
          onOpenChat={(id) => { setActiveChatId(id); setActiveNav('chats'); }}
          onStartPrivateChat={handleStartPrivateChat}
        />
      )}
      {forwardMsg && (
        <ForwardModal lang={lang} message={forwardMsg} chats={chats} onClose={() => setForwardMsg(null)} />
      )}
      {reportTarget && (
        <ReportModal lang={lang} target={reportTarget} onClose={() => setReportTarget(null)} />
      )}
      {lightboxMedia && <LightboxModal media={lightboxMedia} onClose={() => setLightboxMedia(null)} />}

      {/* Live in-app toast */}
      {toast && (
        <div className="fixed top-4 end-4 z-50 max-w-xs rounded-2xl bg-white dark:bg-[#151F30] border border-[#7961F2]/30 shadow-2xl px-4 py-3 animate-zw-pop">
          <div className="text-xs font-bold truncate">{toast.title}</div>
          <div className="text-xs text-slate-500 dark:text-[#8B98AF] truncate mt-0.5">{toast.body}</div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MessengerApp />
    </ErrorBoundary>
  );
}
