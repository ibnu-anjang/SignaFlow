// ============================================================================
// SIGNAFLOW SHARED API & REALTIME CONTRACT (src/types/contracts.ts)
// Konstitusi bersama antara Developer A (Backend) & Developer B (Frontend).
// Perubahan pada file ini wajib disepakati bersama melalui Pull Request.
// ============================================================================

export type UserRole = 'ADMIN' | 'OPERATOR';
export type DeviceStatus = 'UNPAIRED' | 'ONLINE' | 'STALE' | 'OFFLINE';
export type MediaType = 'IMAGE' | 'VIDEO';
export type TransitionType = 'CUT' | 'CROSSFADE';
export type LogLevel = 'INFO' | 'WARN' | 'ERROR';
export type ScreenLayoutMode = string;
export type ScreenZone = string;
export type MediaFitMode = 'COVER' | 'CONTAIN' | 'FILL';
export type RemoteCommandType =
  | 'SYNC_MANIFEST'
  | 'RELOAD_PLAYER'
  | 'CLEAR_CACHE'
  | 'UNPAIR_DEVICE';

export const SCREEN_CANVAS_WIDTH = 1080;
export const SCREEN_CANVAS_HEIGHT = 1920;

export interface LayoutZoneDTO {
  id: string;
  layoutId: string;
  code: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  sortOrder: number;
  aspectRatioLabel: string;
}

export interface ScreenLayoutDTO {
  id: string;
  code: string;
  name: string;
  description: string | null;
  canvasWidth: number;
  canvasHeight: number;
  isSystem: boolean;
  zones: LayoutZoneDTO[];
  deviceCount?: number;
  updatedAt: string;
}

export interface UpsertLayoutZoneInput {
  id?: string;
  code: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  sortOrder?: number;
}

export interface UpsertScreenLayoutRequest {
  code?: string;
  name: string;
  description?: string | null;
  canvasWidth: number;
  canvasHeight: number;
  zones: UpsertLayoutZoneInput[];
}

export interface ZoneDimensionSpec {
  zone: ScreenZone;
  label: string;
  width: number;
  height: number;
  aspectRatioLabel: string;
}

export const LAYOUT_ZONE_SPECS: Record<string, ZoneDimensionSpec> = {
  FULL: { zone: 'FULL', label: 'Layar Penuh (9:16)', width: 1080, height: 1920, aspectRatioLabel: '9:16' },
  TOP: { zone: 'TOP', label: 'Zona Atas 1/3', width: 1080, height: 640, aspectRatioLabel: '27:16' },
  BOTTOM: { zone: 'BOTTOM', label: 'Zona Bawah 2/3', width: 1080, height: 1280, aspectRatioLabel: '27:32' },
  TOP_HALF: { zone: 'TOP_HALF', label: 'Zona Atas 50%', width: 1080, height: 960, aspectRatioLabel: '9:8' },
  BOTTOM_HALF: { zone: 'BOTTOM_HALF', label: 'Zona Bawah 50%', width: 1080, height: 960, aspectRatioLabel: '9:8' },
  MIDDLE: { zone: 'MIDDLE', label: 'Zona Tengah 1/3', width: 1080, height: 640, aspectRatioLabel: '27:16' },
  BOTTOM_THIRD: { zone: 'BOTTOM_THIRD', label: 'Zona Bawah 1/3', width: 1080, height: 640, aspectRatioLabel: '27:16' },
  MAIN_TOP: { zone: 'MAIN_TOP', label: 'Zona Utama Atas 2/3', width: 1080, height: 1280, aspectRatioLabel: '27:32' },
  BOTTOM_LEFT: { zone: 'BOTTOM_LEFT', label: 'Zona Bawah Kiri', width: 540, height: 640, aspectRatioLabel: '27:32' },
  BOTTOM_RIGHT: { zone: 'BOTTOM_RIGHT', label: 'Zona Bawah Kanan', width: 540, height: 640, aspectRatioLabel: '27:32' },
};

export interface ImageCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ListPaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface MediaInspectResponse {
  valid: boolean;
  type: MediaType;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  targetZoneId: string | null;
  targetZone: ScreenZone;
  targetWidth: number;
  targetHeight: number;
  recommendedCrop: ImageCropRect | null;
  warnings: string[];
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  serverTimestampMs: number;
}

