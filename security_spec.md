# zahıdwats — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User emails and private preferences live exclusively in `/users/{userId}` and are unreadable by any other user. Public discovery uses `/publicProfiles/{userId}` with no PII.
2. **Unique Usernames**: `/usernames/{usernameLower}` maps a lowercase `@username` to exactly one `uid`; clients cannot list all usernames, hijack an existing username, or update another user's reservation.
3. **Master Gate Membership**: Access to `/chats/{chatId}`, `/chats/{chatId}/members`, `/chats/{chatId}/messages`, and `/chats/{chatId}/chatSettings` is derived strictly from the existence and role of `/chats/{chatId}/members/{request.auth.uid}`. Removal revokes all subcollection access immediately.
4. **Atomic Chat Creation**: Creating `/chats/{chatId}` requires `existsAfter(/chats/{chatId}/members/{request.auth.uid})` so orphaned chats cannot exist.
5. **Sender Integrity & Immutability**: A message's `senderId` must match `request.auth.uid` on create and is immutable forever; `createdAt` must equal `request.time`. Messages cannot be hard-deleted by clients (soft-delete only).
6. **Role & Tier Isolation**: Group `owner` and `admin` roles cannot be self-assigned by a regular `member`. Only `owner` can change admin roles or delete the group.
7. **Terminal State Locking**: Once a `contactRequest` leaves `pending` (`accepted` or `rejected`), no further state changes are allowed.
8. **Query Scoping**: Every `allow list` rule evaluates `resource.data` or a bound parent path wildcard (`{userId}` / `{ownerId}` / verified member gate). No blanket `allow list: if isSignedIn()` exists.
9. **Report Immutability**: Abuse reports can only be created with `status == 'open'` and `reporterId == request.auth.uid`; updates and deletes are forbidden.
10. **Bounded Strings & Arrays**: Every string and array enforces an explicit `.size()` upper bound to prevent storage/bandwidth abuse.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on Public Profile**: `{ "id": "u1", "username": "alice", "usernameLower": "alice", "displayName": "Alice", "bio": "", "profileTheme": "#7961F2", "isOnline": true, "createdAt": "<now>", "updatedAt": "<now>", "isAdmin": true }` → Rejected by `hasOnly(...)`.
2. **PII Snooping**: User B attempts `get /users/uA` → Rejected (`request.auth.uid != userId`).
3. **Username Hijack**: User B attempts `create /usernames/alice` when `/usernames/alice` already exists or with `uid: "uA"` → Rejected (`uid == request.auth.uid` and `create` fails on existing doc).
4. **Orphan Chat Creation**: User A attempts `create /chats/c1` without creating `/chats/c1/members/uA` in the same batch → Rejected by `existsAfter`.
5. **Cross-Chat Message Read**: User C (not a member of `c1`) attempts `list /chats/c1/messages` → Rejected by Master Gate.
6. **Sender Spoofing**: User A attempts `create /chats/c1/messages/m1` with `senderId: "uB"` → Rejected (`senderId == request.auth.uid`).
7. **Privilege Escalation in Group**: Member attempts `update /chats/c1/members/uA` with `{ "role": "owner", "updatedAt": "<now>" }` → Rejected (`affectedKeys().hasOnly(...)` action partitioning).
8. **Message Tampering by Non-Sender**: User B attempts `update /chats/c1/messages/mA` changing `content` → Rejected (`existing().senderId == request.auth.uid`).
9. **Value Poisoning**: User A attempts `update /publicProfiles/uA` with `bio: "x".repeat(5000)` → Rejected by `isValidPublicProfile(incoming())`.
10. **Contact Request State Bypass**: Receiver attempts `update /contactRequests/r1` changing `status` from `rejected` back to `accepted` → Rejected by terminal state lock (`existing().status == 'pending'`).
11. **Backdated Timestamp**: User A attempts `create /chats/c1/messages/m1` with `createdAt: "2020-01-01T00:00:00Z"` → Rejected (`incoming().createdAt == request.time`).
12. **ID Poisoning**: User A attempts `create /chats/<1500-char-id>` → Rejected by `isValidId(chatId)`.
