export type ScreenId =
  | 'home'
  | 'studio'
  | 'upload-face'
  | 'upload-video'
  | 'target-face'
  | 'processing'
  | 'compare'
  | 'export'
  | 'settings'
  | 'licenses';

export interface UploadedFace {
  id: string;
  originalName: string;
  sizeBytes: number;
  expiresAt: number;
  previewUrl: string;
  metadata: {
    width: number;
    height: number;
    format: string;
  };
}

export interface UploadedVideo {
  id: string;
  originalName: string;
  sizeBytes: number;
  expiresAt: number;
  previewUrl: string;
  keyframes: string[];
  metadata: {
    width: number;
    height: number;
    fps: number;
    durationSeconds: number;
    estimatedFrames: number;
    videoCodec: string;
    hasAudio: boolean;
    audioCodec: string | null;
    aspectRatio: string;
    container: string;
  };
}

export interface DetectedFace {
  index: number;
  bbox: [number, number, number, number]; // normalized [x, y, w, h]
  bbox_px: [number, number, number, number];
  confidence: number;
  landmarks: [number, number][];
  yaw_estimate: number;
  thumbnail_b64?: string | null;
}

export interface ModelProviderInfo {
  id: string;
  name: string;
  role: string;
  code_license: string;
  weights_license: string;
  commercial_allowed: boolean;
  requires_user_weights: boolean;
  weights_present?: boolean;
  source_url: string;
  notes: string;
}

export interface BackendHealth {
  configured: boolean;
  connected: boolean;
  message?: string;
  statusCode?: number;
  gpu_accelerated?: boolean;
  execution_providers?: string[];
  detector?: string;
  ffmpeg_available?: boolean;
  models?: ModelProviderInfo[];
}

export interface BackendConfig {
  backendUrl: string;
  hasApiKey: boolean;
  gpuHourlyRateUsd: number;
  ttlMinutes: number;
  autoDeleteLocalUploads: boolean;
  allowLocalInference: boolean;
}

export interface SystemCapabilities {
  ffmpegAvailable: boolean;
  ffmpegVersion: string;
  maxUploadMb: number;
  ttlMinutes: number;
  allowLocalInference: boolean;
  activeTempFiles: number;
  backendConfigured: boolean;
}

export interface SwapJobSettings {
  resolution: '720p' | '1080p' | 'original';
  preserveAudio: boolean;
  temporalSmoothing: number;
  colorTransfer: boolean;
  aiDisclosure: boolean;
  modelProvider: 'custom_onnx' | 'insightface_inswapper';
  allowNonCommercialModel: boolean;
  consentConfirmed: boolean;
  authorizationType: string;
}

export interface JobStatus {
  job_id: string;
  status: 'queued' | 'processing' | 'encoding' | 'completed' | 'failed' | 'cancelled';
  stage: string;
  progress_percent: number;
  frames_processed: number;
  total_frames: number;
  fps_rate: number;
  eta_seconds: number | null;
  elapsed_seconds: number;
  estimated_cost_usd: number;
  error?: string | null;
}
