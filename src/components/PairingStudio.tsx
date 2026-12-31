import { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  Circle,
  Copy,
  KeyRound,
  Link2,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { SCREEN_WALLPAPER_PATH } from '../data/androidBlueprint';
import { normalizeDeviceKeyInput, useMirrorSession } from '../hooks/useMirrorSession';
import { HostSourceMode } from '../types/mirror';

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function splitCode(code: string): string[] {
  if (code.length !== 6) return ['—', '—', '—', '—', '—', '—'];
  return code.split('');
}

function formatRelative(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

interface PairingStudioProps {
  session: ReturnType<typeof useMirrorSession>;
}

export function PairingStudio({ session }: PairingStudioProps) {
  const {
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
    setHostSource,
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
    sendGesture,
    sendNav,
    endSession,
    canCaptureDisplay,
  } = session;

  const [viewerDeviceKey, setViewerDeviceKey] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return normalizeDeviceKeyInput(new URLSearchParams(window.location.search).get('key') ?? '');
  });

  const [otpDigits, setOtpDigits] = useState<string[]>(() => {
    if (typeof window === 'undefined') return ['', '', '', '', '', ''];
    const code = (new URLSearchParams(window.location.search).get('code') ?? '')
      .replace(/\D/g, '')
      .slice(0, 6);
    if (code.length === 6) return code.split('');
    return ['', '', '', '', '', ''];
  });

  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [paused, setPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [snapshotSaved, setSnapshotSaved] = useState(false);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const viewportStageRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const activeCode = pairingCode.length === 6;
  const fullOtp = otpDigits.join('');
  const keyValid = /^ML-\d{3}-\d{3}$/.test(viewerDeviceKey);

  const copyText = async (value: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
      window.setTimeout(() => setter(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const handleCopyLink = () => {
    if (!activeCode) return;
    const shareUrl = `${window.location.origin}/?role=viewer&key=${encodeURIComponent(
      hostDeviceKey
    )}&code=${pairingCode}`;
    copyText(shareUrl, setCopiedLink);
  };

  const handleOtpChange = (index: number, rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '');
    if (!digits) {
      setOtpDigits((prev) => prev.map((d, i) => (i === index ? '' : d)));
      return;
    }
    if (digits.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < digits.length && index + i < 6; i++) {
        next[index + i] = digits[i];
      }
      setOtpDigits(next);
      otpRefs.current[Math.min(5, index + digits.length)]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = digits;
    setOtpDigits(next);
    if (index < 5) otpRefs.current[index + 1]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'Enter' && keyValid && fullOtp.length === 6) {
      connectWithKeys(viewerDeviceKey, fullOtp);
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setOtpDigits(next);
    otpRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const handleTogglePause = () => {
    const video = remoteVideoRef.current;
    if (!video) return;
    if (paused) {
      video.play().catch(() => undefined);
      setPaused(false);
    } else {
      video.pause();
      setPaused(true);
    }
  };

  const handleSnapshot = () => {
    const video = role === 'viewer' ? remoteVideoRef.current : localVideoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `mirrorlink-capture-${Date.now()}.png`;
    link.click();
    setSnapshotSaved(true);
    window.setTimeout(() => setSnapshotSaved(false), 1800);
  };

  const handleToggleFullscreen = () => {
    const el = viewportStageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => undefined);
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => undefined);
    }
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || phase !== 'streaming') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dragStartRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || phase !== 'streaming' || !dragStartRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      dragStartRef.current = null;
      return;
    }
    const endX = (e.clientX - rect.left) / rect.width;
    const endY = (e.clientY - rect.top) / rect.height;
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const dist = Math.hypot(endX - start.x, endY - start.y);
    if (dist > 0.045) {
      sendGesture('swipe', start.x, start.y, endX, endY);
    } else {
      sendGesture('tap', endX, endY, endX, endY);
    }
  };

  const handleSourceSelect = (mode: HostSourceMode) => {
    setHostSource(mode);
    if (phase === 'code_ready' || phase === 'streaming' || phase === 'approval_needed') {
      startHostSession(mode);
    }
  };

  const statusLabel = (() => {
    if (phase === 'streaming') return 'Live stream active';
    if (phase === 'negotiating') return 'Connecting direct WebRTC link';
    if (phase === 'approval_needed') return 'Approval requested';
    if (phase === 'waiting_approval') return 'Waiting for host consent';
    if (phase === 'code_ready') return 'Online · Ready to pair';
    if (phase === 'connecting_ws') return 'Connecting signaling channel';
    if (phase === 'error') return 'Attention required';
    if (phase === 'ended') return 'Session ended';
    return wsConnected ? 'Signaling ready' : 'Reconnecting signaling';
  })();

  const isLiveDot =
    wsConnected && (phase === 'streaming' || phase === 'code_ready' || phase === 'negotiating');

  const progressRatio = activeCode ? Math.max(0, Math.min(1, secondsRemaining / 300)) : 0;
  const ringCircumference = 2 * Math.PI * 10;
  const ringOffset = ringCircumference * (1 - progressRatio);

  return (
    <section id="live-pair" className="scroll-mt-20 py-16 md:py-24 bg-canvas">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-sm font-medium text-accent mb-2">01. Live Pairing Workbench</p>
            <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-[-0.025em] text-ink text-balance">
              Pair once, control live, revoke anytime.
            </h2>
            <p className="mt-3 text-ink-secondary max-w-2xl text-base leading-relaxed">
              Every host phone gets a permanent <strong className="text-ink font-semibold">Device Key</strong> and a rotating <strong className="text-ink font-semibold">One-Time Code</strong>. Approved devices save automatically for instant reconnection.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose device role"
            className="inline-flex items-center gap-1 p-1.5 bg-hardware rounded-2xl shrink-0 self-start md:self-auto shadow-lg shadow-ink/10"
          >
            <button
              role="tab"
              aria-selected={role === 'host'}
              type="button"
              onClick={() => setRole('host')}
              className={`px-4 py-2.5 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                role === 'host'
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              Share This Screen
            </button>
            <button
              role="tab"
              aria-selected={role === 'viewer'}
              type="button"
              onClick={() => setRole('viewer')}
              className={`px-4 py-2.5 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                role === 'viewer'
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Monitor className="w-4 h-4" />
              Connect to Device
            </button>
          </div>
        </div>

        {/* Main Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Control Console */}
          <div className="lg:col-span-5 bg-surface border border-hairline rounded-3xl p-6 md:p-7 flex flex-col justify-between gap-7 shadow-[0_20px_50px_-28px_rgba(15,17,20,0.22)]">
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-hairline">
                <div className="flex items-center gap-2.5 text-sm">
                  {isLiveDot && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full ${
                        phase === 'streaming' ? 'bg-signal-live' : 'bg-accent'
                      }`}
                    />
                  )}
                  <span className="font-semibold text-ink">{statusLabel}</span>
                </div>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  {role === 'host' ? 'Host Console' : 'Viewer Console'}
                </span>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-accent/8 border border-accent/30 text-sm text-ink"
                >
                  <p className="leading-relaxed">{errorMessage}</p>
                  <button
                    type="button"
                    onClick={clearError}
                    aria-label="Dismiss error"
                    className="p-1 text-ink-secondary hover:text-ink shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {role === 'host' ? (
                <div className="flex flex-col gap-6">
                  {/* Host Identity Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-7">
                      <label htmlFor="host-device-name" className="block text-xs font-medium text-ink-muted mb-1.5">
                        Device label
                      </label>
                      <input
                        id="host-device-name"
                        type="text"
                        value={deviceName}
                        onChange={(e) => setDeviceName(e.target.value)}
                        placeholder="My Pixel Phone"
                        className="w-full h-11 px-3.5 rounded-xl border border-hairline bg-canvas text-sm font-medium text-ink focus:bg-surface focus:border-accent transition-colors"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <span className="block text-xs font-medium text-ink-muted mb-1.5">
                        Permanent Key
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(hostDeviceKey, setCopiedKey)}
                        className="w-full h-11 px-3 rounded-xl border border-hairline bg-surface-muted hover:bg-ink hover:text-white transition-colors flex items-center justify-between gap-2 font-mono text-sm font-semibold text-ink tabular-nums cursor-pointer group"
                      >
                        <span className="truncate">{hostDeviceKey}</span>
                        {copiedKey ? (
                          <Check className="w-3.5 h-3.5 text-signal-live shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-ink-muted group-hover:text-white/80 shrink-0" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Capture Source Switcher */}
                  <div>
                    <p className="text-xs font-medium text-ink-muted mb-2">Capture source</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleSourceSelect('demo')}
                        className={`text-left px-4 py-3.5 rounded-2xl border transition-all cursor-pointer ${
                          hostSource === 'demo'
                            ? 'border-ink bg-hardware text-white shadow-md shadow-ink/15'
                            : 'border-hairline bg-canvas text-ink hover:border-ink/30'
                        }`}
                      >
                        <div className="text-sm font-semibold">Test Android Display</div>
                        <div
                          className={`text-xs mt-0.5 ${
                            hostSource === 'demo' ? 'text-white/65' : 'text-ink-muted'
                          }`}
                        >
                          Works on every phone
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSourceSelect('screen')}
                        disabled={!canCaptureDisplay}
                        className={`text-left px-4 py-3.5 rounded-2xl border transition-all ${
                          !canCaptureDisplay
                            ? 'opacity-50 cursor-not-allowed border-hairline bg-canvas text-ink-muted'
                            : hostSource === 'screen'
                            ? 'border-ink bg-hardware text-white shadow-md shadow-ink/15 cursor-pointer'
                            : 'border-hairline bg-canvas text-ink hover:border-ink/30 cursor-pointer'
                        }`}
                      >
                        <div className="text-sm font-semibold">Your Real Screen</div>
                        <div
                          className={`text-xs mt-0.5 ${
                            hostSource === 'screen' ? 'text-white/65' : 'text-ink-muted'
                          }`}
                        >
                          {canCaptureDisplay ? 'Uses OS dialog' : 'Desktop only'}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Tactile Keycap One-Time Pairing Code Module */}
                  <div className="relative rounded-2xl bg-hardware text-white p-5 border border-white/10 overflow-hidden hardware-dot-grid">
                    <div className="relative flex items-center justify-between gap-4 mb-4">
                      <span className="text-xs font-medium text-white/80">
                        One-time session code
                      </span>
                      {activeCode && (
                        <div className="flex items-center gap-2 font-mono text-xs text-white/80 tabular-nums">
                          <svg width="24" height="24" viewBox="0 0 24 24" className="-rotate-90" aria-hidden="true">
                            <circle
                              cx="12"
                              cy="12"
                              r="10"
                              fill="none"
                              stroke="rgba(255,255,255,0.14)"
                              strokeWidth="2.5"
                            />
                            <circle
                              cx="12"
                              cy="12"
                              r="10"
                              fill="none"
                              stroke="#E8491B"
                              strokeWidth="2.5"
                              strokeDasharray={ringCircumference}
                              strokeDashoffset={ringOffset}
                              strokeLinecap="round"
                            />
                          </svg>
                          <span>{formatTimer(secondsRemaining)}</span>
                        </div>
                      )}
                    </div>

                    <div className="relative grid grid-cols-6 gap-2 w-full mb-5" aria-label="6-digit one-time pairing code">
                      {splitCode(pairingCode).map((digit, idx) => (
                        <div
                          key={idx}
                          className={`h-14 rounded-xl flex items-center justify-center font-mono text-2xl font-semibold tabular-nums border transition-all ${
                            activeCode
                              ? 'bg-hardware-raised border-white/16 text-white keycap-bevel'
                              : 'bg-white/4 border-white/8 text-white/25'
                          } ${idx === 2 ? 'mr-1' : ''}`}
                        >
                          {digit}
                        </div>
                      ))}
                    </div>

                    <div className="relative flex flex-wrap items-center gap-2">
                      {!activeCode ? (
                        <button
                          type="button"
                          onClick={() => startHostSession()}
                          className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover transition-all cursor-pointer whitespace-nowrap active:scale-[0.98]"
                        >
                          Go Online & Generate Code
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => copyText(pairingCode, setCopiedCode)}
                            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-white text-ink text-xs font-semibold hover:bg-white/90 transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedCode ? 'Copied' : 'Copy Code'}
                          </button>
                          <button
                            type="button"
                            onClick={handleCopyLink}
                            className="min-h-[42px] px-3.5 rounded-xl bg-white/12 text-white text-xs font-medium hover:bg-white/20 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                          >
                            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                            {copiedLink ? 'Copied' : 'Copy Link'}
                          </button>
                          <button
                            type="button"
                            onClick={regenerateCode}
                            aria-label="Rotate one-time code"
                            title="Rotate one-time code"
                            className="min-h-[42px] px-3 rounded-xl bg-white/12 text-white hover:bg-white/20 transition-colors cursor-pointer flex items-center justify-center"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={endSession}
                            className="min-h-[42px] px-3 rounded-xl bg-white/12 text-white/90 text-xs font-medium hover:bg-accent transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Square className="w-3 h-3" />
                            Stop
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Dual-Consent Approval Prompt */}
                  {pairRequest && phase === 'approval_needed' && (
                    <div className="rounded-2xl border border-accent bg-accent/7 p-5 flex flex-col gap-4">
                      <div className="flex items-start gap-3">
                        <ShieldCheck className="w-5 h-5 text-accent mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {pairRequest.viewerDeviceName} wants to access this device
                          </p>
                          <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                            Approving saves this viewer under <strong className="text-ink font-medium">Trusted Viewers</strong> so it can reconnect without a new code until revoked.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={approveRequest}
                          className="flex-1 min-h-[44px] rounded-xl bg-signal-live text-white text-sm font-semibold hover:opacity-92 transition-opacity cursor-pointer"
                        >
                          Allow & Save Device
                        </button>
                        <button
                          type="button"
                          onClick={rejectRequest}
                          className="min-h-[44px] px-5 rounded-xl border border-hairline bg-surface text-ink text-sm font-medium hover:bg-surface-muted transition-colors cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Trusted Viewers */}
                  <div className="pt-5 border-t border-hairline">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-ink">
                        Trusted Viewers ({trustedViewers.length})
                      </span>
                      <span className="text-xs text-ink-muted">Revocable anytime</span>
                    </div>

                    {trustedViewers.length === 0 ? (
                      <p className="text-xs text-ink-muted leading-relaxed">
                        Once you approve a device, it appears here with one-tap access revocation.
                      </p>
                    ) : (
                      <ul className="divide-y divide-hairline border border-hairline rounded-2xl overflow-hidden bg-canvas/50">
                        {trustedViewers.map((viewer) => (
                          <li
                            key={viewer.tokenId}
                            className="flex items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-surface border border-hairline flex items-center justify-center text-ink-secondary shrink-0">
                                <Monitor className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-ink truncate">
                                  {viewer.deviceName}
                                </div>
                                <div className="text-xs text-ink-muted font-mono tabular-nums">
                                  Seen {formatRelative(viewer.lastConnectedAt)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => revokeTrustedViewer(viewer.tokenId)}
                              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-accent hover:bg-accent/10 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Revoke
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  {/* Saved Devices */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-ink">
                        Saved Devices ({savedHosts.length})
                      </span>
                      <span className="text-xs text-ink-muted">Instant reconnect</span>
                    </div>

                    {savedHosts.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-hairline bg-canvas/50 px-4 py-4 text-xs text-ink-muted leading-relaxed">
                        Connect once below using the host&apos;s <strong className="text-ink font-medium">Device Key</strong> and <strong className="text-ink font-medium">One-Time Code</strong>. Approved devices save here automatically.
                      </div>
                    ) : (
                      <ul className="divide-y divide-hairline border border-hairline rounded-2xl overflow-hidden bg-canvas/50">
                        {savedHosts.map((host) => {
                          const isOnline = onlineHostKeys.includes(host.deviceKey);
                          return (
                            <li
                              key={host.deviceKey}
                              className="flex items-center justify-between gap-3 px-4 py-3.5"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-hardware text-white flex items-center justify-center shrink-0">
                                  <Smartphone className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    {isOnline && (
                                      <span
                                        aria-hidden="true"
                                        className="w-2 h-2 rounded-full bg-signal-live shrink-0"
                                      />
                                    )}
                                    <span className="text-sm font-semibold text-ink truncate">
                                      {host.deviceName}
                                    </span>
                                  </div>
                                  <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                                    {host.deviceKey} · {isOnline ? 'Online' : 'Offline'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => reconnectSavedHost(host)}
                                  className="min-h-[36px] px-3.5 rounded-lg bg-hardware text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Connect
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteSavedHost(host.deviceKey)}
                                  aria-label={`Delete saved device ${host.deviceName}`}
                                  title="Delete saved device"
                                  className="min-h-[36px] min-w-[36px] rounded-lg text-ink-muted hover:text-accent hover:bg-accent/10 transition-colors flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* Two-Key First-Time Pairing */}
                  <div className="pt-5 border-t border-hairline flex flex-col gap-4">
                    <div>
                      <p className="text-sm font-semibold text-ink">Pair a new device</p>
                      <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                        Keep <strong className="text-ink font-medium">Share This Screen</strong> open on the other phone at the exact same URL.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="viewer-device-key" className="block text-xs font-medium text-ink-muted mb-1.5">
                        1. Host Device Key
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="viewer-device-key"
                          type="text"
                          value={viewerDeviceKey}
                          onChange={(e) => setViewerDeviceKey(normalizeDeviceKeyInput(e.target.value))}
                          placeholder="ML-482-915"
                          className="w-full h-12 pl-10 pr-4 rounded-xl border border-hairline bg-canvas font-mono text-base font-semibold tracking-wider text-ink placeholder:text-ink-muted/60 focus:bg-surface focus:border-accent transition-colors uppercase"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-ink-muted mb-1.5">
                        2. One-Time Pairing Code (6 digits)
                      </span>
                      <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit one-time pairing code input">
                        {otpDigits.map((digit, index) => (
                          <input
                            key={index}
                            ref={(el) => {
                              otpRefs.current[index] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={digit}
                            onChange={(e) => handleOtpChange(index, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(index, e)}
                            onPaste={handleOtpPaste}
                            aria-label={`Digit ${index + 1}`}
                            className={`h-13 w-full rounded-xl border border-hairline bg-canvas text-center font-mono text-xl font-semibold text-ink tabular-nums focus:bg-surface focus:border-accent transition-colors ${
                              index === 2 ? 'mr-1' : ''
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={
                          !keyValid ||
                          fullOtp.length !== 6 ||
                          phase === 'waiting_approval' ||
                          phase === 'negotiating'
                        }
                        onClick={() => connectWithKeys(viewerDeviceKey, fullOtp)}
                        className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer active:scale-[0.98]"
                      >
                        {phase === 'waiting_approval'
                          ? 'Waiting for Host Approval...'
                          : phase === 'negotiating'
                          ? 'Connecting Stream...'
                          : 'Pair & Save Device'}
                      </button>
                      {(phase === 'streaming' || phase === 'waiting_approval' || phase === 'negotiating') && (
                        <button
                          type="button"
                          onClick={endSession}
                          className="min-h-[46px] px-4 py-2.5 rounded-xl border border-hairline bg-surface text-ink text-sm font-medium hover:bg-surface-muted transition-colors cursor-pointer"
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-hairline flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-ink-muted font-mono tabular-nums">
              <span>{remoteDeviceName ? `Peer: ${remoteDeviceName}` : 'No peer connected'}</span>
              <span>
                {phase === 'streaming'
                  ? `${metrics.resolution} · ${metrics.fps !== null ? `${metrics.fps} fps` : 'live'} · ${
                      metrics.rttMs !== null ? `${metrics.rttMs} ms` : metrics.transport
                    }`
                  : 'WebRTC · STUN Ready'}
              </span>
            </div>
          </div>

          {/* Right Dark Obsidian Hardware Cockpit Stage */}
          <div
            ref={viewportStageRef}
            className="lg:col-span-7 relative rounded-3xl bg-hardware border border-hardware-line text-white p-6 md:p-10 flex flex-col items-center justify-between gap-6 overflow-hidden hardware-dot-grid obsidian-glow shadow-[0_30px_65px_-28px_rgba(0,0,0,0.65)]"
          >
            {/* Precision studio corner crosshairs */}
            <span aria-hidden="true" className="pointer-events-none absolute top-4 left-4 w-3.5 h-3.5 border-t border-l border-white/20" />
            <span aria-hidden="true" className="pointer-events-none absolute top-4 right-4 w-3.5 h-3.5 border-t border-r border-white/20" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-4 left-4 w-3.5 h-3.5 border-b border-l border-white/20" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-4 right-4 w-3.5 h-3.5 border-b border-r border-white/20" />

            <div className="relative w-full flex items-center justify-between gap-4 text-xs text-white/70">
              <span className="font-medium text-white">
                {role === 'host' ? 'Host preview monitor' : 'Remote device viewport'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLandscape((v) => !v)}
                  title="Toggle orientation"
                  aria-label="Toggle orientation"
                  className="min-h-[36px] px-2.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{landscape ? 'Portrait' : 'Landscape'}</span>
                </button>
                {role === 'viewer' && phase === 'streaming' && (
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    aria-label={paused ? 'Resume stream' : 'Pause stream'}
                    className="min-h-[36px] px-2.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSnapshot}
                  disabled={!localStream && !remoteStream}
                  aria-label="Save screenshot"
                  className="min-h-[36px] px-2.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {snapshotSaved ? <Check className="w-3.5 h-3.5 text-signal-live" /> : <Camera className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{snapshotSaved ? 'Saved' : 'Snapshot'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="min-h-[36px] px-2.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Machined Titanium-Edge Android Chassis */}
            <div className="relative my-1">
              {/* Physical side volume & power buttons */}
              {!landscape && (
                <>
                  <span aria-hidden="true" className="absolute -right-[7px] top-[96px] w-[4px] h-12 rounded-r bg-[#2B3038]" />
                  <span aria-hidden="true" className="absolute -right-[7px] top-[160px] w-[4px] h-8 rounded-r bg-accent/80" />
                </>
              )}

              <div
                className={`relative bg-[#0B0C0E] rounded-[42px] p-2.5 phone-chassis transition-transform duration-300 ${
                  landscape
                    ? 'w-full max-w-[560px] aspect-[19/9]'
                    : 'w-[272px] sm:w-[300px] aspect-[9/19]'
                }`}
              >
                {/* Earpiece slit + punch-hole camera */}
                <div
                  aria-hidden="true"
                  className={`absolute z-20 rounded-full bg-black ring-1 ring-white/15 ${
                    landscape
                      ? 'left-5 top-1/2 -translate-y-1/2 w-2.5 h-2.5'
                      : 'top-4 left-1/2 -translate-x-1/2 w-2.5 h-2.5'
                  }`}
                />
                {!landscape && (
                  <span
                    aria-hidden="true"
                    className="absolute z-20 top-[5px] left-1/2 -translate-x-1/2 w-12 h-[3px] rounded-full bg-white/15"
                  />
                )}

                {/* Display Glass */}
                <div
                  onPointerDown={handleSurfacePointerDown}
                  onPointerUp={handleSurfacePointerUp}
                  className={`relative w-full h-full rounded-[32px] overflow-hidden bg-hardware-elevated select-none touch-none ${
                    role === 'viewer' && phase === 'streaming' ? 'cursor-crosshair' : ''
                  }`}
                >
                  {role === 'host' && (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full object-cover ${localStream ? 'block' : 'hidden'}`}
                    />
                  )}

                  {role === 'viewer' && (
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      className={`w-full h-full object-cover ${remoteStream ? 'block' : 'hidden'}`}
                    />
                  )}

                  {((role === 'host' && !localStream) || (role === 'viewer' && !remoteStream)) && (
                    <div className="relative w-full h-full">
                      <img
                        src={SCREEN_WALLPAPER_PATH}
                        alt="Android device screen standby backdrop"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/42 to-black/30 flex flex-col justify-between p-6 text-white">
                        <div className="flex items-center justify-between text-[11px] font-mono text-white/80 pt-3">
                          <span>{role === 'host' ? hostDeviceKey : 'Viewer Ready'}</span>
                          <span>API 35</span>
                        </div>

                        <div>
                          <p className="font-display text-2xl font-semibold leading-tight text-balance">
                            {role === 'host'
                              ? 'Ready to share this device'
                              : 'Select a saved device or pair'}
                          </p>
                          <p className="text-xs text-white/75 mt-2.5 leading-relaxed">
                            {role === 'host'
                              ? 'Tap Go Online & Generate Code to activate your Device Key and one-time code.'
                              : 'Enter both keys once to save the device for instant future access.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Subtle diagonal screen glass sheen */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/7 via-transparent to-transparent"
                  />

                  {ripples.map((ripple) => (
                    <span
                      key={ripple.id}
                      style={{ left: `${ripple.x * 100}%`, top: `${ripple.y * 100}%` }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 border-accent bg-accent/25 animate-ping"
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Tactile Floating Remote Android Navigation Bar */}
            {role === 'viewer' && phase === 'streaming' && (
              <div
                aria-label="Remote Android navigation controls"
                className="relative flex items-center gap-1.5 bg-hardware-raised/95 backdrop-blur-md text-white p-1.5 rounded-2xl border border-white/14 keycap-bevel"
              >
                <button
                  type="button"
                  onClick={() => sendNav('back')}
                  className="min-h-[40px] px-4 rounded-xl hover:bg-white/12 active:scale-95 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => sendNav('home')}
                  className="min-h-[40px] px-4 rounded-xl hover:bg-white/12 active:scale-95 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Circle className="w-3.5 h-3.5" />
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => sendNav('recents')}
                  className="min-h-[40px] px-4 rounded-xl hover:bg-white/12 active:scale-95 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  Recents
                </button>
              </div>
            )}

            <div className="relative w-full flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
              <span>
                {lastControlEvent
                  ? lastControlEvent
                  : role === 'viewer' && phase === 'streaming'
                  ? 'Tap, drag to swipe, or use Back / Home / Recents to control the host.'
                  : 'Permanent Device Key · One-Time Code · Revocable Saved Trust'}
              </span>
              <span className="font-mono tabular-nums text-white/75">{metrics.codec}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
