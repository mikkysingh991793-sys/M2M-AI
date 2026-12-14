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

interface AdbBridgeStatus {
  adbAvailable: boolean;
  devicesRaw: string;
  updatedAt: string;
  fromDeviceName: string;
}

const pairingCodes = new Map<string, PairingEntry>();
const roomClients = new Map<string, Map<string, ConnectedBridgeClient>>();
const roomAdbStatus = new Map<string, AdbBridgeStatus>();

const PAIRING_TTL_MS = 24 * 60 * 60 * 1000;

function cleanupExpiredPairingCodes(): void {
  const now = Date.now();
  for (const [code, entry] of pairingCodes.entries()) {
    if (entry.expiresAt <= now) {
      pairingCodes.delete(code);
    }
  }
}

export function issueUltronPairingCode(
  uid: string,
  email: string,
  forceNew = false
): {
  pairingCode: string;
  expiresAt: string;
} {
  cleanupExpiredPairingCodes();

  const now = Date.now();
  if (!forceNew) {
    // Reuse an active code for this uid if one already exists with >1h remaining
    for (const [existingCode, entry] of pairingCodes.entries()) {
      if (entry.uid === uid && entry.expiresAt - now > 3600_000) {
        return {
          pairingCode: existingCode,
          expiresAt: new Date(entry.expiresAt).toISOString(),
        };
      }
    }
  } else {
    // Replace existing pairing codes for this uid when explicitly rotating
    for (const [existingCode, entry] of pairingCodes.entries()) {
      if (entry.uid === uid) {
        pairingCodes.delete(existingCode);
      }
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

function broadcastRoomAdbStatus(uid: string, status: AdbBridgeStatus): void {
  const room = roomClients.get(uid);
  if (!room) return;
  for (const client of room.values()) {
    safeSend(client.ws, {
      type: 'adb_status',
      adbAvailable: status.adbAvailable,
      devicesRaw: status.devicesRaw,
      updatedAt: status.updatedAt,
      fromDeviceName: status.fromDeviceName,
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
          if (registeredClient.role === 'desktop-agent') {
            const hasAnotherAgent = Array.from(room.values()).some(
              (c) => c.role === 'desktop-agent'
            );
            if (!hasAnotherAgent) {
              roomAdbStatus.delete(registeredClient.uid);
            }
          }
          if (room.size === 0) {
            roomClients.delete(registeredClient.uid);
            roomAdbStatus.delete(registeredClient.uid);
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
          let authMode: 'firebase' | 'pairing_code' = 'firebase';
          if (typeof msg.token === 'string' && msg.token.trim().length > 0) {
            const user = await verifyFirebaseToken(msg.token.trim());
            if (!user.emailVerified) {
              safeSend(ws, { type: 'error', error: 'Please verify your email address first.' });
              ws.close(4003, 'Unverified');
              return;
            }
            uid = user.uid;
            authMode = 'firebase';
          } else if (typeof msg.pairingCode === 'string' && msg.pairingCode.trim().length > 0) {
            cleanupExpiredPairingCodes();
            const normalized = msg.pairingCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            const entry = pairingCodes.get(normalized);
            if (!entry) {
              safeSend(ws, { type: 'error', error: 'Invalid or expired ULTRON pairing code.' });
              ws.close(4003, 'Invalid pairing code');
              return;
            }
            uid = entry.uid;
            authMode = 'pairing_code';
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
                  : role === 'phone-agent'
                    ? 'Android Background Service'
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
            authMode,
          });
          broadcastRoomDevices(uid);

          const cachedAdb = roomAdbStatus.get(uid);
          if (cachedAdb) {
            safeSend(ws, {
              type: 'adb_status',
              adbAvailable: cachedAdb.adbAvailable,
              devicesRaw: cachedAdb.devicesRaw,
              updatedAt: cachedAdb.updatedAt,
              fromDeviceName: cachedAdb.fromDeviceName,
            });
          }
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

      if (msg.type === 'adb_status') {
        const adbAvailable = Boolean(msg.adbAvailable);
        const devicesRaw =
          typeof msg.devicesRaw === 'string' ? msg.devicesRaw.slice(0, 2000) : '';
        const status: AdbBridgeStatus = {
          adbAvailable,
          devicesRaw,
          updatedAt: new Date().toISOString(),
          fromDeviceName: registeredClient.deviceName,
        };
        roomAdbStatus.set(registeredClient.uid, status);
        broadcastRoomAdbStatus(registeredClient.uid, status);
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
        const resultData =
          typeof msg.data === 'object' && msg.data !== null
            ? (msg.data as Record<string, unknown>)
            : null;

        if (
          resultData &&
          typeof resultData.devicesRaw === 'string' &&
          typeof resultData.adbAvailable === 'boolean'
        ) {
          const adbStatus: AdbBridgeStatus = {
            adbAvailable: resultData.adbAvailable,
            devicesRaw: resultData.devicesRaw.slice(0, 2000),
            updatedAt: new Date().toISOString(),
            fromDeviceName: registeredClient.deviceName,
          };
          roomAdbStatus.set(registeredClient.uid, adbStatus);
        }

        for (const peer of room.values()) {
          if (peer.deviceId === registeredClient.deviceId) continue;
          safeSend(peer.ws, {
            type: 'command_result',
            fromDeviceId: registeredClient.deviceId,
            fromRole: registeredClient.role,
            fromDeviceName: registeredClient.deviceName,
            action: typeof msg.action === 'string' ? msg.action.slice(0, 80) : '',
            ok: Boolean(msg.ok),
            summary: typeof msg.summary === 'string' ? msg.summary.slice(0, 1500) : '',
            data: resultData,
            ts: Date.now(),
          });
        }
        return;
      }

      if (msg.type === 'device_sync' && Array.isArray(msg.devices)) {
        const cleanDevices = msg.devices.slice(0, 40);
        for (const peer of room.values()) {
          if (peer.deviceId === registeredClient.deviceId) continue;
          safeSend(peer.ws, {
            type: 'device_sync',
            fromDeviceId: registeredClient.deviceId,
            fromDeviceName: registeredClient.deviceName,
            devices: cleanDevices,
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
