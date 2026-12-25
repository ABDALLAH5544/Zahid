import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

describe('firestore.rules — Hardened Security TDD & Dirty Dozen Static Audit', () => {
  it('uses rules_version 2 and opens with default-deny catch-all', () => {
    assert.match(rules, /rules_version\s*=\s*'2'/);
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const requiredMatches = [
      'match /publicProfiles/{userId}',
      'match /usernames/{usernameLower}',
      'match /users/{userId}',
      'match /customStickers/{stickerId}',
      'match /chats/{chatId}',
      'match /members/{memberId}',
      'match /messages/{messageId}',
      'match /chatSettings/{userId}',
      'match /userChats/{userId}/items/{chatId}',
      'match /contacts/{ownerId}/items/{contactId}',
      'match /contactRequests/{requestId}',
      'match /blockedUsers/{ownerId}/items/{blockedId}',
      'match /savedMessages/{ownerId}/items/{messageId}',
      'match /notifications/{userId}/items/{notifId}',
      'match /reports/{reportId}',
    ];
    for (const token of requiredMatches) {
      assert.ok(rules.includes(token), `Missing match block: ${token}`);
    }
    assert.ok(Object.keys(blueprint.firestore).length >= 15);
  });

  it('blocks shadow field injection via hasAll/hasOnly and forbids blanket list reads', () => {
    assert.ok(rules.includes('data.keys().hasAll('));
    assert.ok(rules.includes('data.keys().hasOnly('));
    assert.ok(!/allow list:\s*if isSignedIn\(\);/.test(rules), 'Blanket allow list: if isSignedIn() is forbidden');
    assert.ok(!/allow read:\s*if true;/.test(rules), 'Blanket allow read: if true is forbidden');
  });

  it('enforces PII isolation, Master Gate membership, temporal integrity, and ID poisoning guards', () => {
    assert.match(rules, /match \/users\/\{userId\}\s*\{\s*allow get: if isOwner\(userId\)/);
    assert.ok(rules.includes('function isChatMember(chatId)'));
    assert.ok(rules.includes('function isValidId(id)'));
    assert.ok(rules.includes('incoming().createdAt == request.time'));
    assert.ok(rules.includes('incoming().updatedAt == request.time'));
    assert.ok(rules.includes('existsAfter(memberPath(chatId, request.auth.uid))'));
  });

  it('enforces deterministic contact requests, terminal state locking, and authenticated writes', () => {
    assert.ok(rules.includes("existing().status == 'pending'"));
    assert.ok(rules.includes("requestId == incoming().senderId + '_' + incoming().receiverId"));
    assert.ok(rules.includes('function isVerified()'));
    assert.ok(rules.includes("data.status == 'open'"));
  });

  it('never calls request.resource inside read or delete rules', () => {
    const readDeleteLines = rules
      .split('\n')
      .filter((line) => /^\s*allow (read|get|list|delete):/.test(line));
    for (const line of readDeleteLines) {
      assert.ok(!line.includes('incoming(') && !line.includes('request.resource'), `Forbidden incoming() in: ${line}`);
    }
  });
});
