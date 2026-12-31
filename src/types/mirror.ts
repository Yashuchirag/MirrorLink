export type StudioRole = 'host' | 'viewer';

export type HostSourceMode = 'demo' | 'screen';

export type ConnectionPhase =
  | 'idle'
  | 'connecting_ws'
  | 'code_ready'
  | 'waiting_approval'
  | 'approval_needed'
  | 'negotiating'
  | 'streaming'
  | 'error'
  | 'ended';

export interface PairRequest {
  code: string;
  viewerDeviceName: string;
  requestedAt: number;
}

export interface StreamMetrics {
  resolution: string;
  fps: number | null;
  rttMs: number | null;
  codec: string;
  transport: 'Direct P2P' | 'Relayed' | 'Negotiating';
}

export interface PointerRipple {
  id: number;
  x: number;
  y: number;
  at: number;
}

export type SystemNavAction = 'back' | 'home' | 'recents';

export interface RemoteGesture {
  id: number;
  kind: 'tap' | 'swipe';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  at: number;
}

export interface SideloadStep {
  step: string;
  title: string;
  description: string;
  tip: string;
}

export interface SavedHostDevice {
  deviceKey: string;
  deviceName: string;
  trustToken: string;
  tokenId: string;
  lastConnectedAt: number;
}

export interface TrustedViewerDevice {
  tokenId: string;
  tokenHash: string;
  deviceName: string;
  pairedAt: number;
  lastConnectedAt: number;
}

export type PermissionCategory =
  | 'all'
  | 'capture'
  | 'service'
  | 'network'
  | 'optional';

export interface AndroidPermissionItem {
  id: string;
  name: string;
  manifestKey: string;
  category: Exclude<PermissionCategory, 'all'>;
  apiLevel: string;
  required: boolean;
  summary: string;
  whyNeeded: string;
  userPrompt: string;
  storeNote: string;
}

export interface ArchitectureStage {
  id: string;
  step: string;
  title: string;
  shortLabel: string;
  layer: string;
  summary: string;
  androidApis: string[];
  securityNote: string;
  latencyBudget: string;
}

export interface CodeBlueprintFile {
  id: string;
  label: string;
  language: string;
  description: string;
  code: string;
}

export interface ProductionEssential {
  number: string;
  title: string;
  summary: string;
  detail: string;
  recommendation: string;
}
