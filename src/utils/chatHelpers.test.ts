import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatSummary, Message } from '../types';
import {
  computeTotalUnread,
  groupMessagesByDate,
  mergeMessageIdempotent,
  prependMessagesDedup,
} from './chatHelpers';

function makeMsg(id: string, createdAt: string, content = 'hi'): Message {
  return {
    id,
    chatId: 'c1',
    senderId: 'u1',
    sender: null,
    type: 'text',
    content,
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
    createdAt,
    updatedAt: createdAt,
  };
}

test('mergeMessageIdempotent prevents duplicates and updates existing entries', () => {
  const m1 = makeMsg('1', '2026-12-25T10:00:00Z', 'first');
  const m2 = makeMsg('2', '2026-12-25T10:01:00Z', 'second');
  const merged = mergeMessageIdempotent([m1], m2);
  assert.equal(merged.length, 2);
  const dup = mergeMessageIdempotent(merged, { ...m1, content: 'updated', isEdited: true });
  assert.equal(dup.length, 2);
  assert.equal(dup[0].content, 'updated');
  assert.equal(dup[0].isEdited, true);
});

test('prependMessagesDedup deduplicates paginated history', () => {
  const older = [makeMsg('0', '2026-12-25T09:59:00Z'), makeMsg('1', '2026-12-25T10:00:00Z')];
  const current = [makeMsg('1', '2026-12-25T10:00:00Z'), makeMsg('2', '2026-12-25T10:01:00Z')];
  const result = prependMessagesDedup(current, older);
  assert.deepEqual(result.map((m) => m.id), ['0', '1', '2']);
});

test('groupMessagesByDate groups by UTC date', () => {
  const msgs = [
    makeMsg('1', '2026-12-24T23:00:00Z'),
    makeMsg('2', '2026-12-25T08:00:00Z'),
    makeMsg('3', '2026-12-25T09:00:00Z'),
  ];
  const groups = groupMessagesByDate(msgs);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].items.length, 1);
  assert.equal(groups[1].items.length, 2);
});

test('computeTotalUnread excludes muted and archived chats', () => {
  const chats = [
    { unreadCount: 3, isMuted: false, isArchived: false },
    { unreadCount: 5, isMuted: true, isArchived: false },
    { unreadCount: 4, isMuted: false, isArchived: true },
    { unreadCount: 2, isMuted: false, isArchived: false },
  ] as ChatSummary[];
  assert.equal(computeTotalUnread(chats), 5);
});
