import React, {useRef, useState} from 'react';
import {AlertCircle, ArrowRight, CheckCircle2, Film, Trash2, Volume2, VolumeX} from 'lucide-react';
import type {ScreenId, UploadedVideo} from '../../types/studio';

interface UploadVideoScreenProps {
  uploadedVideo: UploadedVideo | null;
  onVideoUploaded: (video: UploadedVideo) => void;
  onVideoRemoved: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const UploadVideoScreen: React.FC<UploadVideoScreenProps> = ({
  uploadedVideo,
  onVideoUploaded,
  onVideoRemoved,
  onNavigate,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/media/upload-video', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload and inspect video.');
      }
      const previewUrl = URL.createObjectURL(file);
      onVideoUploaded({
        ...data,
        previewUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!uploadedVideo) return;
    try {
      await fetch(`/api/media/${encodeURIComponent(uploadedVideo.id)}`, {method: 'DELETE'});
    } catch {
      // Ignore cleanup error
    }
    URL.revokeObjectURL(uploadedVideo.previewUrl);
    onVideoRemoved();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Upload Target Video</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Supports MP4 and MOV containers. Inspected locally with FFprobe to preserve aspect ratio, FPS, and audio.
          </p>
        </div>
        {uploadedVideo && (
          <button
            type="button"
            onClick={() => onNavigate('target-face')}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <span>Next: Target Face Selection</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            className={`flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center transition-colors ${
              dragOver ? 'border-blue-400 bg-blue-950/20' : 'border-zinc-700 bg-[#0D0F14] hover:border-zinc-600'
            }`}
          >
            <Film className="h-10 w-10 text-blue-400" />
            <h2 className="mt-4 font-display text-lg font-semibold text-zinc-100">
              {uploading ? 'Probing streams & extracting keyframes...' : 'Drop MP4 or MOV video here'}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs text-zinc-400">
              Original audio tracks, aspect ratio, and frame timing are preserved through FFmpeg.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,.mp4,.mov"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 min-h-[44px] rounded-lg bg-zinc-100 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
            >
              {uploading ? 'Inspecting Video...' : 'Browse Video File'}
            </button>
          </div>

          {uploadedVideo && uploadedVideo.keyframes.length > 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-4">
              <p className="text-xs font-medium text-zinc-400">Extracted Keyframe Strip (FFmpeg)</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {uploadedVideo.keyframes.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Video keyframe ${i + 1}`}
                    className="aspect-video w-full rounded-lg border border-zinc-800 object-cover"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-5">
            <h2 className="font-display text-base font-semibold text-zinc-100">Video Preview & FFprobe Telemetry</h2>

            {uploadedVideo ? (
              <div className="mt-4 space-y-4">
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                  <video
                    src={uploadedVideo.previewUrl}
                    controls
                    playsInline
                    className="mx-auto max-h-[280px] w-full object-contain"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-zinc-800 pt-4 text-xs tabular-nums">
                  <div>
                    <span className="text-zinc-400">Resolution</span>
                    <p className="mt-0.5 font-mono font-medium text-zinc-100">
                      {uploadedVideo.metadata.width} × {uploadedVideo.metadata.height}
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-400">Frame Rate & Frames</span>
                    <p className="mt-0.5 font-mono font-medium text-zinc-100">
                      {uploadedVideo.metadata.fps} fps · {uploadedVideo.metadata.estimatedFrames} frames
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-400">Duration & Container</span>
                    <p className="mt-0.5 font-mono font-medium text-zinc-100">
                      {uploadedVideo.metadata.durationSeconds}s · {uploadedVideo.metadata.container} (
                      {uploadedVideo.metadata.videoCodec})
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-400">Audio Track</span>
                    <p className="mt-0.5 flex items-center gap-1.5 font-mono font-medium text-zinc-100">
                      {uploadedVideo.metadata.hasAudio ? (
                        <>
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{uploadedVideo.metadata.audioCodec || 'Audio present'}</span>
                        </>
                      ) : (
                        <>
                          <VolumeX className="h-3.5 w-3.5 text-zinc-500" />
                          <span>No audio stream</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-zinc-800 pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified MP4/MOV stream
                  </span>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="inline-flex items-center gap-1.5 font-medium text-red-300 hover:text-red-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove video</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-zinc-800/80 bg-[#090A0F] p-6 text-center">
                <p className="text-sm text-zinc-400">No video uploaded yet.</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Upload an MP4 or MOV clip to inspect its streams and extract target faces.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