export interface ApiError {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ----------------------------------------------------------------------------
// 1. AUTHENTICATION CONTRACTS
// ----------------------------------------------------------------------------
export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUserDTO {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

// ----------------------------------------------------------------------------
// 2. MEDIA & PLAYLIST CONTRACTS
// ----------------------------------------------------------------------------
export interface MediaAssetDTO {
  id: string;
  title: string;
  fileName: string;
  publicUrl: string;
  mimeType: string;
  type: MediaType;
  sizeBytes: number;
  checksumSha256: string;
  width: number;
  height: number;
  durationSeconds: number | null;
  targetZoneId: string | null;
  targetZone: ScreenZone;
  targetZoneLabel: string | null;
  fitMode: MediaFitMode;
  warnings?: string[];
  createdAt: string;
}

export interface PlaylistItemDTO {
  id: string;
  sortOrder: number;
  durationSeconds: number;
  transition: TransitionType;
  mediaAsset: MediaAssetDTO;
}

export interface PlaylistDTO {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  version: number;
  totalDurationSeconds: number;
  itemCount: number;
  items: PlaylistItemDTO[];
  createdBy?: { id: string; fullName: string; email: string } | null;
  createdAt?: string;
  usedInSchedules?: Array<{
    id: string;
    name: string;
    zoneId: string;
    zone: ScreenZone;
    startDate?: string;
    endDate?: string | null;
    startTime?: string;
    endTime?: string;
    isActive?: boolean;
    deviceName?: string | null;
  }>;
  usedAsFallbackByDevices?: Array<{ id: string; name: string }>;
  updatedAt: string;
}

export interface UpdateMediaRequest {
  title?: string;
  fitMode?: MediaFitMode;
  targetZoneId?: string | null;
  durationSeconds?: number | null;
}

export interface PlaylistPublishInput {
  scheduleName?: string;
  deviceId: string | null;
  zoneId: string;
  startDate?: string;
  endDate?: string | null;
  daysOfWeek?: number[];
  startTime?: string;
  endTime?: string;
  queueOrder?: number;
}

export interface UpsertPlaylistRequest {
  name: string;
  description?: string | null;
  isActive?: boolean;
  items: Array<{
    mediaAssetId: string;
    sortOrder: number;
    durationSeconds: number;
    transition: TransitionType;
  }>;
  publish?: PlaylistPublishInput;
}

// ----------------------------------------------------------------------------
// 3. DAY-PARTING SCHEDULE & GREEN SPEED GOLF CONTRACTS
// ----------------------------------------------------------------------------
export interface ScheduleDTO {
  id: string;
  name: string;
  playlistId: string;
  playlistName: string;
  deviceId: string | null; // null = Berlaku untuk semua perangkat
  deviceName: string | null;
  zoneId: string;
  zone: ScreenZone;
  zoneLabel: string;
  layoutId: string;
  layoutName: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string | null; // "YYYY-MM-DD" | null
  daysOfWeek: number[]; // [0..6], 0 = Minggu .. 6 = Sabtu
  startTime: string; // "HH:mm" (00:00 - 23:59)
  endTime: string; // "HH:mm" (00:01 - 24:00)
  queueOrder: number; // Urutan antri 1, 2, 3... (terkecil tayang lebih dulu)
  priority: number; // 1..100 (legacy / tie-breaker)
  isActive: boolean;
  updatedAt: string;
}

export interface UpsertScheduleRequest {
  name: string;
  playlistId: string;
  deviceId: string | null;
  zoneId?: string;
  zone?: ScreenZone;
  startDate: string;
  endDate: string | null;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  queueOrder?: number;
  priority?: number;
  isActive: boolean;
}

export interface GreenSpeedNoticeDTO {
  id: string;
  title: string;
  speedText: string;
  notes: string | null;
  measuredAt: string;
  deviceId: string | null;
  deviceName: string | null;
  startDate: string;
  endDate: string | null;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  queueOrder: number;
  priority: number;
  isActive: boolean;
  updatedAt: string;
}

export interface UpsertGreenSpeedRequest {
  title: string;
  speedText: string;
  notes?: string | null;
  measuredAt: string;
  deviceId: string | null;
  startDate: string;
  endDate: string | null;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  queueOrder?: number;
  priority?: number;
  isActive: boolean;
}

// ----------------------------------------------------------------------------
// 4. DEVICE MANAGEMENT & 6-DIGIT PAIRING CONTRACTS
// ----------------------------------------------------------------------------
export interface DeviceSummaryDTO {
  id: string;
  deviceKey: string;
  name: string;
  location: string | null;
  status: DeviceStatus;
  layoutId: string | null;
  layoutName: string | null;
  layoutMode: ScreenLayoutMode;
  canvasWidth: number;
  canvasHeight: number;
  fallbackPlaylistId: string | null;
  fallbackPlaylistName: string | null;
  currentManifestHash: string | null;
  currentPlaylistId: string | null;
  currentPlaylistName: string | null;
  currentMediaId: string | null;
  currentMediaTitle: string | null;
  syncProgress: number;
  freeStorageMb: number | null;
  tickerText?: string | null;
  tickerEnabled?: boolean;
  showClock?: boolean;
  lastHeartbeatAt: string | null;
  pairedAt: string | null;
}

export interface PairingRequestPayload {
  deviceKey: string;
}

export interface PairingRequestResponse {
  deviceId: string;
  pairingCode: string;
  expiresAtIso: string;
  pollIntervalMs: number;
}

export interface PairingStatusResponse {
  paired: boolean;
  pairingCode: string | null;
  deviceToken?: string;
  device?: {
    id: string;
    name: string;
    location: string | null;
  };
}

export interface ClaimPairingCodeRequest {
  pairingCode: string;
  name: string;
  location?: string;
  layoutId?: string;
  layoutMode?: ScreenLayoutMode;
  fallbackPlaylistId?: string | null;
}

export interface UpdateDeviceRequest {
  name?: string;
  location?: string | null;
  layoutId?: string;
  layoutMode?: ScreenLayoutMode;
  fallbackPlaylistId?: string | null;
  tickerText?: string | null;
  tickerEnabled?: boolean;
  showClock?: boolean;
}

export interface DispatchDeviceCommandRequest {
  command: RemoteCommandType;
}

// ----------------------------------------------------------------------------
// 5. KIOSK RUNTIME MANIFEST, HEARTBEAT & TELEMETRY LOGS
// ----------------------------------------------------------------------------
export interface DeviceManifestDTO {
  deviceId: string;
  deviceName: string;
  layoutMode: ScreenLayoutMode;
  layout: ScreenLayoutDTO;
  manifestHash: string;
  generatedAtIso: string;
  serverTimestampMs: number;
  timezone: string;
  fallbackPlaylist: PlaylistDTO | null;
  schedules: Array<{
    id: string;
    name: string;
    zoneId: string;
    zone: ScreenZone;
    startDate: string;
    endDate: string | null;
    daysOfWeek: number[];
    startTime: string;
    endTime: string;
    queueOrder: number;
    priority: number;
    playlist: PlaylistDTO;
  }>;
  greenSpeeds: Array<{
    id: string;
    title: string;
    speedText: string;
    notes: string | null;
    measuredAt: string;
    startDate: string;
    endDate: string | null;
    daysOfWeek: number[];
    startTime: string;
    endTime: string;
    queueOrder: number;
    priority: number;
  }>;
  ticker: {
    enabled: boolean;
    text: string | null;
    showClock: boolean;
  };
  requiredAssets: MediaAssetDTO[];
}

export interface HeartbeatRequest {
  currentManifestHash: string | null;
  currentPlaylistId: string | null;
  currentMediaId: string | null;
  syncProgress: number;
  freeStorageMb: number | null;
  uptimeSeconds: number;
}

export interface HeartbeatResponse {
  serverTimestampMs: number;
  latestManifestHash: string;
  syncRequired: boolean;
  pendingCommand: RemoteCommandType | null;
}

export interface DeviceLogCreateItem {
  level: LogLevel;
  eventType: string;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface DeviceLogDTO {
  id: string;
  deviceId: string | null;
  source?: string;
  actorEmail?: string | null;
  level: LogLevel;
  eventType: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

// ----------------------------------------------------------------------------
// 6. SERVER-SENT EVENTS (SSE) STREAM SCHEMA (/api/v1/device/stream)
// ----------------------------------------------------------------------------
export type KioskSSEEvent =
  | {
      type: 'CONNECTED';
      deviceId: string;
      serverTimestampMs: number;
    }
  | {
      type: 'PING';
      serverTimestampMs: number;
    }
  | {
      type: 'MANIFEST_UPDATED';
      latestManifestHash: string;
      serverTimestampMs: number;
    }
  | {
      type: 'REMOTE_COMMAND';
      command: RemoteCommandType;
      issuedAtMs: number;
    };
