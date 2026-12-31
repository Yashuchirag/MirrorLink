import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes for one-time session code
const HOST_RECONNECT_GRACE_MS = 90 * 1000; // 90 seconds for mobile app switching
const MAX_JOIN_ATTEMPTS_PER_WINDOW = 10;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_ROOMS = 500;
const MIN_ANDROID_VERSION_CODE = Math.max(
  1,
  Number(process.env.MIN_ANDROID_VERSION_CODE || 2) || 2
);
const LATEST_ANDROID_VERSION_NAME =
  (process.env.LATEST_ANDROID_VERSION_NAME || '1.1.0').trim() || '1.1.0';
const APK_DOWNLOAD_URL = (process.env.APK_DOWNLOAD_URL || '').trim();

type ClientRole = 'host' | 'viewer';
type ClientKind = 'web' | 'android' | 'unknown';

interface TrustedViewerRecord {
  tokenId: string;
  tokenHash: string;
  deviceName: string;
}

interface PendingPairRequest {
  deviceKey: string;
  code: string;
  viewerDeviceName: string;
  requestedAt: number;
  isTrustedReconnect: boolean;
  tokenId?: string;
}

interface RoomState {
  deviceKey: string;
  sessionCode: string;
  codeExpiresAt: number;
  hostToken: string;
  hostWs: WebSocket | null;
  hostDisconnectedAt: number | null;
  hostDeviceName: string;
  viewerWs: WebSocket | null;
  viewerDeviceName: string | null;
  viewerTokenId: string | null;
  pendingPairRequest: PendingPairRequest | null;
  trustedById: Map<string, TrustedViewerRecord>;
  revokedTokenIds: Set<string>;
  approved: boolean;
  createdAt: number;
}

interface ClientMeta {
  id: string;
  role: ClientRole | null;
  deviceKey: string | null;
  deviceName: string;
  joinAttempts: number[];
  clientType: ClientKind;
  appVersionCode: number;
  appVersionName: string;
}

const roomsByKey = new Map<string, RoomState>();
const clientMeta = new WeakMap<WebSocket, ClientMeta>();

function safeDeviceName(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[^\w\s\-().]/g, '').trim().slice(0, 40);
  return cleaned || fallback;
}

function safeDeviceKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Normalize 8-char key (MLXXXXXX) or 6 digits (XXXXXX) into ML-XXX-XXX
  if (/^ML\d{6}$/.test(raw)) {
    return `ML-${raw.slice(2, 5)}-${raw.slice(5, 8)}`;
  }
  if (/^\d{6}$/.test(raw)) {
    return `ML-${raw.slice(0, 3)}-${raw.slice(3, 6)}`;
  }
  return null;
}

function safeSessionCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/\D/g, '');
  return digits.length === 6 ? digits : null;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return crypto.timingSafeEqual(bufA, bufB);
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function generateSessionCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function generateDeviceKey(): string {
  for (let i = 0; i < 40; i++) {
    const digits = crypto.randomInt(100000, 1000000).toString();
    const candidate = `ML-${digits.slice(0, 3)}-${digits.slice(3, 6)}`;
    if (!roomsByKey.has(candidate)) return candidate;
  }
  const fallback = crypto.randomInt(100000, 1000000).toString();
  return `ML-${fallback.slice(0, 3)}-${fallback.slice(3, 6)}`;
}

function cleanupRoom(deviceKey: string | null, notifyPeer?: WebSocket | null, reason = 'Session ended'): void {
  if (!deviceKey) return;
  const room = roomsByKey.get(deviceKey);
  if (!room) return;
  roomsByKey.delete(deviceKey);

  if (room.hostWs) {
    const hostInfo = clientMeta.get(room.hostWs);
    if (hostInfo && hostInfo.deviceKey === deviceKey) {
      hostInfo.deviceKey = null;
      hostInfo.role = null;
    }
  }
  if (room.viewerWs) {
    const viewerInfo = clientMeta.get(room.viewerWs);
    if (viewerInfo && viewerInfo.deviceKey === deviceKey) {
      viewerInfo.deviceKey = null;
      viewerInfo.role = null;
    }
  }

  if (notifyPeer) {
    sendJson(notifyPeer, { type: 'peer:disconnected', reason });
  }
}

