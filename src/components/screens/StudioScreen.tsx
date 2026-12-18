import React, {useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Film,
  Play,
  ScanFace,
  ShieldCheck,
  Sliders,
  UserSquare2,
} from 'lucide-react';
import type {
  BackendHealth,
  DetectedFace,
  JobStatus,
  ScreenId,
  SwapJobSettings,
  UploadedFace,
  UploadedVideo,
} from '../../types/studio';

interface StudioScreenProps {
  uploadedFace: UploadedFace | null;
  uploadedVideo: UploadedVideo | null;
  detectedFaces: DetectedFace[];
  selectedFaceIndex: number;
  backendHealth: BackendHealth | null;
  settings: SwapJobSettings;
  onUpdateSettings: (patch: Partial<SwapJobSettings>) => void;
  onJobStarted: (job: JobStatus) => void;
  onNavigate: (screen: ScreenId) => void;
}

export const StudioScreen: React.FC<StudioScreenProps> = ({
  uploadedFace,
  uploadedVideo,
  detectedFaces,
  selectedFaceIndex,
  backendHealth,
  settings,
  onUpdateSettings,
  onJobStarted,
  onNavigate,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isConnected = Boolean(backendHealth?.connected);
  const canSubmit =
    Boolean(uploadedFace) &&
    Boolean(uploadedVideo) &&
    settings.consentConfirmed &&
    Boolean(settings.authorizationType) &&
    (settings.modelProvider === 'custom_onnx' || settings.allowNonCommercialModel) &&
    isConnected &&
    !submitting;

  const launchJob = async () => {
    if (!uploadedFace || !uploadedVideo) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/inference/jobs', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          faceMediaId: uploadedFace.id,
          videoMediaId: uploadedVideo.id,
          targetFaceIndex: selectedFaceIndex,
          resolution: settings.resolution,
          preserveAudio: settings.preserveAudio,
          temporalSmoothing: settings.temporalSmoothing,
          colorTransfer: settings.colorTransfer,
          aiDisclosure: settings.aiDisclosure,
          modelProvider: settings.modelProvider,
          allowNonCommercialModel: settings.allowNonCommercialModel,
          consentConfirmed: settings.consentConfirmed,
          authorizationType: settings.authorizationType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Inference backend rejected job submission.');
      }
      onJobStarted(data as JobStatus);
      onNavigate('processing');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start face swap job.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Face Swap Studio</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Configure identity alignment, temporal stabilization, model provider, and safety attestation before running
            GPU inference.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap shrink-0"
        >
          <Sliders className="h-3.5 w-3.5 text-blue-400" />
          <span>{isConnected ? 'GPU Server Connected' : 'Connect GPU Server'}</span>
        </button>
      </div>

      {/* 3-Input Readiness Strip */}
      <div className="grid gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('upload-face')}
          className="flex items-center gap-3.5 rounded-xl border border-zinc-800 bg-[#0D0F14] p-4 text-left transition-colors hover:border-violet-500/50"
        >
          {uploadedFace ? (
            <img
              src={uploadedFace.previewUrl}
              alt="Source face"
              className="h-14 w-14 rounded-lg border border-zinc-700 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-[#090A0F]">
              <UserSquare2 className="h-6 w-6 text-zinc-500" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-zinc-400">01. Source Face</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
              {uploadedFace ? uploadedFace.originalName : 'Upload Portrait'}
            </p>
            <p className="mt-0.5 text-xs text-violet-300">
              {uploadedFace ? `${uploadedFace.metadata.width}×${uploadedFace.metadata.height}` : 'Click to select'}
            </p>
          </div>
          {uploadedFace && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('upload-video')}
          className="flex items-center gap-3.5 rounded-xl border border-zinc-800 bg-[#0D0F14] p-4 text-left transition-colors hover:border-blue-500/50"
        >
          {uploadedVideo && uploadedVideo.keyframes[0] ? (
            <img
              src={uploadedVideo.keyframes[0]}
              alt="Target video keyframe"
              className="h-14 w-20 rounded-lg border border-zinc-700 object-cover"
            />
          ) : (
            <div className="flex h-14 w-20 items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-[#090A0F]">
              <Film className="h-6 w-6 text-zinc-500" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-zinc-400">02. Target Video</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
              {uploadedVideo ? uploadedVideo.originalName : 'Upload MP4 / MOV'}
            </p>
            <p className="mt-0.5 text-xs text-blue-300 tabular-nums">
              {uploadedVideo
                ? `${uploadedVideo.metadata.width}×${uploadedVideo.metadata.height} · ${uploadedVideo.metadata.fps} fps`
                : 'Click to upload'}
            </p>
          </div>
          {uploadedVideo && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('target-face')}
          className="flex items-center gap-3.5 rounded-xl border border-zinc-800 bg-[#0D0F14] p-4 text-left transition-colors hover:border-violet-500/50"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-zinc-800 bg-[#090A0F]">
            <ScanFace className="h-6 w-6 text-violet-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-zinc-400">03. Target Subject</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
              Person #{selectedFaceIndex + 1}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {detectedFaces.length > 0 ? `${detectedFaces.length} faces detected` : 'Auto-lock or inspect frame'}
            </p>
          </div>
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Pipeline Parameters + Consent Gate */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-zinc-100">Pipeline & Model Configuration</h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="model-provider" className="block text-xs font-medium text-zinc-300">
                Inference Model Provider
              </label>
              <select
                id="model-provider"
                value={settings.modelProvider}
                onChange={(e) =>
                  onUpdateSettings({
                    modelProvider: e.target.value as 'custom_onnx' | 'insightface_inswapper',
                  })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="custom_onnx">Custom ONNX Provider (Commercial-Safe)</option>
                <option value="insightface_inswapper">InsightFace InSwapper-128 (Non-Commercial)</option>
              </select>
            </div>

            <div>
              <label htmlFor="export-resolution" className="block text-xs font-medium text-zinc-300">
                Export Resolution (Preserves Aspect Ratio)
              </label>
              <select
                id="export-resolution"
                value={settings.resolution}
                onChange={(e) =>
                  onUpdateSettings({resolution: e.target.value as '720p' | '1080p' | 'original'})
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="1080p">1080p Full HD (FFmpeg Scale)</option>
                <option value="720p">720p HD (Faster Encode)</option>
                <option value="original">Original Native Resolution</option>
              </select>
            </div>
          </div>

          {settings.modelProvider === 'insightface_inswapper' && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
              <p className="font-semibold text-amber-100">Non-Commercial Weights Notice</p>
              <p className="mt-1">
                InsightFace pretrained weights (<code className="font-mono">buffalo_l</code>,{' '}
                <code className="font-mono">inswapper_128.onnx</code>) are restricted to non-commercial research. They
                are not bundled and must be placed in your GPU server&apos;s <code className="font-mono">MODELS_DIR</code>.
              </p>
              <label className="mt-3 flex min-h-[36px] cursor-pointer items-center gap-2.5 text-amber-100">
                <input
                  type="checkbox"
                  checked={settings.allowNonCommercialModel}
                  onChange={(e) => onUpdateSettings({allowNonCommercialModel: e.target.checked})}
                  className="h-4 w-4 rounded border-amber-500 accent-amber-500"
                />
                <span>I confirm this run is strictly non-commercial research.</span>
              </label>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="temporal-smoothing" className="font-medium text-zinc-300">
                Temporal Landmark Stabilization (Anti-Flicker EMA)
              </label>
              <span className="font-mono text-zinc-200 tabular-nums">
                {Math.round(settings.temporalSmoothing * 100)}%
              </span>
            </div>
            <input
              id="temporal-smoothing"
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={settings.temporalSmoothing}
              onChange={(e) => onUpdateSettings({temporalSmoothing: Number(e.target.value)})}
              className="mt-2 h-2 w-full cursor-pointer accent-violet-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-800 bg-[#090A0F] px-3 py-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={settings.colorTransfer}
                onChange={(e) => onUpdateSettings({colorTransfer: e.target.checked})}
                className="h-4 w-4 rounded accent-violet-500"
              />
              <span>LAB Skin-Tone Match</span>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-800 bg-[#090A0F] px-3 py-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={settings.preserveAudio}
                onChange={(e) => onUpdateSettings({preserveAudio: e.target.checked})}
                className="h-4 w-4 rounded accent-violet-500"
              />
              <span>Preserve Audio</span>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-800 bg-[#090A0F] px-3 py-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={settings.aiDisclosure}
                onChange={(e) => onUpdateSettings({aiDisclosure: e.target.checked})}
                className="h-4 w-4 rounded accent-violet-500"
              />
              <span>AI Disclosure Tag</span>
            </label>
          </div>
        </div>

        {/* Consent & Authorization Gate */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-zinc-100">Consent & Safety Gate</h2>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              FaceForge AI enforces authorized usage. Non-consensual intimate imagery (NCII), deceptive impersonation,
              and unauthorized likeness synthesis are strictly prohibited.
            </p>

            <div>
              <label htmlFor="auth-type" className="block text-xs font-medium text-zinc-300">
                Media Authorization Basis
              </label>
              <select
                id="auth-type"
                value={settings.authorizationType}
                onChange={(e) => onUpdateSettings({authorizationType: e.target.value})}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3 text-sm text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="self_portrait">My Own Face & Video Likeness</option>
                <option value="written_release">Signed Actor / Subject Consent Release</option>
                <option value="synthetic_actor">Synthetic / Licensed Production Character</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-800 bg-[#090A0F] p-3.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={settings.consentConfirmed}
                onChange={(e) => onUpdateSettings({consentConfirmed: e.target.checked})}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-violet-500"
              />
              <span>
                I attest that I hold explicit permission to use both the uploaded face image and video clip, and that
                this output will not be used for deception, impersonation, or non-consensual imagery.
              </span>
            </label>
          </div>

          <div className="mt-6 space-y-3 border-t border-zinc-800 pt-5">
            {!isConnected && (
              <p className="flex items-center gap-2 text-xs text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Connect your FastAPI GPU server in Settings to enable rendering.</span>
              </p>
            )}

            <button
              type="button"
              disabled={!canSubmit}
              onClick={launchJob}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-4 w-4" />
              <span>{submitting ? 'Submitting to GPU Queue...' : 'Start Real GPU Face Swap'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
