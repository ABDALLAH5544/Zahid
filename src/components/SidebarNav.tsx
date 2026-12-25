import React from 'react';
import {
  Archive,
  Bookmark,
  LogOut,
  MessageSquare,
  Settings,
  User,
  Users,
  UsersRound,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { Language, NavSection, Profile } from '../types';
import { Avatar, BrandLogo } from './BrandLogo';

interface SidebarNavProps {
  lang: Language;
  active: NavSection;
  user: Profile;
  unreadMessages: number;
  hideMobileNav?: boolean;
  onSelect: (section: NavSection) => void;
  onLogout: () => void;
}

export function SidebarNav({
  lang,
  active,
  user,
  unreadMessages,
  hideMobileNav,
  onSelect,
  onLogout,
}: SidebarNavProps) {
  const items: Array<{ id: NavSection; icon: React.ComponentType<{ className?: string }>; label: string; badge?: number }> = [
    { id: 'chats', icon: MessageSquare, label: t(lang, 'navChats'), badge: unreadMessages },
    { id: 'contacts', icon: Users, label: t(lang, 'navContacts') },
    { id: 'groups', icon: UsersRound, label: t(lang, 'navGroups') },
    { id: 'saved', icon: Bookmark, label: t(lang, 'navSaved') },
    { id: 'archived', icon: Archive, label: t(lang, 'navArchived') },
    { id: 'settings', icon: Settings, label: t(lang, 'navSettings') },
  ];

  const mobileItems: Array<{ id: NavSection; icon: React.ComponentType<{ className?: string }>; label: string; badge?: number }> = [
    { id: 'chats', icon: MessageSquare, label: t(lang, 'navChats'), badge: unreadMessages },
    { id: 'contacts', icon: Users, label: t(lang, 'navContacts') },
    { id: 'groups', icon: UsersRound, label: t(lang, 'navGroups') },
    { id: 'saved', icon: Bookmark, label: t(lang, 'navSaved') },
    { id: 'settings', icon: Settings, label: t(lang, 'navSettings') },
  ];

  return (
    <>
      {/* Desktop rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex flex-col items-center justify-between w-[76px] shrink-0 py-4 bg-white dark:bg-[#0D1322] border-e border-slate-200/80 dark:border-white/[0.06]"
      >
        <div className="flex flex-col items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={() => onSelect('chats')}
            className="mb-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7961F2] rounded-2xl"
            aria-label={t(lang, 'brand')}
          >
            <BrandLogo size={38} showWordmark={false} />
          </button>

          {items.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex items-center justify-center w-11 h-11 rounded-2xl transition-all duration-200 active:scale-95 ${
                  isActive
                    ? 'bg-gradient-to-br from-[#7961F2] to-[#4D8BFF] text-white shadow-lg shadow-[#7961F2]/25'
                    : 'text-slate-500 dark:text-[#8B98AF] hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-[#00A884] to-[#10B981] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => onSelect('profile')}
            title={t(lang, 'navProfile')}
            aria-label={t(lang, 'navProfile')}
            className={`rounded-full p-0.5 transition-all ${
              active === 'profile' ? 'ring-2 ring-[#7961F2]' : 'hover:opacity-90'
            }`}
          >
            <Avatar name={user.displayName} src={user.avatarUrl} size="sm" seed={user.username} />
          </button>
          <button
            type="button"
            onClick={onLogout}
            title={t(lang, 'logout')}
            aria-label={t(lang, 'logout')}
            className="flex items-center justify-center w-10 h-10 rounded-xl text-slate-500 dark:text-[#8B98AF] hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      {/* Mobile bottom tab bar */}
      {!hideMobileNav && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 h-16 pb-safe bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.08]"
        >
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-semibold transition-colors ${
                  isActive ? 'text-[#7961F2] dark:text-[#A78BFA]' : 'text-slate-500 dark:text-[#8B98AF]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-[2.5px] rounded-full bg-gradient-to-r from-[#7961F2] to-[#00A884]"
                  />
                )}
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -end-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#00A884] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
}

export { User as UserIcon };