function detachClientFromCurrentRoom(
  ws: WebSocket,
  reason: string,
  allowHostGrace = false
): void {
  const meta = clientMeta.get(ws);
  if (!meta || !meta.deviceKey) return;
  const room = roomsByKey.get(meta.deviceKey);
  if (!room) {
    meta.deviceKey = null;
    meta.role = null;
    return;
  }

  if (room.hostWs === ws) {
    meta.deviceKey = null;
    meta.role = null;
    if (allowHostGrace) {
      room.hostWs = null;
      room.hostDisconnectedAt = Date.now();
    } else {
      cleanupRoom(room.deviceKey, room.viewerWs, reason);
    }
  } else if (room.viewerWs === ws) {
    const hostWs = room.hostWs;
    room.viewerWs = null;
    room.viewerDeviceName = null;
    room.viewerTokenId = null;
    room.pendingPairRequest = null;
    room.approved = false;
    meta.deviceKey = null;
    meta.role = null;
    sendJson(hostWs, { type: 'peer:disconnected', reason });
  }
}

function checkJoinRateLimit(meta: ClientMeta): boolean {
  const now = Date.now();
  meta.joinAttempts = meta.joinAttempts.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (meta.joinAttempts.length >= MAX_JOIN_ATTEMPTS_PER_WINDOW) {
    return false;
  }
  meta.joinAttempts.push(now);
  return true;
}

function parseTrustedList(raw: unknown): Map<string, TrustedViewerRecord> {
  const map = new Map<string, TrustedViewerRecord>();
  if (!Array.isArray(raw)) return map;
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const tokenId = typeof obj.tokenId === 'string' ? obj.tokenId.slice(0, 80) : '';
    const tokenHash = typeof obj.tokenHash === 'string' ? obj.tokenHash.slice(0, 128) : '';
    const deviceName = safeDeviceName(obj.deviceName, 'Saved Viewer');
    if (tokenId && /^[a-f0-9]{64}$/i.test(tokenHash)) {
      map.set(tokenId, { tokenId, tokenHash: tokenHash.toLowerCase(), deviceName });
    }
  }
  return map;
}

function parseRevokedSet(raw: unknown): Set<string> {
  const set = new Set<string>();
  if (!Array.isArray(raw)) return set;
  for (const item of raw.slice(0, 200)) {
    if (typeof item === 'string' && item.length <= 80) {
      set.add(item);
    }
  }
  return set;
}

