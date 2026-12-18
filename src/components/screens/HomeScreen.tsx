import React, {useState} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Film,
  Lock,
  Scale,
  Server,
  Sliders,
  Upload,
  UserSquare2,
  AlertTriangle,
} from 'lucide-react';
import type {
  BackendConfig,
  BackendHealth,
  JobStatus,
  ScreenId,
  SystemCapabilities,
  UploadedFace,
  UploadedVideo,
} from '../../types/studio';
import {PWAInstallButton} from '../PWAInstallButton';

interface HomeScreenProps {
  onNavigate: (screen: ScreenId) => void;
  backendHealth: BackendHealth | null;
  backendConfig: BackendConfig | null;
  capabilities: SystemCapabilities | null;
  uploadedFace: UploadedFace | null;
  uploadedVideo: UploadedVideo | null;
  activeJob: JobStatus | null;
  onRefreshHealth: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  backendHealth,
  backendConfig,
  capabilities,
  uploadedFace,
  uploadedVideo,
  activeJob,
  onRefreshHealth,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const isGpuConnected = Boolean(backendHealth?.connected);

  return (
    <div className="space-y-8">
      {/* Hero Launchpad */}
      <section className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-[#0D0F14]">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wide text-violet-300">
                Open-Source Video Face Swap · Self-Hosted GPU Inference
              </p>
              <h1
                className="font-display text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl lg:text-5xl"
                style={{textWrap: 'balance'}}
              >
                Realistic AI face replacement with full pipeline transparency.
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                Inspect MP4 and MOV media locally with FFmpeg, select target subjects, and run temporally stabilized
                ONNX Runtime face swapping on your own GPU server—with zero subscriptions or hidden cloud locks.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/50 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
              >
                <span>Open Face Swap Studio</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/90 px-4 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                <Server className="h-4 w-4 text-blue-400" />
                <span>Connect GPU Server</span>
              </button>

              <PWAInstallButton compact />
            </div>
          </div>

          <div className="relative min-h-[220px] border-t border-zinc-800 bg-[#090A0F] lg:col-span-5 lg:border-l lg:border-t-0">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/studio_cinema_backdrop_1797618793984.jpg"
                alt="Cinema color grading workstation with optical camera lens under violet and blue studio rim light"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-violet-950/40 via-[#0D0F14] to-blue-950/40 p-6 text-center">
                <Film className="h-10 w-10 text-violet-400" />
                <p className="mt-2 text-sm font-medium text-zinc-300">FaceForge Studio Pipeline</p>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0F14] via-[#0D0F14]/30 to-transparent lg:bg-gradient-to-r lg:from-[#0D0F14] lg:via-[#0D0F14]/20 lg:to-transparent" />
          </div>
        </div>
      </section>

      {/* Live Infrastructure & Session Status Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-800 bg-[#0D0F14] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Inference Backend</span>
            <Cpu className={`h-4 w-4 ${isGpuConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
          </div>
          <p className="mt-2 font-display text-lg font-semibold text-zinc-100">
            {isGpuConnected
              ? backendHealth?.gpu_accelerated
                ? 'CUDA GPU Ready'
                : 'CPU Inference Ready'
              : backendHealth?.configured
                ? 'Backend Unreachable'
                : 'Not Connected'}
          </p>
          <p className="mt-1 truncate text-xs text-zinc-400">
            {backendConfig?.backendUrl || 'Configure FastAPI URL in Settings'}
          </p>
          <button
            type="button"
            onClick={onRefreshHealth}
            className="mt-3 text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            Re-check connection
          </button>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#0D0F14] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Local Media Engine</span>
            <Film className={`h-4 w-4 ${capabilities?.ffmpegAvailable ? 'text-emerald-400' : 'text-zinc-500'}`} />
          </div>
          <p className="mt-2 font-display text-lg font-semibold text-zinc-100">
            {capabilities?.ffmpegAvailable ? 'FFmpeg & FFprobe Active' : 'Checking FFmpeg'}
          </p>
          <p className="mt-1 text-xs text-zinc-400 tabular-nums">
            Max upload {capabilities?.maxUploadMb ?? 250} MB · TTL {capabilities?.ttlMinutes ?? 30} min
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#0D0F14] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Current Session Media</span>
            <UserSquare2 className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 font-display text-lg font-semibold text-zinc-100 tabular-nums">
            {(uploadedFace ? 1 : 0) + (uploadedVideo ? 1 : 0)} / 2 Inputs Loaded
          </p>
          <p className="mt-1 truncate text-xs text-zinc-400">
            {uploadedFace ? `Face: ${uploadedFace.originalName}` : 'No face image'} ·{' '}
            {uploadedVideo ? `Video: ${uploadedVideo.originalName}` : 'No video'}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#0D0F14] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Active GPU Job</span>
            <Sliders className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 font-display text-lg font-semibold text-zinc-100 tabular-nums">
            {activeJob ? `${activeJob.progress_percent}% · ${activeJob.status}` : 'Idle'}
          </p>
          <p className="mt-1 text-xs text-zinc-400 tabular-nums">
            {activeJob
              ? `Est. cost $${activeJob.estimated_cost_usd.toFixed(4)}`
              : `Rate $${(backendConfig?.gpuHourlyRateUsd ?? 0.45).toFixed(2)}/hr`}
          </p>
        </div>
      </section>

      {/* Honest External GPU Notice when not yet connected */}
      {!isGpuConnected && (
        <section className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h2 className="font-display text-base font-semibold text-amber-100">
                  External GPU Inference Backend Required for Face Swapping
                </h2>
                <p className="mt-1 text-sm text-amber-200/80">
                  Local media upload and FFprobe/FFmpeg inspection work immediately here. To detect faces and render
                  AI face swaps, start the included <code className="font-mono text-amber-100">backend/</code> FastAPI
                  service on an NVIDIA GPU host and enter its URL in Settings.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[44px] shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-sm font-medium text-amber-100 hover:bg-amber-500/25 whitespace-nowrap"
            >
              Configure Backend
            </button>
          </div>
        </section>
      )}

      {/* Quick Workflow Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-zinc-100">Studio Workflow</h2>
          <span className="text-xs text-zinc-400">Free Mode · No account or subscription required</span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('upload-face')}
            className="group flex flex-col items-start rounded-xl border border-zinc-800 bg-[#0D0F14] p-5 text-left transition-colors hover:border-violet-500/50 hover:bg-[#12151D]"
          >
            <Upload className="h-5 w-5 text-violet-400" />
            <h3 className="mt-4 font-display text-base font-semibold text-zinc-100">01. Upload Source Face</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Supply a clear portrait (JPEG, PNG, WebP). Validated via magic-byte sniffing and automatically purged
              after processing.
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 group-hover:translate-x-0.5 transition-transform">
              {uploadedFace ? 'Replace face image' : 'Select face image'} <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('upload-video')}
            className="group flex flex-col items-start rounded-xl border border-zinc-800 bg-[#0D0F14] p-5 text-left transition-colors hover:border-blue-500/50 hover:bg-[#12151D]"
          >
            <Film className="h-5 w-5 text-blue-400" />
            <h3 className="mt-4 font-display text-base font-semibold text-zinc-100">02. Upload & Inspect Video</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Upload MP4 or MOV clips. FFprobe inspects frame rate, codec, and audio streams while FFmpeg extracts
              keyframes.
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 group-hover:translate-x-0.5 transition-transform">
              {uploadedVideo ? 'Change target video' : 'Select video file'} <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('target-face')}
            className="group flex flex-col items-start rounded-xl border border-zinc-800 bg-[#0D0F14] p-5 text-left transition-colors hover:border-violet-500/50 hover:bg-[#12151D]"
          >
            <UserSquare2 className="h-5 w-5 text-violet-400" />
            <h3 className="mt-4 font-display text-base font-semibold text-zinc-100">03. Target Selection & Swap</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Detect faces on any frame, lock onto the target person, confirm subject consent, and launch GPU processing.
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 group-hover:translate-x-0.5 transition-transform">
              Open face selector <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Safety & Licensing Pillars */}
      <section className="grid gap-4 border-t border-zinc-800/80 pt-6 md:grid-cols-2">
        <div className="flex items-start gap-3.5 rounded-xl border border-zinc-800/80 bg-[#0B0D12] p-5">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
          <div>
            <h3 className="font-display text-sm font-semibold text-zinc-100">Ephemeral Privacy Architecture</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Source faces and target videos are stored only in isolated temporary directories with automatic TTL
              shredding. No biometric embeddings or user photos are retained permanently.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('licenses')}
          className="flex items-start gap-3.5 rounded-xl border border-zinc-800/80 bg-[#0B0D12] p-5 text-left transition-colors hover:border-zinc-700"
        >
          <Scale className="mt-0.5 h-5 w-5 shrink-0 text-violet-400" />
          <div>
            <h3 className="font-display text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <span>Transparent Open-Source & Weight Licensing</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Review exact commercial vs. research-only restrictions across FaceFusion, InsightFace, OpenCV YuNet, ONNX
              Runtime, and FFmpeg before deploying.
            </p>
          </div>
        </button>
      </section>
    </div>
  );
};
