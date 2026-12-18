import React, {useState} from 'react';
import {AlertTriangle, ArrowRight, Crosshair, RefreshCw, ScanFace, Server} from 'lucide-react';
import type {BackendHealth, DetectedFace, ScreenId, UploadedVideo} from '../../types/studio';

interface TargetFaceScreenProps {
  uploadedVideo: UploadedVideo | null;
  backendHealth: BackendHealth | null;
  detectedFaces: DetectedFace[];
  analyzedFrameUrl: string | null;
  selectedFaceIndex: number;
  onDetected: (faces: DetectedFace[], frameUrl: string) => void;
  onSelectFace: (index: number) => void;
  onNavigate: (screen: ScreenId) => void;
}

export const TargetFaceScreen: React.FC<TargetFaceScreenProps> = ({
  uploadedVideo,
  backendHealth,
  detectedFaces,
  analyzedFrameUrl,
  selectedFaceIndex,
  onDetected,
  onSelectFace,
  onNavigate,
}) => {
  const [timestampSec, setTimestampSec] = useState(0.5);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectorName, setDetectorName] = useState<string | null>(null);

  const isConnected = Boolean(backendHealth?.connected);
  const maxDuration = uploadedVideo?.metadata.durationSeconds || 10;

  const runDetection = async () => {
    if (!uploadedVideo) return;
    setError(null);
    setDetecting(true);
    try {
      const res = await fetch('/api/inference/detect-faces', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          videoMediaId: uploadedVideo.id,
          timestampSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Face detection failed on inference backend.');
      }
      setDetectorName(data.detector || null);
      onDetected(data.faces || [], data.analyzedFrameDataUrl || '');
      if (Array.isArray(data.faces) && data.faces.length > 0) {
        onSelectFace(data.faces[0].index);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to detect faces.');
    } finally {
      setDetecting(false);
    }
  };

  if (!uploadedVideo) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-8 text-center">
        <ScanFace className="mx-auto h-10 w-10 text-zinc-500" />
        <h1 className="mt-4 font-display text-xl font-semibold text-zinc-100">Upload a Video First</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
          Target face selection extracts a frame from your uploaded MP4 or MOV video and runs face detection on your
          connected inference server.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('upload-video')}
          className="mt-6 min-h-[44px] rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500"
        >
          Go to Upload Video
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Target Face Selection</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Scrub to a frame showing the target person, run real detector inference, and tap the face to replace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          <span>Continue to Swap Studio</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {!isConnected && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-100">External GPU Backend Not Connected</p>
              <p className="mt-0.5 text-xs text-amber-200/80">
                Real face detection runs via OpenCV YuNet / InsightFace on your FastAPI server. Connect it in Settings
                before running detection.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/20 px-4 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
          >
            <Server className="h-3.5 w-3.5" />
            <span>Open Settings</span>
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
              <div className="flex flex-1 items-center gap-3 min-w-[220px]">
                <label htmlFor="frame-scrubber" className="text-xs font-medium text-zinc-400 whitespace-nowrap">
                  Frame Time
                </label>
                <input
                  id="frame-scrubber"
                  type="range"
                  min={0}
                  max={Math.max(0.1, maxDuration - 0.05)}
                  step={0.1}
                  value={Math.min(timestampSec, Math.max(0.1, maxDuration - 0.05))}
                  onChange={(e) => setTimestampSec(Number(e.target.value))}
                  className="h-2 flex-1 cursor-pointer accent-violet-500"
                />
                <span className="font-mono text-xs text-zinc-200 tabular-nums w-14 text-right">
                  {timestampSec.toFixed(1)}s
                </span>
              </div>

              <button
                type="button"
                disabled={detecting || !isConnected}
                onClick={runDetection}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${detecting ? 'animate-spin' : ''}`} />
                <span>{detecting ? 'Detecting Faces...' : 'Detect Faces on Frame'}</span>
              </button>
            </div>

            <div className="relative mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-black">
              {analyzedFrameUrl ? (
                <div className="relative mx-auto w-fit">
                  <img
                    src={analyzedFrameUrl}
                    alt="Analyzed video frame with detected face bounding boxes"
                    className="max-h-[420px] w-auto object-contain"
                  />
                  {detectedFaces.map((face) => {
                    const [x, y, w, h] = face.bbox;
                    const isSelected = face.index === selectedFaceIndex;
                    return (
                      <button
                        key={face.index}
                        type="button"
                        onClick={() => onSelectFace(face.index)}
                        style={{
                          left: `${x * 100}%`,
                          top: `${y * 100}%`,
                          width: `${w * 100}%`,
                          height: `${h * 100}%`,
                        }}
                        className={`absolute rounded border-2 transition-colors focus-visible:outline-none ${
                          isSelected
                            ? 'border-violet-400 bg-violet-500/15 shadow-[0_0_0_1px_rgba(139,92,246,0.6)]'
                            : 'border-blue-400/70 bg-blue-500/10 hover:border-blue-300'
                        }`}
                        aria-label={`Select target face ${face.index + 1}`}
                      >
                        <span
                          className={`absolute -top-6 left-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                            isSelected ? 'bg-violet-600 text-white' : 'bg-zinc-900/90 text-zinc-200'
                          }`}
                        >
                          Face #{face.index + 1} · {(face.confidence * 100).toFixed(0)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center p-6 text-center">
                  <Crosshair className="h-9 w-9 text-zinc-600" />
                  <p className="mt-3 text-sm text-zinc-300">
                    Click &ldquo;Detect Faces on Frame&rdquo; to inspect faces at {timestampSec.toFixed(1)}s.
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Uses your FastAPI server&apos;s OpenCV YuNet / SCRFD detector.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-zinc-100">Detected Subjects</h2>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">{detectedFaces.length} found</span>
            </div>
            {detectorName && <p className="mt-1 text-xs text-zinc-500">Detector: {detectorName}</p>}

            <div className="mt-4 space-y-3">
              {detectedFaces.length === 0 ? (
                <p className="rounded-xl border border-zinc-800 bg-[#090A0F] p-4 text-xs text-zinc-400">
                  No faces detected yet on the current frame. If your video has multiple people, scrub to a clear frame
                  and run detection.
                </p>
              ) : (
                detectedFaces.map((face) => {
                  const isSelected = face.index === selectedFaceIndex;
                  return (
                    <button
                      key={face.index}
                      type="button"
                      onClick={() => onSelectFace(face.index)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-violet-500 bg-violet-950/30'
                          : 'border-zinc-800 bg-[#090A0F] hover:border-zinc-700'
                      }`}
                    >
                      {face.thumbnail_b64 ? (
                        <img
                          src={face.thumbnail_b64}
                          alt={`Detected face ${face.index + 1}`}
                          className="h-12 w-12 rounded-lg border border-zinc-700 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900">
                          <ScanFace className="h-5 w-5 text-zinc-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-zinc-100">Target Person #{face.index + 1}</p>
                        <p className="mt-0.5 font-mono text-xs text-zinc-400 tabular-nums">
                          Conf {(face.confidence * 100).toFixed(1)}% · Yaw {face.yaw_estimate.toFixed(2)}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-violet-300">
                        {isSelected ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
