import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { realtime } from '../lib/realtime';
import { t } from '../i18n/translations';
import type { Contact, ContactRequest, Language, SearchUser } from '../types';
import { Avatar } from './BrandLogo';

interface ContactsViewProps {
  lang: Language;
  onStartPrivateChat: (userId: string) => void;
}

type ContactFilter = 'all' | 'online' | 'requests';

export function ContactsView({ lang, onStartPrivateChat }: ContactsViewProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchUsers, setSearchUsers] = useState<SearchUser[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [incoming, setIncoming] = useState<ContactRequest[]>([]);
  const [outgoing, setOutgoing] = useState<ContactRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [cRes, rRes] = await Promise.all([api.getContacts(), api.getContactRequests()]);
      setContacts(cRes.contacts);
      setIncoming(rRes.incoming);
      setOutgoing(rRes.outgoing);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const off = realtime.on('contact:updated', () => loadAll());
    const offPres = realtime.on('presence:update', (p) => {
      setContacts((prev) =>
        prev.map((c) =>
          c.id === p.userId
            ? { ...c, isOnline: Boolean(p.isOnline), lastSeen: String(p.lastSeen ?? c.lastSeen) }
            : c
        )
      );
    });
    return () => {
      off();
      offPres();
    };
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setSearchUsers([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .searchUsers(clean)
        .then((res) => setSearchUsers(res.users))
        .catch(() => undefined)
        .finally(() => setSearching(false));
    }, 260);
    return () => clearTimeout(timer);
  }, [query]);

  const stats = useMemo(
    () => ({
      total: contacts.length,
      online: contacts.filter((c) => c.isOnline).length,
      pending: incoming.length + outgoing.length,
    }),
    [contacts, incoming.length, outgoing.length]
  );

  const visibleContacts = useMemo(() => {
    const base = filter === 'online' ? contacts.filter((c) => c.isOnline) : contacts;
    return [...base].sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [contacts, filter]);

  const showRequestsSection =
    filter === 'requests' || (filter === 'all' && (incoming.length > 0 || outgoing.length > 0));
  const showContactsSection = filter !== 'requests';

  return (
    <div className="flex-1 min-w-0 max-w-full overflow-y-auto overflow-x-hidden zw-scroll p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 bg-[#F4F6FB] dark:bg-[#090D18]">
      <div className="max-w-4xl mx-auto space-y-5 animate-zw-fade">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-[#0F2430] via-[#131D36] to-[#1E1638] text-white border border-white/10 shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -start-16 w-52 h-52 rounded-full bg-[#00A884]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -end-12 w-48 h-48 rounded-full bg-[#7961F2]/30 blur-3xl"
          />

          <div className="relative z-10 flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#00A884] to-[#4D8BFF] flex items-center justify-center shadow-lg shrink-0">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2">
                <span>{t(lang, 'navContacts')}</span>
                <Sparkles className="w-4 h-4 text-[#A78BFA]" />
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                {t(lang, 'contactsHeroSub')}
              </p>
            </div>
          </div>

          <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-white/10">
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-white">
                {stats.total}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'myContacts')}</div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-[#34D399]">
                {stats.online}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'onlineNowStat')}</div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.08]">
              <div className="text-lg sm:text-xl font-extrabold tabular-nums text-[#FBBF24]">
                {incoming.length}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{t(lang, 'pendingReqsStat')}</div>
            </div>
          </div>
        </section>

        {/* Global @username Search Box */}
        <div className="relative">
          {searching ? (
            <Loader2 className="w-4 h-4 text-[#7961F2] animate-spin absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          ) : (
            <Search className="w-4 h-4 text-slate-400 absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, 'searchUsersPlaceholder')}
            className="w-full ps-11 pe-10 py-3.5 rounded-2xl text-sm bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.08] focus:outline-none focus:border-[#00A884] shadow-sm transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-white absolute end-3 top-1/2 -translate-y-1/2"
              aria-label={t(lang, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Live Search Results */}
        {query.trim().length > 0 && (
          <section className="space-y-2.5 animate-zw-fade">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#8B98AF] px-1">
              {t(lang, 'findUsers')} ({searchUsers.length})
            </h2>
            {!searching && searchUsers.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] p-8 text-center text-xs text-slate-500 dark:text-[#8B98AF]">
                {t(lang, 'noResults')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {searchUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-col gap-3 p-4 rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] shadow-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={u.displayName}
                        src={u.avatarUrl}
                        size="md"
                        online={u.isOnline}
                        seed={u.username}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold truncate">{u.displayName}</div>
                        <div className="text-xs text-slate-500 dark:text-[#8B98AF] truncate" dir="ltr">
                          @{u.username}
                        </div>
                        {u.bio && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">{u.bio}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => onStartPrivateChat(u.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white hover:opacity-95 transition-opacity"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t(lang, 'message')}</span>
                      </button>

                      {u.isBlocked ? (
                        <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-500">
                          <Ban className="w-3.5 h-3.5" />
                          <span>{t(lang, 'blockedLabel')}</span>
                        </span>
                      ) : u.isContact ? (
                        <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-[#00A884]/15 text-[#00A884]">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{t(lang, 'alreadyContact')}</span>
                        </span>
                      ) : u.pendingRequest ? (
                        <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{t(lang, 'requestSent')}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.sendContactRequest(u.id);
                            const res = await api.searchUsers(query);
                            setSearchUsers(res.users);
                            loadAll();
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#00A884] text-white hover:opacity-95 transition-opacity"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{t(lang, 'sendRequest')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto zw-no-scrollbar pb-0.5">
          {(
            [
              ['all', t(lang, 'filterAll'), stats.total],
              ['online', t(lang, 'filterOnline'), stats.online],
              ['requests', t(lang, 'filterRequests'), stats.pending],
            ] as const
          ).map(([id, label, count]) => {
            const active = filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  active
                    ? 'bg-gradient-to-r from-[#00A884] to-[#4D8BFF] text-white shadow-sm'
                    : 'bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 rounded-full tabular-nums ${
                      active
                        ? 'bg-white/25 text-white'
                        : id === 'requests' && incoming.length > 0
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-200 dark:bg-white/10'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Incoming & Outgoing Requests */}
        {showRequestsSection && (
          <div className="space-y-4">
            {incoming.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-extrabold flex items-center gap-2 px-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span>
                    {t(lang, 'incomingRequests')} ({incoming.length})
                  </span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {incoming.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col gap-3 p-4 rounded-3xl bg-white dark:bg-[#131D2E] border border-amber-500/25 shadow-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={r.user.displayName}
                          src={r.user.avatarUrl}
                          size="md"
                          seed={r.user.username}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold truncate">{r.user.displayName}</div>
                          <div className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">
                            @{r.user.username}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.respondContactRequest(r.id, 'accept');
                            loadAll();
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#00A884] text-white hover:opacity-95"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t(lang, 'accept')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.respondContactRequest(r.id, 'reject');
                            loadAll();
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-500/12 text-rose-500 hover:bg-rose-500/20"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t(lang, 'reject')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {outgoing.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold text-slate-600 dark:text-[#CBD5E1] px-1">
                  {t(lang, 'outgoingRequests')} ({outgoing.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {outgoing.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.06]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={r.user.displayName}
                          src={r.user.avatarUrl}
                          size="sm"
                          seed={r.user.username}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{r.user.displayName}</div>
                          <div className="text-xs text-slate-500 dark:text-[#8B98AF]" dir="ltr">
                            @{r.user.username}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-[#94A3B8] shrink-0">
                        <Clock className="w-3 h-3" />
                        <span>{t(lang, 'requestSent')}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {filter === 'requests' && incoming.length === 0 && outgoing.length === 0 && (
              <div className="rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] p-10 text-center space-y-2">
                <Clock className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-[#8B98AF]">{t(lang, 'noResults')}</p>
              </div>
            )}
          </div>
        )}

        {/* My Contacts Grid */}
        {showContactsSection && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-extrabold">
                {t(lang, 'myContacts')} ({visibleContacts.length})
              </h2>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-3xl bg-white/70 dark:bg-[#131D2E]/70 animate-pulse border border-slate-200/60 dark:border-white/[0.05]"
                  />
                ))}
              </div>
            ) : visibleContacts.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] p-10 sm:p-14 text-center space-y-3 shadow-sm">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#00A884]/15 to-[#7961F2]/15 text-[#00A884] flex items-center justify-center border border-[#00A884]/20">
                  <UserPlus className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold">
                  {filter === 'online' ? t(lang, 'noContactsFiltered') : t(lang, 'noContacts')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8B98AF] max-w-xs mx-auto">
                  {t(lang, 'contactsHeroSub')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {visibleContacts.map((c) => {
                  const isConfirming = confirmRemoveId === c.id;
                  return (
                    <div
                      key={c.id}
                      className="group relative flex flex-col justify-between gap-3 p-4 rounded-3xl bg-white dark:bg-[#131D2E] border border-slate-200/80 dark:border-white/[0.07] hover:border-[#00A884]/45 hover:shadow-lg hover:shadow-[#00A884]/10 transition-all duration-200"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <Avatar
                          name={c.displayName}
                          src={c.avatarUrl}
                          size="lg"
                          online={c.isOnline}
                          seed={c.username}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-[15px] font-extrabold truncate text-slate-900 dark:text-white">
                              {c.displayName}
                            </h3>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#8B98AF] truncate" dir="ltr">
                            @{c.username}
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                c.isOnline ? 'bg-[#00A884]' : 'bg-slate-400/60'
                              }`}
                            />
                            <span
                              className={`text-[11px] font-semibold ${
                                c.isOnline
                                  ? 'text-[#00A884]'
                                  : 'text-slate-400 dark:text-[#8B98AF]'
                              }`}
                            >
                              {c.isOnline ? t(lang, 'online') : t(lang, 'offline')}
                            </span>
                          </div>
                          {c.bio && (
                            <p className="text-[11.5px] text-slate-500 dark:text-[#94A3B8] line-clamp-1 pt-0.5">
                              {c.bio}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                        {isConfirming ? (
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="text-xs font-semibold text-rose-500 truncate">
                              {t(lang, 'confirmRemove')}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.removeContact(c.id);
                                  setConfirmRemoveId(null);
                                  loadAll();
                                }}
                                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500 text-white hover:bg-rose-600"
                              >
                                {t(lang, 'removeContact')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/10"
                              >
                                {t(lang, 'cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onStartPrivateChat(c.id)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white hover:opacity-95 shadow-sm transition-all active:scale-95"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>{t(lang, 'message')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.blockUser(c.id);
                                loadAll();
                              }}
                              title={t(lang, 'blockUser')}
                              aria-label={t(lang, 'blockUser')}
                              className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-[#94A3B8] hover:text-amber-500 hover:bg-amber-500/15 transition-colors"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(c.id)}
                              title={t(lang, 'removeContact')}
                              aria-label={t(lang, 'removeContact')}
                              className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/15 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