function attachSignaling(server: http.Server): void {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [deviceKey, room] of roomsByKey.entries()) {
      const graceExpired =
        room.hostWs === null &&
        room.hostDisconnectedAt !== null &&
        now - room.hostDisconnectedAt >= HOST_RECONNECT_GRACE_MS;

      if (graceExpired) {
        cleanupRoom(deviceKey, room.viewerWs, 'Host device went offline.');
        continue;
      }

      if (now >= room.codeExpiresAt && !room.approved) {
        // Rotate expired one-time session code automatically while host stays online
        if (room.hostWs) {
          room.sessionCode = generateSessionCode();
          room.codeExpiresAt = now + CODE_TTL_MS;
          sendJson(room.hostWs, {
            type: 'host:code_rotated',
            sessionCode: room.sessionCode,
            codeExpiresAt: room.codeExpiresAt,
          });
        }
      }
    }
  }, 10_000);
  sweepTimer.unref();

  wss.on('connection', (ws: WebSocket) => {
    const meta: ClientMeta = {
      id: crypto.randomUUID(),
      role: null,
      deviceKey: null,
      deviceName: 'Web Device',
      joinAttempts: [],
      clientType: 'unknown',
      appVersionCode: 0,
      appVersionName: '',
    };
    clientMeta.set(ws, meta);

    sendJson(ws, {
      type: 'server:ready',
      clientId: meta.id,
      minAndroidVersionCode: MIN_ANDROID_VERSION_CODE,
      latestAndroidVersionName: LATEST_ANDROID_VERSION_NAME,
    });

    const recordClientIdentity = (msg: Record<string, unknown>) => {
      if (msg.clientType === 'web') {
        meta.clientType = 'web';
      } else if (msg.clientType === 'android') {
        meta.clientType = 'android';
      }
      if (typeof msg.appVersionCode === 'number' && Number.isFinite(msg.appVersionCode)) {
        meta.appVersionCode = Math.floor(msg.appVersionCode);
      }
      if (typeof msg.appVersionName === 'string') {
        meta.appVersionName = msg.appVersionName.slice(0, 32);
      }
    };

    const rejectOutdatedApp = (): boolean => {
      if (meta.clientType === 'web') return false;
      if (meta.clientType === 'android' && meta.appVersionCode >= MIN_ANDROID_VERSION_CODE) {
        return false;
      }
      const message =
        `This version of MirrorLink is outdated and disabled. ` +
        `Install v${LATEST_ANDROID_VERSION_NAME} (build ${MIN_ANDROID_VERSION_CODE}+) to continue.`;
      sendJson(ws, {
        type: 'app:update_required',
        minVersionCode: MIN_ANDROID_VERSION_CODE,
        latestVersionName: LATEST_ANDROID_VERSION_NAME,
        downloadUrl: APK_DOWNLOAD_URL,
        message,
      });
      sendJson(ws, {
        type: 'error',
        code: 'UPDATE_REQUIRED',
        message,
      });
      return true;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'error', code: 'BAD_JSON', message: 'Malformed signaling message.' });
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;
      recordClientIdentity(msg);

      switch (type) {
        case 'client:hello': {
          if (rejectOutdatedApp()) return;
          sendJson(ws, {
            type: 'client:ok',
            minAndroidVersionCode: MIN_ANDROID_VERSION_CODE,
            latestAndroidVersionName: LATEST_ANDROID_VERSION_NAME,
          });
          break;
        }

        case 'host:create': {
          if (rejectOutdatedApp()) return;
          if (roomsByKey.size >= MAX_ROOMS && !msg.deviceKey) {
            sendJson(ws, { type: 'error', code: 'CAPACITY', message: 'Signaling server is at capacity. Try again shortly.' });
            return;
          }

          const requestedKey = safeDeviceKey(msg.deviceKey);
          const deviceKey = requestedKey ?? generateDeviceKey();
          const providedHostToken = typeof msg.hostToken === 'string' ? msg.hostToken : '';
          const deviceName = safeDeviceName(msg.deviceName, 'Host Device');
          const trustedById = parseTrustedList(msg.trustedViewers);
          const revokedTokenIds = parseRevokedSet(msg.revokedTokenIds);
          const existing = roomsByKey.get(deviceKey);

          if (existing && existing.hostWs && existing.hostWs !== ws) {
            if (!providedHostToken || !safeEqualHex(existing.hostToken, providedHostToken)) {
              sendJson(ws, {
                type: 'error',
                code: 'KEY_IN_USE',
                message: 'That Device Key is currently active in another tab or device.',
              });
              return;
            }
          }

          detachClientFromCurrentRoom(ws, 'Host started a new session', false);

          const sessionCode = generateSessionCode();
          const hostToken =
            existing && providedHostToken && safeEqualHex(existing.hostToken, providedHostToken)
              ? existing.hostToken
              : crypto.randomUUID();
          const now = Date.now();
          const codeExpiresAt = now + CODE_TTL_MS;

          const room: RoomState = {
            deviceKey,
            sessionCode,
            codeExpiresAt,
            hostToken,
            hostWs: ws,
            hostDisconnectedAt: null,
            hostDeviceName: deviceName,
            viewerWs: null,
            viewerDeviceName: null,
            viewerTokenId: null,
            pendingPairRequest: null,
            trustedById,
            revokedTokenIds,
            approved: false,
            createdAt: now,
          };
          roomsByKey.set(deviceKey, room);
          meta.role = 'host';
          meta.deviceKey = deviceKey;
          meta.deviceName = deviceName;

          sendJson(ws, {
            type: 'host:created',
            deviceKey,
            sessionCode,
            code: sessionCode,
            hostToken,
            expiresAt: codeExpiresAt,
            ttlSeconds: Math.floor(CODE_TTL_MS / 1000),
          });
          break;
        }

        case 'host:rotate_code': {
          if (meta.role !== 'host' || !meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || room.hostWs !== ws) return;
          room.sessionCode = generateSessionCode();
          room.codeExpiresAt = Date.now() + CODE_TTL_MS;
          sendJson(ws, {
            type: 'host:code_rotated',
            sessionCode: room.sessionCode,
            codeExpiresAt: room.codeExpiresAt,
          });
          break;
        }

        case 'host:reclaim': {
          if (rejectOutdatedApp()) return;
          const deviceKey = safeDeviceKey(msg.deviceKey);
          const hostToken = typeof msg.hostToken === 'string' ? msg.hostToken : '';
          if (!deviceKey || !hostToken) return;
          const room = roomsByKey.get(deviceKey);
          if (!room || !safeEqualHex(room.hostToken, hostToken)) {
            sendJson(ws, { type: 'host:expired', deviceKey });
            return;
          }
          room.hostWs = ws;
          room.hostDisconnectedAt = null;
          meta.role = 'host';
          meta.deviceKey = deviceKey;
          meta.deviceName = room.hostDeviceName;

          sendJson(ws, {
            type: 'host:reclaimed',
            deviceKey: room.deviceKey,
            sessionCode: room.sessionCode,
            expiresAt: room.codeExpiresAt,
          });
          if (room.pendingPairRequest && room.viewerWs) {
            sendJson(ws, {
              type: 'host:pair_request',
              ...room.pendingPairRequest,
            });
          }
          break;
        }

        case 'host:sync_trust': {
          if (meta.role !== 'host' || !meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || room.hostWs !== ws) return;
          room.trustedById = parseTrustedList(msg.trustedViewers);
          room.revokedTokenIds = parseRevokedSet(msg.revokedTokenIds);
          break;
        }

        case 'host:revoke': {
          if (meta.role !== 'host' || !meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || room.hostWs !== ws) return;
          const tokenId = typeof msg.tokenId === 'string' ? msg.tokenId.slice(0, 80) : '';
          if (!tokenId) return;
          room.revokedTokenIds.add(tokenId);
          room.trustedById.delete(tokenId);

          let disconnectedActive = false;
          if (room.viewerWs && room.viewerTokenId === tokenId) {
            disconnectedActive = true;
            const revokedWs = room.viewerWs;
            const viewerInfo = clientMeta.get(revokedWs);
            if (viewerInfo) {
              viewerInfo.deviceKey = null;
              viewerInfo.role = null;
            }
            room.viewerWs = null;
            room.viewerDeviceName = null;
            room.viewerTokenId = null;
            room.pendingPairRequest = null;
            room.approved = false;
            sendJson(revokedWs, {
              type: 'viewer:revoked',
              deviceKey: room.deviceKey,
              message: 'The host revoked your saved access. Ask for a new one-time pairing code to reconnect.',
            });
          }
          sendJson(room.hostWs, { type: 'host:revoked', tokenId, disconnectedActive });
          break;
        }

        case 'viewer:check_presence': {
          if (rejectOutdatedApp()) return;
          const items = Array.isArray(msg.devices) ? msg.devices.slice(0, 30) : [];
          const onlineKeys: string[] = [];
          for (const item of items) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            const deviceKey = safeDeviceKey(obj.deviceKey);
            const tokenId = typeof obj.tokenId === 'string' ? obj.tokenId : '';
            const trustToken = typeof obj.trustToken === 'string' ? obj.trustToken : '';
            if (!deviceKey || !tokenId || !trustToken) continue;
            const room = roomsByKey.get(deviceKey);
            if (!room || !room.hostWs || room.revokedTokenIds.has(tokenId)) continue;
            const record = room.trustedById.get(tokenId);
            if (record && safeEqualHex(record.tokenHash, hashToken(trustToken))) {
              onlineKeys.push(deviceKey);
            }
          }
          sendJson(ws, { type: 'viewer:presence', onlineKeys });
          break;
        }

        case 'viewer:join': {
          if (rejectOutdatedApp()) return;
          if (!checkJoinRateLimit(meta)) {
            sendJson(ws, {
              type: 'error',
              code: 'RATE_LIMITED',
              message: 'Too many pairing attempts. Wait a minute before trying again.',
            });
            return;
          }

          const deviceKey = safeDeviceKey(msg.deviceKey);
          const sessionCode = safeSessionCode(msg.sessionCode ?? msg.code);
          const trustToken = typeof msg.trustToken === 'string' ? msg.trustToken : '';
          const tokenId = typeof msg.tokenId === 'string' ? msg.tokenId : '';

          if (!deviceKey) {
            sendJson(ws, {
              type: 'error',
              code: 'INVALID_KEY',
              message: 'Enter a valid Host Device Key (example: ML-482-915).',
            });
            return;
          }

          const room = roomsByKey.get(deviceKey);
          if (!room) {
            sendJson(ws, {
              type: 'error',
              code: 'NOT_FOUND',
              message: `Device ${deviceKey} is not currently online. Make sure the host phone stays open on Share This Screen using the exact same URL.`,
            });
            return;
          }
          if (room.hostWs === ws) {
            sendJson(ws, {
              type: 'error',
              code: 'SELF_PAIR',
              message: 'Open a second device or browser tab to connect as a viewer.',
            });
            return;
          }
          if (room.viewerWs && room.viewerWs !== ws) {
            sendJson(ws, {
              type: 'error',
              code: 'ROOM_BUSY',
              message: 'That host device is currently paired with another viewer.',
            });
            return;
          }

          const isTrustedAttempt = Boolean(trustToken && tokenId);
          if (isTrustedAttempt) {
            if (room.revokedTokenIds.has(tokenId)) {
              sendJson(ws, {
                type: 'viewer:revoked',
                deviceKey,
                message: 'Your saved access to this device was removed by the host. Pair again with a new one-time code.',
              });
              return;
            }
            const record = room.trustedById.get(tokenId);
            if (!record || !safeEqualHex(record.tokenHash, hashToken(trustToken))) {
              sendJson(ws, {
                type: 'viewer:revoked',
                deviceKey,
                message: 'Saved device trust is no longer valid on the host. Pair again using the Device Key and one-time code.',
              });
              return;
            }
          } else {
            if (!sessionCode) {
              sendJson(ws, {
                type: 'error',
                code: 'INVALID_CODE',
                message: 'Enter the 6-digit one-time pairing code shown on the host device.',
              });
              return;
            }
            if (Date.now() >= room.codeExpiresAt) {
              room.sessionCode = generateSessionCode();
              room.codeExpiresAt = Date.now() + CODE_TTL_MS;
              sendJson(room.hostWs, {
                type: 'host:code_rotated',
                sessionCode: room.sessionCode,
                codeExpiresAt: room.codeExpiresAt,
              });
              sendJson(ws, {
                type: 'error',
                code: 'CODE_EXPIRED',
                message: 'That one-time pairing code expired and rotated. Enter the fresh 6-digit code shown on the host.',
              });
              return;
            }
            if (!safeEqualHex(room.sessionCode, sessionCode)) {
              sendJson(ws, {
                type: 'error',
                code: 'WRONG_CODE',
                message: 'Incorrect one-time pairing code for that Device Key.',
              });
              return;
            }
          }

          detachClientFromCurrentRoom(ws, 'Viewer switched devices', false);
          const deviceName = safeDeviceName(msg.deviceName, 'Viewer Device');
          room.viewerWs = ws;
          room.viewerDeviceName = deviceName;
          room.viewerTokenId = isTrustedAttempt ? tokenId : null;
          meta.role = 'viewer';
          meta.deviceKey = deviceKey;
          meta.deviceName = deviceName;

          if (isTrustedAttempt) {
            // Saved trusted viewer reconnects instantly without re-typing the one-time code
            room.approved = true;
            room.pendingPairRequest = null;
            sendJson(room.hostWs, {
              type: 'host:paired',
              deviceKey: room.deviceKey,
              code: room.sessionCode,
              viewerDeviceName: deviceName,
              tokenId,
              isTrustedReconnect: true,
            });
            sendJson(room.viewerWs, {
              type: 'viewer:approved',
              deviceKey: room.deviceKey,
              hostDeviceName: room.hostDeviceName,
              isTrustedReconnect: true,
            });
          } else {
            const requestPayload: PendingPairRequest = {
              deviceKey,
              code: sessionCode!,
              viewerDeviceName: deviceName,
              requestedAt: Date.now(),
              isTrustedReconnect: false,
            };
            room.pendingPairRequest = requestPayload;
            room.approved = false;

            sendJson(ws, {
              type: 'viewer:waiting_approval',
              deviceKey,
              code: sessionCode,
              hostDeviceName: room.hostDeviceName,
            });
            if (room.hostWs) {
              sendJson(room.hostWs, {
                type: 'host:pair_request',
                ...requestPayload,
              });
            }
          }
          break;
        }

        case 'host:approve': {
          if (meta.role !== 'host' || !meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || room.hostWs !== ws || !room.viewerWs) return;

          // Mint a cryptographic trust token so this viewer can reconnect easily later
          const tokenId = crypto.randomUUID();
          const trustToken = crypto.randomBytes(24).toString('base64url');
          const tokenHash = hashToken(trustToken);
          const viewerName = room.viewerDeviceName ?? 'Viewer Device';

          room.trustedById.set(tokenId, {
            tokenId,
            tokenHash,
            deviceName: viewerName,
          });
          room.viewerTokenId = tokenId;
          room.approved = true;
          room.pendingPairRequest = null;

          // Rotate the one-time pairing code after each new pairing
          room.sessionCode = generateSessionCode();
          room.codeExpiresAt = Date.now() + CODE_TTL_MS;

          sendJson(room.hostWs, {
            type: 'host:paired',
            deviceKey: room.deviceKey,
            viewerDeviceName: viewerName,
            tokenId,
            tokenHash,
            newSessionCode: room.sessionCode,
            newCodeExpiresAt: room.codeExpiresAt,
            isTrustedReconnect: false,
          });
          sendJson(room.viewerWs, {
            type: 'viewer:approved',
            deviceKey: room.deviceKey,
            hostDeviceName: room.hostDeviceName,
            trustToken,
            tokenId,
            isTrustedReconnect: false,
          });
          break;
        }

        case 'host:reject': {
          if (meta.role !== 'host' || !meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || room.hostWs !== ws || !room.viewerWs) return;
          const rejectedViewer = room.viewerWs;
          const viewerInfo = clientMeta.get(rejectedViewer);
          if (viewerInfo) {
            viewerInfo.deviceKey = null;
            viewerInfo.role = null;
          }
          room.viewerWs = null;
          room.viewerDeviceName = null;
          room.viewerTokenId = null;
          room.pendingPairRequest = null;
          room.approved = false;
          sendJson(rejectedViewer, {
            type: 'viewer:rejected',
            message: 'The host declined your pairing request.',
          });
          sendJson(room.hostWs, { type: 'host:request_cleared' });
          break;
        }

        case 'webrtc:offer':
        case 'webrtc:answer':
        case 'webrtc:ice': {
          if (!meta.deviceKey) return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || !room.approved || !room.viewerWs) return;

          const target = room.hostWs === ws ? room.viewerWs : room.hostWs;
          sendJson(target, {
            type,
            payload: msg.payload ?? null,
          });
          break;
        }

        case 'session:pointer': {
          if (!meta.deviceKey || meta.role !== 'viewer') return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || !room.approved || room.viewerWs !== ws) return;
          const x = typeof msg.x === 'number' ? Math.max(0, Math.min(1, msg.x)) : null;
          const y = typeof msg.y === 'number' ? Math.max(0, Math.min(1, msg.y)) : null;
          if (x === null || y === null) return;
          sendJson(room.hostWs, {
            type: 'session:pointer',
            x,
            y,
            at: Date.now(),
          });
          break;
        }

        case 'session:gesture': {
          if (!meta.deviceKey || meta.role !== 'viewer') return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || !room.approved || room.viewerWs !== ws) return;
          const kind = msg.kind === 'swipe' ? 'swipe' : 'tap';
          const clamp = (v: unknown) =>
            typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
          const x1 = clamp(msg.x1);
          const y1 = clamp(msg.y1);
          const x2 = clamp(msg.x2);
          const y2 = clamp(msg.y2);
          if (x1 === null || y1 === null) return;
          sendJson(room.hostWs, {
            type: 'session:gesture',
            kind,
            x1,
            y1,
            x2: kind === 'swipe' && x2 !== null ? x2 : x1,
            y2: kind === 'swipe' && y2 !== null ? y2 : y1,
            at: Date.now(),
          });
          break;
        }

        case 'session:nav': {
          if (!meta.deviceKey || meta.role !== 'viewer') return;
          const room = roomsByKey.get(meta.deviceKey);
          if (!room || !room.approved || room.viewerWs !== ws) return;
          const action = msg.action;
          if (action !== 'back' && action !== 'home' && action !== 'recents') return;
          sendJson(room.hostWs, {
            type: 'session:nav',
            action,
            at: Date.now(),
          });
          break;
        }

        case 'session:end': {
          detachClientFromCurrentRoom(ws, 'Connection closed by peer', false);
          break;
        }

        case 'ping': {
          sendJson(ws, { type: 'pong', ts: Date.now() });
          break;
        }

        default:
          break;
      }
    });

    ws.on('close', () => {
      detachClientFromCurrentRoom(ws, 'Peer disconnected', true);
    });

    ws.on('error', () => {
      detachClientFromCurrentRoom(ws, 'Connection interrupted', true);
    });
  });

  wss.on('close', () => {
    clearInterval(sweepTimer);
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      signalingReady: true,
      minAndroidVersionCode: MIN_ANDROID_VERSION_CODE,
      latestAndroidVersionName: LATEST_ANDROID_VERSION_NAME,
    });
  });

  const server = http.createServer(app);
  attachSignaling(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MirrorLink server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MirrorLink server:', err);
  process.exit(1);
});
