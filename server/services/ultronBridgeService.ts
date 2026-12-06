import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyFirebaseToken } from '../middleware/auth.ts';

export type BridgeDeviceRole = 'laptop-browser' | 'phone-browser' | 'desktop-agent' | 'phone-agent';

interface PairingEntry {
  uid: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

interface ConnectedBridgeClient {
  deviceId: string;
  uid: string;
  role: BridgeDeviceRole;
  deviceName: string;
  capabilities: string[];
  ws: WebSocket;
  connectedAt: string;
}

const pairingCodes = new Map<string, PairingEntry>();
const roomClients = new Map<string, Map<string, ConnectedBridgeClient>>();

const PAIRING_TTL_MS = 24 * 60 * 60 * 1000;

function cleanupExpiredPairingCodes(): void {
  const now = Date.now();
  for (const [code, entry] of pairingCodes.entries()) {
    if (entry.expiresAt <= now) {
      pairingCodes.delete(code);
    }
  }
}

export function issueUltronPairingCode(uid: string, email: string): {
  pairingCode: string;
  expiresAt: string;
} {
  cleanupExpiredPairingCodes();

  // Reuse an active code for this uid if one already exists with >1h remaining
  const now = Date.now();
  for (const [existingCode, entry] of pairingCodes.entries()) {
    if (entry.uid === uid && entry.expiresAt - now > 3600_000) {
      return {
        pairingCode: existingCode,
        expiresAt: new Date(entry.expiresAt).toISOString(),
      };
    }
  }

  const pairingCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expiresAt = now + PAIRING_TTL_MS;
  pairingCodes.set(pairingCode, {
    uid,
    email,
    createdAt: now,
    expiresAt,
  });

  return {
    pairingCode,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomDevices(uid: string): void {
  const room = roomClients.get(uid);
  if (!room) return;
  const list = Array.from(room.values()).map((c) => ({
    deviceId: c.deviceId,
    role: c.role,
    deviceName: c.deviceName,
    capabilities: c.capabilities,
    connectedAt: c.connectedAt,
  }));

  for (const client of room.values()) {
    safeSend(client.ws, {
      type: 'devices',
      selfDeviceId: client.deviceId,
      devices: list,
    });
  }
}

const VALID_ROLES: readonly BridgeDeviceRole[] = [
  'laptop-browser',
  'phone-browser',
  'desktop-agent',
  'phone-agent',
];

export function createUltronBridgeHandler(): (
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer
) => void {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 512 * 1024,
  });

  wss.on('connection', (ws) => {
    let registeredClient: ConnectedBridgeClient | null = null;
    let closed = false;

    const authTimer = setTimeout(() => {
      if (!registeredClient && !closed) {
        safeSend(ws, { type: 'error', error: 'Bridge registration timed out.' });
        ws.close(4001, 'Registration timeout');
      }
    }, 15_000);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimer);
      if (registeredClient) {
        const room = roomClients.get(registeredClient.uid);
        if (room) {
          room.delete(registeredClient.deviceId);
          if (room.size === 0) {
            roomClients.delete(registeredClient.uid);
          } else {
            broadcastRoomDevices(registeredClient.uid);
          }
        }
        registeredClient = null;
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    ws.on('message', async (raw) => {
      if (closed) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        safeSend(ws, { type: 'error', error: 'Invalid bridge JSON payload.' });
        return;
      }

      if (!registeredClient) {
        if (msg.type !== 'register') {
          safeSend(ws, { type: 'error', error: 'Send a register message first.' });
          ws.close(4003, 'Unauthorized');
          return;
        }

        clearTimeout(authTimer);

        try {
          let uid = '';
          if (typeof msg.token === 'string' && msg.token.trim().length > 0) {
            const user = await verifyFirebaseToken(msg.token.trim());
            if (!user.emailVerified) {
              safeSend(ws, { type: 'error', error: 'Please verify your email address first.' });
              ws.close(4003, 'Unverified');
              return;
            }
            uid = user.uid;
          } else if (typeof msg.pairingCode === 'string' && msg.pairingCode.trim().length > 0) {
            cleanupExpiredPairingCodes();
            const entry = pairingCodes.get(msg.pairingCode.trim().toUpperCase());
            if (!entry) {
              safeSend(ws, { type: 'error', error: 'Invalid or expired ULTRON pairing code.' });
              ws.close(4003, 'Invalid pairing code');
              return;
            }
            uid = entry.uid;
          } else {
            safeSend(ws, {
              type: 'error',
              error: 'Authentication token or pairingCode is required.',
            });
            ws.close(4003, 'Missing credentials');
            return;
          }

          const rawRole = typeof msg.role === 'string' ? msg.role : 'laptop-browser';
          const role: BridgeDeviceRole = VALID_ROLES.includes(rawRole as BridgeDeviceRole)
            ? (rawRole as BridgeDeviceRole)
            : 'laptop-browser';
          const deviceName =
            typeof msg.deviceName === 'string' && msg.deviceName.trim()
              ? msg.deviceName.trim().slice(0, 60)
              : role === 'desktop-agent'
                ? 'Python Desktop + ADB Agent'
                : role === 'phone-browser'
                  ? 'Android / Mobile Browser'
                  : 'Laptop M2M Console';

          const capabilities = Array.isArray(msg.capabilities)
            ? msg.capabilities
                .filter((c): c is string => typeof c === 'string')
                .slice(0, 16)
            : [];

          const deviceId = `dev_${crypto.randomBytes(4).toString('hex')}`;
          registeredClient = {
            deviceId,
            uid,
            role,
            deviceName,
            capabilities,
            ws,
            connectedAt: new Date().toISOString(),
          };

          let room = roomClients.get(uid);
          if (!room) {
            room = new Map<string, ConnectedBridgeClient>();
            roomClients.set(uid, room);
          }

          // Limit max simultaneous devices per account room to prevent abuse
          if (room.size >= 12) {
            const oldestKey = room.keys().next().value;
            if (oldestKey) {
              const oldClient = room.get(oldestKey);
              room.delete(oldestKey);
              oldClient?.ws.close(4009, 'Replaced by newer device');
            }
          }

          room.set(deviceId, registeredClient);
          safeSend(ws, {
            type: 'registered',
            deviceId,
            role,
            deviceName,
          });
          broadcastRoomDevices(uid);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Bridge registration failed.';
          safeSend(ws, { type: 'error', error: message });
          ws.close(4003, 'Auth failed');
          cleanup();
        }
        return;
      }

      const room = roomClients.get(registeredClient.uid);
      if (!room) return;

      if (msg.type === 'ping') {
        safeSend(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'command') {
        const targetScope = typeof msg.targetScope === 'string' ? msg.targetScope : 'all';
        const targetDeviceId = typeof msg.targetDeviceId === 'string' ? msg.targetDeviceId : '';
        const payload =
          typeof msg.payload === 'object' && msg.payload !== null
            ? (msg.payload as Record<string, unknown>)
            : null;
        if (!payload) return;

        let deliveredCount = 0;
        for (const peer of room.values()) {
          if (peer.deviceId === registeredClient.deviceId) continue;
          const matchesId = Boolean(targetDeviceId && peer.deviceId === targetDeviceId);
          const matchesScope =
            targetScope === 'all' ||
            (targetScope === 'phone' &&
              (peer.role === 'phone-browser' ||
                peer.role === 'phone-agent' ||
                peer.role === 'desktop-agent')) ||
            (targetScope === 'desktop' &&
              (peer.role === 'desktop-agent' || peer.role === 'laptop-browser')) ||
            peer.role === targetScope;

          if (matchesId || (!targetDeviceId && matchesScope)) {
            safeSend(peer.ws, {
              type: 'command',
              fromDeviceId: registeredClient.deviceId,
              fromRole: registeredClient.role,
              fromDeviceName: registeredClient.deviceName,
              payload,
              ts: Date.now(),
            });
            deliveredCount++;
          }
        }

        safeSend(ws, {
          type: 'command_dispatched',
          deliveredCount,
          targetScope,
        });
        return;
      }

      if (msg.type === 'command_result') {
        for (const peer of room.values()) {
          if (peer.deviceId === registeredClient.deviceId) continue;
          safeSend(peer.ws, {
            type: 'command_result',
            fromDeviceId: registeredClient.deviceId,
            fromRole: registeredClient.role,
            fromDeviceName: registeredClient.deviceName,
            ok: Boolean(msg.ok),
            summary: typeof msg.summary === 'string' ? msg.summary.slice(0, 1000) : '',
            data: msg.data ?? null,
            ts: Date.now(),
          });
        }
      }
    });
  });

  return (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  };
}
