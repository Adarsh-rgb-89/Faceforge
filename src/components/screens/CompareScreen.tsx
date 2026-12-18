import React, {useRef, useState} from 'react';
import {ArrowRight, Pause, Play, RotateCcw, SplitSquareHorizontal} from 'lucide-react';
import type {JobStatus, ScreenId, UploadedVideo} from '../../types/studio';

interface CompareScreenProps {
  uploadedVideo: UploadedVideo | null;
  activeJob: JobStatus | null;
  onNavigate: (screen: ScreenId) => void;
}

export const CompareScreen: React.FC<CompareScreenProps> = ({uploadedVideo, activeJob, onNavigate}) => {
  const origRef = useRef<HTMLVideoElement | null>(null);
  const swapRef = useRef<HTMLVideoElement | null>(null);
  const [wipePercent, setWipePercent] = useState(50);
  const [playing, setPlaying] = useState(false);

  const hasResult = Boolean(activeJob && activeJob.status === 'completed');
  const resultUrl = hasResult ? `/api/inference/jobs/${encodeURIComponent(activeJob!.job_id)}/result` : null;

  const togglePlay = async () => {
    const a = origRef.current;
    const b = swapRef.current;
    if (!a || !b) return;
    if (playing) {
      a.pause();
      b.pause();
      setPlaying(false);
    } else {
      b.currentTime = a.currentTime;
      await Promise.all([a.play().catch(() => undefined), b.play().catch(() => undefined)]);
      setPlaying(true);
    }
  };

  const resetSync = () => {
    const a = origRef.current;
    const b = swapRef.current;
    if (!a || !b) return;
    a.pause();
    b.pause();
    a.currentTime = 0;
    b.currentTime = 0;
    setPlaying(false);
  };

  if (!hasResult || !uploadedVideo || !resultUrl) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-8 text-center">
        <SplitSquareHorizontal className="mx-auto h-10 w-10 text-zinc-500" />
        <h1 className="mt-4 font-display text-xl font-semibold text-zinc-100">Before / After Comparison</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
          Complete a face-swap job on your connected GPU server to compare the original frame and rendered output side
          by side with a synchronized wipe slider.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="mt-6 min-h-[44px] rounded-lg bg-violet-600 px-5 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          Open Face Swap Studio
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Before / After Comparison</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Drag the split slider to inspect expression tracking, skin-tone blending, and temporal consistency.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('export')}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          <span>Proceed to Export</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-4 sm:p-6">
        <div className="relative mx-auto aspect-video max-h-[480px] w-full overflow-hidden rounded-xl border border-zinc-800 bg-black">
          <video
            ref={origRef}
            src={uploadedVideo.previewUrl}
            playsInline
            muted
            loop
            className="absolute inset-0 h-full w-full object-contain"
          />
          <video
            ref={swapRef}
            src={resultUrl}
            playsInline
            loop
            style={{clipPath: `inset(0 0 0 ${wipePercent}%)`}}
            className="absolute inset-0 h-full w-full object-contain"
          />

          <div
            style={{left: `${wipePercent}%`}}
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-violet-400 shadow-[0_0_12px_rgba(139,92,246,0.9)]"
          />

          <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/70 px-2 py-1 text-xs font-medium text-zinc-200">
            Original
          </span>
          <span className="pointer-events-none absolute right-3 top-3 rounded bg-violet-950/80 px-2 py-1 text-xs font-medium text-violet-200">
            Swapped Output
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-white"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{playing ? 'Pause' : 'Play Synced'}</span>
            </button>
            <button
              type="button"
              onClick={resetSync}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart</span>
            </button>
          </div>

          <div className="flex flex-1 items-center gap-3 min-w-[220px] max-w-md">
            <label htmlFor="wipe-slider" className="text-xs font-medium text-zinc-400 whitespace-nowrap">
              Split Wipe
            </label>
            <input
              id="wipe-slider"
              type="range"
              min={0}
              max={100}
              value={wipePercent}
              onChange={(e) => setWipePercent(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-violet-500"
            />
            <span className="font-mono text-xs text-zinc-300 tabular-nums w-10 text-right">{wipePercent}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
