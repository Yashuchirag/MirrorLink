import { useCallback, useEffect, useRef, useState } from 'react';
import { SCREEN_WALLPAPER_PATH } from '../data/androidBlueprint';
import {
  ConnectionPhase,
  HostSourceMode,
  PairRequest,
  PointerRipple,
  RemoteGesture,
  SavedHostDevice,
  StreamMetrics,
  StudioRole,
  SystemNavAction,
  TrustedViewerDevice,
} from '../types/mirror';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const STORAGE_KEYS = {
  hostDeviceKey: 'mirrorlink_host_device_key',
  deviceName: 'mirrorlink_device_name',
  trustedViewers: 'mirrorlink_trusted_viewers',
  revokedTokens: 'mirrorlink_revoked_tokens',
  savedHosts: 'mirrorlink_saved_hosts',
};

function generateClientDeviceKey(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const digits = String(100000 + (buf[0] % 900000));
  return `ML-${digits.slice(0, 3)}-${digits.slice(3, 6)}`;
}

function defaultDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /android/i.test(ua);
  const isIOS = /iphone|ipad/i.test(ua);
  const isMac = /macintosh/i.test(ua);
  return isAndroid ? 'Android Phone' : isIOS ? 'iPhone' : isMac ? 'Mac Browser' : 'Web Device';
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function getWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function normalizeDeviceKeyInput(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.startsWith('ML')) {
    const digits = raw.slice(2, 8);
    if (digits.length > 3) return `ML-${digits.slice(0, 3)}-${digits.slice(3)}`;
    if (digits.length > 0) return `ML-${digits}`;
    return 'ML-';
  }
  const digits = raw.replace(/\D/g, '').slice(0, 6);
  if (!digits) return '';
  if (digits.length > 3) return `ML-${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `ML-${digits}`;
}

interface UseMirrorSessionResult {
  role: StudioRole;
  setRole: (role: StudioRole) => void;
  phase: ConnectionPhase;
  wsConnected: boolean;
  hostDeviceKey: string;
  deviceName: string;
  setDeviceName: (name: string) => void;
  pairingCode: string;
  secondsRemaining: number;
  hostSource: HostSourceMode;
  setHostSource: (mode: HostSourceMode) => void;
  pairRequest: PairRequest | null;
  remoteDeviceName: string;
  errorMessage: string | null;
  clearError: () => void;
  metrics: StreamMetrics;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  ripples: PointerRipple[];
  lastControlEvent: string | null;
  savedHosts: SavedHostDevice[];
  onlineHostKeys: string[];
  trustedViewers: TrustedViewerDevice[];
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  remoteVideoRef: React.RefObject<HTMLVideoElement | null>;
  startHostSession: (sourceOverride?: HostSourceMode) => Promise<void>;
  regenerateCode: () => void;
  connectWithKeys: (deviceKey: string, sessionCode: string) => void;
  reconnectSavedHost: (saved: SavedHostDevice) => void;
  deleteSavedHost: (deviceKey: string) => void;
  revokeTrustedViewer: (tokenId: string) => void;
  approveRequest: () => void;
  rejectRequest: () => void;
  sendPointer: (x: number, y: number) => void;
  sendGesture: (kind: 'tap' | 'swipe', x1: number, y1: number, x2: number, y2: number) => void;
  sendNav: (action: SystemNavAction) => void;
  endSession: () => void;
  canCaptureDisplay: boolean;
}

export function useMirrorSession(): UseMirrorSessionResult {
  const [role, setRoleState] = useState<StudioRole>('host');
  const [phase, setPhase] = useState<ConnectionPhase>('idle');
  const [wsConnected, setWsConnected] = useState(false);

  const [hostDeviceKey, setHostDeviceKey] = useState<string>(() => {
    try {
      const existing = localStorage.getItem(STORAGE_KEYS.hostDeviceKey);
      if (existing && /^ML-\d{3}-\d{3}$/.test(existing)) return existing;
      const fresh = generateClientDeviceKey();
      localStorage.setItem(STORAGE_KEYS.hostDeviceKey, fresh);
      return fresh;
    } catch {
      return generateClientDeviceKey();
    }
  });

  const [deviceName, setDeviceNameState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.deviceName) || defaultDeviceLabel();
    } catch {
      return defaultDeviceLabel();
    }
  });

  const [trustedViewers, setTrustedViewers] = useState<TrustedViewerDevice[]>(() =>
    readJson<TrustedViewerDevice[]>(STORAGE_KEYS.trustedViewers, [])
  );
  const [revokedTokenIds, setRevokedTokenIds] = useState<string[]>(() =>
    readJson<string[]>(STORAGE_KEYS.revokedTokens, [])
  );
  const [savedHosts, setSavedHosts] = useState<SavedHostDevice[]>(() =>
    readJson<SavedHostDevice[]>(STORAGE_KEYS.savedHosts, [])
  );
  const [onlineHostKeys, setOnlineHostKeys] = useState<string[]>([]);

  const [pairingCode, setPairingCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [hostSource, setHostSourceState] = useState<HostSourceMode>('demo');
  const [pairRequest, setPairRequest] = useState<PairRequest | null>(null);
  const [remoteDeviceName, setRemoteDeviceName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [ripples, setRipples] = useState<PointerRipple[]>([]);
  const [lastControlEvent, setLastControlEvent] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<StreamMetrics>({
    resolution: '—',
    fps: null,
    rttMs: null,
    codec: 'H.264 / VP8',
    transport: 'Negotiating',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const demoRafRef = useRef<number | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostPointersRef = useRef<PointerRipple[]>([]);
  const hostGesturesRef = useRef<RemoteGesture[]>([]);
  const hostNavFlashRef = useRef<{ label: string; at: number } | null>(null);
  const roleRef = useRef<StudioRole>('host');
  const hostDeviceKeyRef = useRef<string>(hostDeviceKey);
  const deviceNameRef = useRef<string>(deviceName);
  const pairingCodeRef = useRef<string>('');
  const hostTokenRef = useRef<string>('');
  const trustedViewersRef = useRef<TrustedViewerDevice[]>(trustedViewers);
  const revokedTokensRef = useRef<string[]>(revokedTokenIds);
  const savedHostsRef = useRef<SavedHostDevice[]>(savedHosts);
  const statsTimerRef = useRef<number | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const canCaptureDisplay =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    hostDeviceKeyRef.current = hostDeviceKey;
  }, [hostDeviceKey]);

  useEffect(() => {
    deviceNameRef.current = deviceName;
    try {
      localStorage.setItem(STORAGE_KEYS.deviceName, deviceName);
    } catch {
      // ignore
    }
  }, [deviceName]);

  useEffect(() => {
    trustedViewersRef.current = trustedViewers;
    writeJson(STORAGE_KEYS.trustedViewers, trustedViewers);
  }, [trustedViewers]);

  useEffect(() => {
    revokedTokensRef.current = revokedTokenIds;
    writeJson(STORAGE_KEYS.revokedTokens, revokedTokenIds);
  }, [revokedTokenIds]);

  useEffect(() => {
    savedHostsRef.current = savedHosts;
    writeJson(STORAGE_KEYS.savedHosts, savedHosts);
  }, [savedHosts]);

  useEffect(() => {
    pairingCodeRef.current = pairingCode;
  }, [pairingCode]);

  // Pre-select viewer mode when opened from a shared pairing link (?role=viewer&key=ML-XXX-XXX&code=123456)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('role') === 'viewer') {
      setRoleState('viewer');
      roleRef.current = 'viewer';
      const el = document.getElementById('live-pair');
      if (el) {
        window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
      }
    }
  }, []);

  // Attach streams to <video> refs whenever they change
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  // Countdown ticker for active one-time session code TTL
  useEffect(() => {
    if (!expiresAt) {
      setSecondsRemaining(0);
      return;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsRemaining(left);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  // Clean expired ripples
  useEffect(() => {
    if (ripples.length === 0) return;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setRipples((prev) => prev.filter((r) => now - r.at < 900));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [ripples]);

  const stopDemoCanvas = useCallback(() => {
    if (demoRafRef.current !== null) {
      cancelAnimationFrame(demoRafRef.current);
      demoRafRef.current = null;
    }
    demoCanvasRef.current = null;
  }, []);

  const stopStatsPolling = useCallback(() => {
    if (statsTimerRef.current !== null) {
      window.clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
  }, []);

  const cleanupPeerConnection = useCallback(() => {
    stopStatsPolling();
    pendingIceRef.current = [];
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
      setRemoteStream(null);
    }
    setMetrics({
      resolution: '—',
      fps: null,
      rttMs: null,
      codec: 'H.264 / VP8',
      transport: 'Negotiating',
    });
  }, [stopStatsPolling]);

  const stopLocalMedia = useCallback(() => {
    stopDemoCanvas();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }
  }, [stopDemoCanvas]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const checkSavedPresence = useCallback(() => {
    const list = savedHostsRef.current;
    if (list.length === 0) {
      setOnlineHostKeys([]);
      return;
    }
    sendWs({
      type: 'viewer:check_presence',
      clientType: 'web',
      devices: list.map((d) => ({
        deviceKey: d.deviceKey,
        tokenId: d.tokenId,
        trustToken: d.trustToken,
      })),
    });
  }, [sendWs]);

  // Periodically refresh online presence for saved devices
  useEffect(() => {
    if (!wsConnected || savedHosts.length === 0) return;
    checkSavedPresence();
    const timer = window.setInterval(checkSavedPresence, 8000);
    return () => window.clearInterval(timer);
  }, [wsConnected, savedHosts, checkSavedPresence]);

  const createDemoAndroidStream = useCallback((): MediaStream => {
    stopDemoCanvas();
    const canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 1140;
    demoCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d');

    const bgImg = new Image();
    bgImg.crossOrigin = 'anonymous';
    bgImg.src = SCREEN_WALLPAPER_PATH;
    let imgReady = false;
    bgImg.onload = () => {
      imgReady = true;
    };

    const draw = (t: number) => {
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;

      if (imgReady) {
        ctx.drawImage(bgImg, 0, 0, w, h);
        const scrim = ctx.createLinearGradient(0, 0, 0, h);
        scrim.addColorStop(0, 'rgba(17,19,21,0.52)');
        scrim.addColorStop(0.55, 'rgba(17,19,21,0.18)');
        scrim.addColorStop(1, 'rgba(17,19,21,0.68)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, w, h);
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#1B1F24');
        grad.addColorStop(1, '#2B3139');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '600 24px "JetBrains Mono", monospace';
      ctx.fillText(timeStr, 36, 54);
      ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('5G   94%', w - 36, 52);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 108px "Bricolage Grotesque", sans-serif';
      ctx.fillText(timeStr, 42, 235);
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${deviceNameRef.current} · ${hostDeviceKeyRef.current}`, 46, 278);

      const pulse = 0.5 + 0.5 * Math.sin(t * 0.0022);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      roundRect(ctx, 36, 340, w - 72, 134, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#E0471A';
      ctx.beginPath();
      ctx.arc(76, 386, 8 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Screen Projection Active', 100, 394);
      ctx.fillStyle = 'rgba(255,255,255,0.76)';
      ctx.font = '400 19px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Tap, swipe, or press nav keys remotely', 60, 438);

      const tileLabels = ['Maps', 'Camera', 'Notes', 'Files', 'Weather', 'Timer', 'Music', 'Settings'];
      const tileColors = ['#2A333C', '#E0471A', '#262B31', '#343A42', '#3B4856', '#21252B', '#403230', '#2E333A'];
      const startY = 560;
      const gap = 20;
      const colW = (w - 72 - gap * 3) / 4;

      for (let i = 0; i < 8; i++) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const x = 36 + col * (colW + gap);
        const bob = Math.sin(t * 0.002 + i * 0.7) * 2.5;
        const y = startY + row * 144 + bob;
        ctx.fillStyle = tileColors[i];
        roundRect(ctx, x, y, colW, colW, 24);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.stroke();

        ctx.fillStyle = i === 1 ? '#FFFFFF' : 'rgba(255,255,255,0.82)';
        ctx.beginPath();
        ctx.arc(x + colW / 2, y + colW / 2, 16, 0, Math.PI * 2);
        ctx.fill();
        if (i === 1) {
          ctx.fillStyle = '#E0471A';
          ctx.beginPath();
          ctx.arc(x + colW / 2, y + colW / 2, 7, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tileLabels[i], x + colW / 2, y + colW + 26);
        ctx.textAlign = 'left';
      }

      const secs = ((t / 1000) % 60).toFixed(1).padStart(4, '0');
      ctx.fillStyle = 'rgba(17,19,21,0.72)';
      roundRect(ctx, 36, h - 180, w - 72, 68, 20);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '500 17px "JetBrains Mono", monospace';
      ctx.fillText('LIVE CANVAS STREAM', 60, h - 139);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`00:${secs}`, w - 60, h - 139);
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      roundRect(ctx, w / 2 - 78, h - 38, 156, 8, 4);
      ctx.fill();

      const nowMs = Date.now();
      hostPointersRef.current = hostPointersRef.current.filter((p) => nowMs - p.at < 950);
      for (const ripple of hostPointersRef.current) {
        const age = (nowMs - ripple.at) / 950;
        const rx = ripple.x * w;
        const ry = ripple.y * h;
        ctx.save();
        ctx.strokeStyle = `rgba(224,71,26,${1 - age})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(rx, ry, 18 + age * 64, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(224,71,26,${(1 - age) * 0.35})`;
        ctx.beginPath();
        ctx.arc(rx, ry, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      hostGesturesRef.current = hostGesturesRef.current.filter((g) => nowMs - g.at < 1100);
      for (const g of hostGesturesRef.current) {
        const age = (nowMs - g.at) / 1100;
        const sx = g.x1 * w;
        const sy = g.y1 * h;
        const ex = g.x2 * w;
        const ey = g.y2 * h;
        ctx.save();
        ctx.strokeStyle = `rgba(224,71,26,${1 - age})`;
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,255,255,${1 - age})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (hostNavFlashRef.current && nowMs - hostNavFlashRef.current.at < 1400) {
        const age = (nowMs - hostNavFlashRef.current.at) / 1400;
        ctx.save();
        ctx.fillStyle = `rgba(224,71,26,${0.92 * (1 - age * 0.4)})`;
        roundRect(ctx, w / 2 - 140, 88, 280, 56, 28);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(hostNavFlashRef.current.label, w / 2, 123);
        ctx.textAlign = 'left';
        ctx.restore();
      }

      demoRafRef.current = requestAnimationFrame(draw);
    };

    demoRafRef.current = requestAnimationFrame(draw);
    return canvas.captureStream(30);
  }, [stopDemoCanvas]);

  const startStatsPolling = useCallback(
    (pc: RTCPeerConnection) => {
      stopStatsPolling();
      statsTimerRef.current = window.setInterval(async () => {
        try {
          const stats = await pc.getStats();
          let fps: number | null = null;
          let width = 0;
          let height = 0;
          let rttMs: number | null = null;
          let transport: StreamMetrics['transport'] = 'Direct P2P';
          let codec = 'H.264 / VP8';

          stats.forEach((report) => {
            if (report.type === 'inbound-rtp' && report.kind === 'video') {
              if (typeof report.framesPerSecond === 'number') fps = Math.round(report.framesPerSecond);
              if (typeof report.frameWidth === 'number') width = report.frameWidth;
              if (typeof report.frameHeight === 'number') height = report.frameHeight;
            }
            if (report.type === 'outbound-rtp' && report.kind === 'video' && !width) {
              if (typeof report.framesPerSecond === 'number') fps = Math.round(report.framesPerSecond);
              if (typeof report.frameWidth === 'number') width = report.frameWidth;
              if (typeof report.frameHeight === 'number') height = report.frameHeight;
            }
            if (report.type === 'candidate-pair' && report.state === 'succeeded') {
              if (typeof report.currentRoundTripTime === 'number') {
                rttMs = Math.round(report.currentRoundTripTime * 1000);
              }
            }
            if (report.type === 'codec' && typeof report.mimeType === 'string' && report.mimeType.startsWith('video/')) {
              codec = report.mimeType.replace('video/', '').toUpperCase();
            }
            if (report.type === 'local-candidate' && report.candidateType === 'relay') {
              transport = 'Relayed';
            }
          });

          setMetrics({
            resolution: width && height ? `${width} × ${height}` : 'Active',
            fps,
            rttMs,
            codec,
            transport,
          });
        } catch {
          // Ignore transient stats errors during close
        }
      }, 1200);
    },
    [stopStatsPolling]
  );

  const buildPeerConnection = useCallback(
    (activeRole: StudioRole): RTCPeerConnection => {
      cleanupPeerConnection();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({ type: 'webrtc:ice', payload: event.candidate.toJSON() });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          remoteStreamRef.current = stream;
          setRemoteStream(stream);
          setPhase('streaming');
          startStatsPolling(pc);
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setPhase('streaming');
          startStatsPolling(pc);
        } else if (state === 'failed') {
          setErrorMessage(
            'Peer connection could not traverse the network firewall (add a TURN relay for strict carrier NATs).'
          );
          setPhase('error');
        }
      };

      if (activeRole === 'host' && localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      return pc;
    },
    [cleanupPeerConnection, sendWs, startStatsPolling]
  );

  // Establish persistent signaling WebSocket
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (closedByUnmount) return;
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);

        if (pendingActionRef.current) {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          action();
        } else if (
          roleRef.current === 'host' &&
          pairingCodeRef.current &&
          hostTokenRef.current
        ) {
          ws.send(
            JSON.stringify({
              type: 'host:reclaim',
              clientType: 'web',
              deviceKey: hostDeviceKeyRef.current,
              hostToken: hostTokenRef.current,
            })
          );
        }
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'host:created') {
          hostTokenRef.current = String(msg.hostToken ?? '');
          if (typeof msg.deviceKey === 'string') {
            setHostDeviceKey(msg.deviceKey);
            try {
              localStorage.setItem(STORAGE_KEYS.hostDeviceKey, msg.deviceKey);
            } catch {
              // ignore
            }
          }
          setPairingCode(String(msg.sessionCode ?? msg.code ?? ''));
          setExpiresAt(typeof msg.expiresAt === 'number' ? msg.expiresAt : null);
          setErrorMessage(null);
          setPairRequest(null);
          setPhase('code_ready');
        } else if (type === 'host:code_rotated') {
          setPairingCode(String(msg.sessionCode ?? ''));
          setExpiresAt(typeof msg.codeExpiresAt === 'number' ? msg.codeExpiresAt : null);
        } else if (type === 'host:reclaimed') {
          if (typeof msg.sessionCode === 'string') setPairingCode(msg.sessionCode);
          setExpiresAt(typeof msg.expiresAt === 'number' ? msg.expiresAt : null);
        } else if (type === 'host:expired') {
          hostTokenRef.current = '';
          setPairingCode('');
          setExpiresAt(null);
          setPairRequest(null);
          setErrorMessage('Host session ended. Click Generate Session Code to go online again.');
          setPhase('ended');
        } else if (type === 'host:pair_request') {
          setPairRequest({
            code: String(msg.code ?? ''),
            viewerDeviceName: String(msg.viewerDeviceName ?? 'Viewer Device'),
            requestedAt: typeof msg.requestedAt === 'number' ? msg.requestedAt : Date.now(),
          });
          setPhase('approval_needed');
        } else if (type === 'host:request_cleared') {
          setPairRequest(null);
          setPhase('code_ready');
        } else if (type === 'host:paired') {
          const viewerName = String(msg.viewerDeviceName ?? 'Viewer Device');
          const tokenId = typeof msg.tokenId === 'string' ? msg.tokenId : '';
          const tokenHash = typeof msg.tokenHash === 'string' ? msg.tokenHash : '';
          const isTrusted = Boolean(msg.isTrustedReconnect);

          if (tokenId && tokenHash && !isTrusted) {
            const now = Date.now();
            setTrustedViewers((prev) => [
              { tokenId, tokenHash, deviceName: viewerName, pairedAt: now, lastConnectedAt: now },
              ...prev.filter((v) => v.tokenId !== tokenId),
            ]);
          } else if (tokenId && isTrusted) {
            setTrustedViewers((prev) =>
              prev.map((v) => (v.tokenId === tokenId ? { ...v, lastConnectedAt: Date.now() } : v))
            );
          }

          if (typeof msg.newSessionCode === 'string') {
            setPairingCode(msg.newSessionCode);
          }
          if (typeof msg.newCodeExpiresAt === 'number') {
            setExpiresAt(msg.newCodeExpiresAt);
          }

          setRemoteDeviceName(viewerName);
          setPairRequest(null);
          setLastControlEvent(
            isTrusted
              ? `${viewerName} reconnected as a trusted device`
              : `Approved & saved ${viewerName}`
          );
          setPhase('negotiating');
          const pc = buildPeerConnection('host');
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({ type: 'webrtc:offer', payload: offer });
        } else if (type === 'host:revoked') {
          const tokenId = String(msg.tokenId ?? '');
          if (tokenId) {
            setLastControlEvent('Revoked access for saved viewer');
          }
        } else if (type === 'viewer:presence') {
          const keys = Array.isArray(msg.onlineKeys)
            ? msg.onlineKeys.filter((k): k is string => typeof k === 'string')
            : [];
          setOnlineHostKeys(keys);
        } else if (type === 'viewer:waiting_approval') {
          setRemoteDeviceName(String(msg.hostDeviceName ?? 'Host Device'));
          setErrorMessage(null);
          setPhase('waiting_approval');
        } else if (type === 'viewer:rejected') {
          setPhase('error');
          setErrorMessage(String(msg.message ?? 'The host declined the connection.'));
        } else if (type === 'viewer:revoked') {
          const key = typeof msg.deviceKey === 'string' ? msg.deviceKey : '';
          cleanupPeerConnection();
          if (key) {
            setSavedHosts((prev) => prev.filter((h) => h.deviceKey !== key));
            setOnlineHostKeys((prev) => prev.filter((k) => k !== key));
          }
          setErrorMessage(
            String(
              msg.message ??
                'Access was revoked by the host. Re-pair using the Device Key and one-time code.'
            )
          );
          setPhase('error');
        } else if (type === 'viewer:approved') {
          const key = String(msg.deviceKey ?? '');
          const hostName = String(msg.hostDeviceName ?? 'Host Device');
          const trustToken = typeof msg.trustToken === 'string' ? msg.trustToken : '';
          const tokenId = typeof msg.tokenId === 'string' ? msg.tokenId : '';

          if (key && trustToken && tokenId) {
            setSavedHosts((prev) => [
              {
                deviceKey: key,
                deviceName: hostName,
                trustToken,
                tokenId,
                lastConnectedAt: Date.now(),
              },
              ...prev.filter((h) => h.deviceKey !== key),
            ]);
          } else if (key) {
            setSavedHosts((prev) =>
              prev.map((h) => (h.deviceKey === key ? { ...h, lastConnectedAt: Date.now() } : h))
            );
          }

          setRemoteDeviceName(hostName);
          setPhase('negotiating');
          buildPeerConnection('viewer');
        } else if (type === 'webrtc:offer' && roleRef.current === 'viewer') {
          const pc = pcRef.current ?? buildPeerConnection('viewer');
          const offer = msg.payload as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          for (const candidate of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          }
          pendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs({ type: 'webrtc:answer', payload: answer });
        } else if (type === 'webrtc:answer' && roleRef.current === 'host') {
          const pc = pcRef.current;
          if (!pc) return;
          const answer = msg.payload as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          for (const candidate of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          }
          pendingIceRef.current = [];
        } else if (type === 'webrtc:ice') {
          const candidate = msg.payload as RTCIceCandidateInit | null;
          if (!candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          } else {
            pendingIceRef.current.push(candidate);
          }
        } else if (type === 'session:pointer' && roleRef.current === 'host') {
          const x = typeof msg.x === 'number' ? msg.x : 0.5;
          const y = typeof msg.y === 'number' ? msg.y : 0.5;
          const ripple: PointerRipple = { id: Date.now() + Math.random(), x, y, at: Date.now() };
          hostPointersRef.current.push(ripple);
          setRipples((prev) => [...prev.slice(-8), ripple]);
          setLastControlEvent(`Remote tap at ${Math.round(x * 100)}%, ${Math.round(y * 100)}%`);
        } else if (type === 'session:gesture' && roleRef.current === 'host') {
          const kind = msg.kind === 'swipe' ? 'swipe' : 'tap';
          const x1 = typeof msg.x1 === 'number' ? msg.x1 : 0.5;
          const y1 = typeof msg.y1 === 'number' ? msg.y1 : 0.5;
          const x2 = typeof msg.x2 === 'number' ? msg.x2 : x1;
          const y2 = typeof msg.y2 === 'number' ? msg.y2 : y1;
          if (kind === 'swipe') {
            hostGesturesRef.current.push({
              id: Date.now() + Math.random(),
              kind,
              x1,
              y1,
              x2,
              y2,
              at: Date.now(),
            });
            setLastControlEvent(
              `Remote swipe (${Math.round(x1 * 100)},${Math.round(y1 * 100)} → ${Math.round(
                x2 * 100
              )},${Math.round(y2 * 100)})`
            );
          } else {
            const ripple: PointerRipple = {
              id: Date.now() + Math.random(),
              x: x1,
              y: y1,
              at: Date.now(),
            };
            hostPointersRef.current.push(ripple);
            setRipples((prev) => [...prev.slice(-8), ripple]);
            setLastControlEvent(`Remote tap at ${Math.round(x1 * 100)}%, ${Math.round(y1 * 100)}%`);
          }
        } else if (type === 'session:nav' && roleRef.current === 'host') {
          const action = msg.action === 'home' ? 'Home' : msg.action === 'recents' ? 'Recents' : 'Back';
          hostNavFlashRef.current = { label: `Remote: ${action}`, at: Date.now() };
          setLastControlEvent(`Remote navigation: ${action}`);
        } else if (type === 'peer:disconnected') {
          cleanupPeerConnection();
          setPairRequest(null);
          setErrorMessage(String(msg.reason ?? 'The paired device disconnected.'));
          setPhase(roleRef.current === 'host' && pairingCodeRef.current ? 'code_ready' : 'ended');
        } else if (type === 'error') {
          setErrorMessage(String(msg.message ?? 'Signaling error occurred.'));
          if (roleRef.current === 'viewer') {
            setPhase('error');
          }
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      cleanupPeerConnection();
      stopLocalMedia();
      wsRef.current?.close();
    };
  }, [buildPeerConnection, cleanupPeerConnection, sendWs, stopLocalMedia]);

  const startHostSession = useCallback(
    async (sourceOverride?: HostSourceMode) => {
      const targetSource = sourceOverride ?? hostSource;
      setErrorMessage(null);
      setRoleState('host');
      roleRef.current = 'host';
      setHostSourceState(targetSource);

      let stream: MediaStream;
      try {
        if (targetSource === 'screen' && canCaptureDisplay) {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30, max: 60 } },
            audio: false,
          });
          const [videoTrack] = stream.getVideoTracks();
          if (videoTrack) {
            videoTrack.onended = () => {
              sendWs({ type: 'session:end' });
              cleanupPeerConnection();
              stopLocalMedia();
              hostTokenRef.current = '';
              setPairingCode('');
              setExpiresAt(null);
              setPhase('ended');
            };
          }
        } else {
          stream = createDemoAndroidStream();
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Screen capture permission was cancelled.';
        setErrorMessage(
          targetSource === 'screen'
            ? `Screen share was not granted (${message}). Switch to Test Android Display to try pairing immediately.`
            : message
        );
        return;
      }

      stopLocalMedia();
      localStreamRef.current = stream;
      setLocalStream(stream);

      const registerHost = () => {
        sendWs({
          type: 'host:create',
          clientType: 'web',
          deviceKey: hostDeviceKeyRef.current,
          hostToken: hostTokenRef.current,
          deviceName: deviceNameRef.current,
          trustedViewers: trustedViewersRef.current.map((v) => ({
            tokenId: v.tokenId,
            tokenHash: v.tokenHash,
            deviceName: v.deviceName,
          })),
          revokedTokenIds: revokedTokensRef.current,
        });
      };

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        setPhase('connecting_ws');
        registerHost();
      } else {
        setPhase('connecting_ws');
        pendingActionRef.current = registerHost;
      }
    },
    [
      canCaptureDisplay,
      cleanupPeerConnection,
      createDemoAndroidStream,
      hostSource,
      sendWs,
      stopLocalMedia,
    ]
  );

  const regenerateCode = useCallback(() => {
    setErrorMessage(null);
    sendWs({ type: 'host:rotate_code' });
  }, [sendWs]);

  const connectWithKeys = useCallback(
    (rawKey: string, rawCode: string) => {
      const normalizedKey = normalizeDeviceKeyInput(rawKey);
      const cleanCode = rawCode.replace(/\D/g, '').slice(0, 6);
      if (!/^ML-\d{3}-\d{3}$/.test(normalizedKey)) {
        setErrorMessage('Enter the full Host Device Key (example: ML-482-915).');
        return;
      }
      if (cleanCode.length !== 6) {
        setErrorMessage('Enter all 6 digits of the one-time pairing code.');
        return;
      }
      setErrorMessage(null);
      setRoleState('viewer');
      roleRef.current = 'viewer';

      const sendJoin = () => {
        sendWs({
          type: 'viewer:join',
          clientType: 'web',
          deviceKey: normalizedKey,
          sessionCode: cleanCode,
          deviceName: deviceNameRef.current,
        });
      };

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        setPhase('waiting_approval');
        sendJoin();
      } else {
        setPhase('connecting_ws');
        pendingActionRef.current = sendJoin;
      }
    },
    [sendWs]
  );

  const reconnectSavedHost = useCallback(
    (saved: SavedHostDevice) => {
      setErrorMessage(null);
      setRoleState('viewer');
      roleRef.current = 'viewer';

      const sendJoin = () => {
        sendWs({
          type: 'viewer:join',
          clientType: 'web',
          deviceKey: saved.deviceKey,
          tokenId: saved.tokenId,
          trustToken: saved.trustToken,
          deviceName: deviceNameRef.current,
        });
      };

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        setPhase('negotiating');
        sendJoin();
      } else {
        setPhase('connecting_ws');
        pendingActionRef.current = sendJoin;
      }
    },
    [sendWs]
  );

  const deleteSavedHost = useCallback(
    (deviceKey: string) => {
      setSavedHosts((prev) => prev.filter((h) => h.deviceKey !== deviceKey));
      setOnlineHostKeys((prev) => prev.filter((k) => k !== deviceKey));
      setLastControlEvent(`Removed saved device ${deviceKey}`);
    },
    []
  );

  const revokeTrustedViewer = useCallback(
    (tokenId: string) => {
      setRevokedTokenIds((prev) => (prev.includes(tokenId) ? prev : [...prev, tokenId]));
      setTrustedViewers((prev) => prev.filter((v) => v.tokenId !== tokenId));
      sendWs({ type: 'host:revoke', tokenId });
    },
    [sendWs]
  );

  const approveRequest = useCallback(() => {
    sendWs({ type: 'host:approve' });
  }, [sendWs]);

  const rejectRequest = useCallback(() => {
    sendWs({ type: 'host:reject' });
  }, [sendWs]);

  const sendPointer = useCallback(
    (x: number, y: number) => {
      const clampedX = Math.max(0, Math.min(1, x));
      const clampedY = Math.max(0, Math.min(1, y));
      const ripple: PointerRipple = {
        id: Date.now() + Math.random(),
        x: clampedX,
        y: clampedY,
        at: Date.now(),
      };
      setRipples((prev) => [...prev.slice(-8), ripple]);
      setLastControlEvent(`Sent tap (${Math.round(clampedX * 100)}%, ${Math.round(clampedY * 100)}%)`);
      sendWs({ type: 'session:pointer', x: clampedX, y: clampedY });
    },
    [sendWs]
  );

  const sendGesture = useCallback(
    (kind: 'tap' | 'swipe', x1: number, y1: number, x2: number, y2: number) => {
      const c = (n: number) => Math.max(0, Math.min(1, n));
      const nx1 = c(x1);
      const ny1 = c(y1);
      const nx2 = c(x2);
      const ny2 = c(y2);
      if (kind === 'tap') {
        const ripple: PointerRipple = {
          id: Date.now() + Math.random(),
          x: nx1,
          y: ny1,
          at: Date.now(),
        };
        setRipples((prev) => [...prev.slice(-8), ripple]);
        setLastControlEvent(`Sent tap (${Math.round(nx1 * 100)}%, ${Math.round(ny1 * 100)}%)`);
      } else {
        setLastControlEvent(
          `Sent swipe (${Math.round(nx1 * 100)},${Math.round(ny1 * 100)} → ${Math.round(
            nx2 * 100
          )},${Math.round(ny2 * 100)})`
        );
      }
      sendWs({ type: 'session:gesture', kind, x1: nx1, y1: ny1, x2: nx2, y2: ny2 });
    },
    [sendWs]
  );

  const sendNav = useCallback(
    (action: SystemNavAction) => {
      const label = action === 'home' ? 'Home' : action === 'recents' ? 'Recents' : 'Back';
      setLastControlEvent(`Sent ${label} button`);
      sendWs({ type: 'session:nav', action });
    },
    [sendWs]
  );

  const endSession = useCallback(() => {
    sendWs({ type: 'session:end' });
    cleanupPeerConnection();
    stopLocalMedia();
    hostTokenRef.current = '';
    setPairingCode('');
    setExpiresAt(null);
    setPairRequest(null);
    setRemoteDeviceName('');
    setErrorMessage(null);
    setLastControlEvent(null);
    setPhase('idle');
  }, [cleanupPeerConnection, sendWs, stopLocalMedia]);

  const setRole = useCallback(
    (nextRole: StudioRole) => {
      if (nextRole === roleRef.current) return;
      sendWs({ type: 'session:end' });
      cleanupPeerConnection();
      stopLocalMedia();
      hostTokenRef.current = '';
      setPairingCode('');
      setExpiresAt(null);
      setPairRequest(null);
      setRemoteDeviceName('');
      setErrorMessage(null);
      setLastControlEvent(null);
      setRoleState(nextRole);
      roleRef.current = nextRole;
      setPhase('idle');
    },
    [cleanupPeerConnection, sendWs, stopLocalMedia]
  );

  const setDeviceName = useCallback((name: string) => {
    setDeviceNameState(name.slice(0, 32));
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    role,
    setRole,
    phase,
    wsConnected,
    hostDeviceKey,
    deviceName,
    setDeviceName,
    pairingCode,
    secondsRemaining,
    hostSource,
    setHostSource: setHostSourceState,
    pairRequest,
    remoteDeviceName,
    errorMessage,
    clearError,
    metrics,
    localStream,
    remoteStream,
    ripples,
    lastControlEvent,
    savedHosts,
    onlineHostKeys,
    trustedViewers,
    localVideoRef,
    remoteVideoRef,
    startHostSession,
    regenerateCode,
    connectWithKeys,
    reconnectSavedHost,
    deleteSavedHost,
    revokeTrustedViewer,
    approveRequest,
    rejectRequest,
    sendPointer,
    sendGesture,
    sendNav,
    endSession,
    canCaptureDisplay,
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
