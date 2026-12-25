import { getSessionToken } from './api';

type EventHandler = (payload: Record<string, unknown>) => void;

/**
 * Authenticated WebSocket realtime client connected to `/ws`.
 * Uses the in-memory-only session token to authenticate after connect.
 */
class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<EventHandler>>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private shouldReconnect = false;
  private attempts = 0;

  connect(): void {
    const token = getSessionToken();
    if (!token || typeof window === 'undefined') return;
    this.shouldReconnect = true;
    this.openSocket();
  }

  private openSocket(): void {
    const token = getSessionToken();
    if (!token || !this.shouldReconnect) return;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      ws.send(JSON.stringify({ event: 'auth', payload: { token: getSessionToken() } }));
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'ping', payload: {} }));
        }
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { event?: string; payload?: Record<string, unknown> };
        if (!msg?.event) return;
        this.emit(msg.event, msg.payload ?? {});
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      this.ws = null;
      if (this.shouldReconnect && getSessionToken()) {
        const delay = Math.min(1000 * 2 ** this.attempts, 12_000);
        this.attempts++;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Logout');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  emit(event: string, payload: Record<string, unknown>): void {
    const handlers = this.listeners.get(event);
    if (!handlers) return;
    for (const h of handlers) h(payload);
  }

  on(event: string, handler: EventHandler): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  sendTyping(chatId: string, isTyping: boolean): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ event: 'typing', payload: { chatId, isTyping } }));
    }
  }
}

export const realtime = new RealtimeClient();
