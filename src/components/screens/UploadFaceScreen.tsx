import React, {useRef, useState} from 'react';
import {Camera, CheckCircle2, ImagePlus, Trash2, ArrowRight, AlertCircle} from 'lucide-react';
import type {ScreenId, UploadedFace} from '../../types/studio';

interface UploadFaceScreenProps {
  uploadedFace: UploadedFace | null;
  onFaceUploaded: (face: UploadedFace) => void;
  onFaceRemoved: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const UploadFaceScreen: React.FC<UploadFaceScreenProps> = ({
  uploadedFace,
  onFaceUploaded,
  onFaceRemoved,
  onNavigate,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/media/upload-face', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload source face image.');
      }
      const previewUrl = URL.createObjectURL(file);
      onFaceUploaded({
        ...data,
        previewUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!uploadedFace) return;
    try {
      await fetch(`/api/media/${encodeURIComponent(uploadedFace.id)}`, {method: 'DELETE'});
    } catch {
      // Ignore network errors on cleanup
    }
    URL.revokeObjectURL(uploadedFace.previewUrl);
    onFaceRemoved();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Upload Source Face</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Choose a well-lit front-facing portrait (JPEG, PNG, or WebP). Stored temporarily and purged automatically.
          </p>
        </div>
        {uploadedFace && (
          <button
            type="button"
            onClick={() => onNavigate('upload-video')}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
          >
            <span>Next: Upload Video</span>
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
        <div className="lg:col-span-7">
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
            className={`flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center transition-colors ${
              dragOver
                ? 'border-violet-400 bg-violet-950/20'
                : 'border-zinc-700 bg-[#0D0F14] hover:border-zinc-600'
            }`}
          >
            <ImagePlus className="h-10 w-10 text-violet-400" />
            <h2 className="mt-4 font-display text-lg font-semibold text-zinc-100">
              {uploading ? 'Validating image with FFprobe...' : 'Drop portrait image here'}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs text-zinc-400">
              Recommended: neutral expression, even lighting, minimum 256×256 px, unobstructed eyes and mouth.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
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
                className="min-h-[44px] rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
              >
                {uploading ? 'Inspecting...' : 'Browse Image File'}
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Camera className="h-4 w-4 text-blue-400" />
                <span>Use Camera</span>
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-5">
            <h2 className="font-display text-base font-semibold text-zinc-100">Source Face Preview</h2>

            {uploadedFace ? (
              <div className="mt-4 space-y-4">
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                  <img
                    src={uploadedFace.previewUrl}
                    alt={`Uploaded source face ${uploadedFace.originalName}`}
                    className="mx-auto max-h-[280px] w-full object-contain"
                  />
                </div>

                <div className="space-y-2 border-t border-zinc-800 pt-3 text-xs text-zinc-300 tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Filename</span>
                    <span className="max-w-[200px] truncate font-medium text-zinc-100">
                      {uploadedFace.originalName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Resolution</span>
                    <span>
                      {uploadedFace.metadata.width} × {uploadedFace.metadata.height} px
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Format & Size</span>
                    <span>
                      {uploadedFace.metadata.format} · {(uploadedFace.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Status</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verified temporary upload
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-red-500/30 bg-red-950/20 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Temporary Face Now</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-zinc-800/80 bg-[#090A0F] p-6 text-center">
                <p className="text-sm text-zinc-400">No source face uploaded yet.</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Your portrait is validated locally and deleted automatically when the job finishes.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
