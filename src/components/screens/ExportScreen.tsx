import React, {useState} from 'react';
import {CheckCircle2, Download, Film, Trash2} from 'lucide-react';
import type {JobStatus, ScreenId, SwapJobSettings, UploadedVideo} from '../../types/studio';

interface ExportScreenProps {
  activeJob: JobStatus | null;
  uploadedVideo: UploadedVideo | null;
  settings: SwapJobSettings;
  onPurged: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const ExportScreen: React.FC<ExportScreenProps> = ({
  activeJob,
  uploadedVideo,
  settings,
  onPurged,
  onNavigate,
}) => {
  const [purging, setPurging] = useState(false);
  const [purgedNotice, setPurgedNotice] = useState(false);

  const isReady = Boolean(activeJob && activeJob.status === 'completed');
  const downloadUrl = isReady ? `/api/inference/jobs/${encodeURIComponent(activeJob!.job_id)}/result` : '';

  const handlePurge = async () => {
    if (!activeJob) return;
    setPurging(true);
    try {
      await fetch(`/api/inference/jobs/${encodeURIComponent(activeJob.job_id)}`, {method: 'DELETE'});
      setPurgedNotice(true);
      onPurged();
    } finally {
      setPurging(false);
    }
  };

  if (!isReady) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-8 text-center">
        <Film className="mx-auto h-10 w-10 text-zinc-500" />
        <h1 className="mt-4 font-display text-xl font-semibold text-zinc-100">Export Video</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
          Your rendered MP4 will appear here once FFmpeg completes encoding on the GPU inference backend.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="mt-6 min-h-[44px] rounded-lg bg-violet-600 px-5 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          Return to Studio
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-zinc-100">Export Video</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Download your FFmpeg-encoded MP4 and optionally purge temporary files from the server immediately.
        </p>
      </div>

      {purgedNotice ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-6 text-sm text-emerald-200">
          Temporary video and job workspace files have been deleted from the server.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-black lg:col-span-7">
            <video src={downloadUrl} controls playsInline className="max-h-[420px] w-full object-contain" />
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6 lg:col-span-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
                <span className="font-display text-base font-semibold text-zinc-100">Render Complete</span>
              </div>

              <div className="space-y-2.5 border-t border-zinc-800 pt-4 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Output Resolution</span>
                  <span className="font-mono text-zinc-100">{settings.resolution}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Aspect Ratio</span>
                  <span className="font-mono text-zinc-100">
                    {uploadedVideo?.metadata.aspectRatio || 'Original preserved'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Original Audio</span>
                  <span className="text-zinc-100">{settings.preserveAudio ? 'Preserved (AAC)' : 'Muted'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">AI Disclosure</span>
                  <span className="text-zinc-100">
                    {settings.aiDisclosure ? 'Included (Metadata + Badge)' : 'Disabled'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Compute Cost</span>
                  <span className="font-mono text-zinc-100">${activeJob!.estimated_cost_usd.toFixed(5)}</span>
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-3 border-t border-zinc-800 pt-5">
              <a
                href={downloadUrl}
                download={`faceforge_${activeJob!.job_id.slice(0, 8)}.mp4`}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95"
              >
                <Download className="h-4 w-4" />
                <span>Download MP4 Video</span>
              </a>

              <button
                type="button"
                disabled={purging}
                onClick={handlePurge}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                <Trash2 className="h-3.5 w-3.5 text-red-400" />
                <span>{purging ? 'Deleting...' : 'Delete Temporary Output Now'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
