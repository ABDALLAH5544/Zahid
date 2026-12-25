import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import { hashSessionToken } from './security.ts';

interface ClientMeta {
  ws: WebSocket;
  userId: string;
  sessionId: string;
}

const clientsByUser = new Map<string, Set<ClientMeta>>();
const allClients = new Map<WebSocket, ClientMeta>();

function verifyWsToken(token: string): { userId: string; sessionId: string } | null {
  if (!token || token.length < 20) return null;
  const hash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT id, user_id FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL`
    )
    .get(hash) as { id: string; user_id: string } | undefined;
  if (!row) return null;
  db.prepare(`UPDATE user_sessions SET last_active_at = datetime('now') WHERE id = ?`).run(row.id);
  return { userId: row.user_id, sessionId: row.id };
}

export function isUserOnline(userId: string): boolean {
  const set = clientsByUser.get(userId);
  return !!set && set.size > 0;
}

export function sendToUser(userId: string, event: string, payload: unknown): void {
  const set = clientsByUser.get(userId);
  if (!set) return;
  const encoded = JSON.stringify({ event, payload });
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

export function broadcastToChat(chatId: string, event: string, payload: unknown, excludeUserId?: string): void {
  const members = db
    .prepare(`SELECT user_id FROM chat_members WHERE chat_id = ?`)
    .all(chatId) as Array<{ user_id: string }>;
  for (const m of members) {
    if (excludeUserId && m.user_id === excludeUserId) continue;
    sendToUser(m.user_id, event, payload);
  }
}

function broadcastPresence(userId: string, online: boolean): void {
  const lastSeen = new Date().toISOString();
  db.prepare(`UPDATE profiles SET is_online = ?, last_seen = ? WHERE id = ?`).run(
    online ? 1 : 0,
    lastSeen,
    userId
  );
  // Notify users who share a chat or contact list with this user
  const related = db
    .prepare(
      `SELECT DISTINCT cm2.user_id AS uid
       FROM chat_members cm1
       JOIN chat_members cm2 ON cm1.chat_id = cm2.chat_id
       WHERE cm1.user_id = ? AND cm2.user_id <> ?
       UNION
       SELECT contact_id AS uid FROM contacts WHERE user_id = ?
       UNION
       SELECT user_id AS uid FROM contacts WHERE contact_id = ?`
    )
    .all(userId, userId, userId, userId) as Array<{ uid: string }>;

  for (const r of related) {
    sendToUser(r.uid, 'presence:update', { userId, isOnline: online, lastSeen });
  }
}

export function disconnectSession(sessionId: string): void {
  for (const [ws, meta] of allClients.entries()) {
    if (meta.sessionId === sessionId) {
      try {
        ws.close(1000, 'Session ended');
      } catch {
        // ignore
      }
    }
  }
}

export function attachWebSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let authenticated = false;
    const authTimer = setTimeout(() => {
      if (!authenticated) {
        ws.close(4001, 'Auth timeout');
      }
    }, 8000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event?: string; payload?: Record<string, unknown> };
        if (!msg || typeof msg.event !== 'string') return;

        // First message must be auth
        if (!authenticated) {
          if (msg.event === 'auth' && typeof msg.payload?.token === 'string') {
            const auth = verifyWsToken(msg.payload.token);
            if (!auth) {
              ws.send(JSON.stringify({ event: 'auth:error', payload: { message: 'Invalid session' } }));
              ws.close(4003, 'Unauthorized');
              return;
            }
            authenticated = true;
            clearTimeout(authTimer);
            const meta: ClientMeta = { ws, userId: auth.userId, sessionId: auth.sessionId };
            allClients.set(ws, meta);
            let set = clientsByUser.get(auth.userId);
            const wasOffline = !set || set.size === 0;
            if (!set) {
              set = new Set();
              clientsByUser.set(auth.userId, set);
            }
            set.add(meta);
            ws.send(JSON.stringify({ event: 'auth:ok', payload: { userId: auth.userId } }));
            if (wasOffline) {
              broadcastPresence(auth.userId, true);
            }
          }
          return;
        }

        const meta = allClients.get(ws);
        if (!meta) return;

        if (msg.event === 'typing') {
          const chatId = typeof msg.payload?.chatId === 'string' ? msg.payload.chatId : '';
          const isTyping = Boolean(msg.payload?.isTyping);
          if (!chatId) return;
          const isMember = db
            .prepare(`SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?`)
            .get(chatId, meta.userId);
          if (!isMember) return;
          const profile = db
            .prepare(`SELECT display_name, username FROM profiles WHERE id = ?`)
            .get(meta.userId) as { display_name: string; username: string } | undefined;
          broadcastToChat(
            chatId,
            'typing:update',
            {
              chatId,
              userId: meta.userId,
              displayName: profile?.display_name ?? '',
              username: profile?.username ?? '',
              isTyping,
            },
            meta.userId
          );
        } else if (msg.event === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', payload: { ts: Date.now() } }));
        }
      } catch {
        // ignore malformed packets
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      const meta = allClients.get(ws);
      if (!meta) return;
      allClients.delete(ws);
      const set = clientsByUser.get(meta.userId);
      if (set) {
        set.delete(meta);
        if (set.size === 0) {
          clientsByUser.delete(meta.userId);
          broadcastPresence(meta.userId, false);
        }
      }
    });
  });

  return wss;
}
