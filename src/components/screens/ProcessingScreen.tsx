import React, {useState} from 'react';
import {Activity, AlertCircle, ArrowRight, CheckCircle2, StopCircle, XCircle} from 'lucide-react';
import type {JobStatus, ScreenId} from '../../types/studio';

interface ProcessingScreenProps {
  activeJob: JobStatus | null;
  onJobUpdated: (job: JobStatus) => void;
  onNavigate: (screen: ScreenId) => void;
}

export const ProcessingScreen: React.FC<ProcessingScreenProps> = ({
  activeJob,
  onJobUpdated,
  onNavigate,
}) => {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async () => {
    if (!activeJob) return;
    setError(null);
    setCancelling(true);
    try {
      const res = await fetch(`/api/inference/jobs/${encodeURIComponent(activeJob.job_id)}/cancel`, {
        method: 'POST',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to cancel job.');
      }
      onJobUpdated({...activeJob, status: 'cancelled', stage: 'Cancellation requested'});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel processing.');
    } finally {
      setCancelling(false);
    }
  };

  if (!activeJob) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-8 text-center">
        <Activity className="mx-auto h-10 w-10 text-zinc-500" />
        <h1 className="mt-4 font-display text-xl font-semibold text-zinc-100">No Active GPU Job</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
          Submit a source face and target video from the Face Swap Studio to monitor real frame-by-frame GPU inference
          progress here.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="mt-6 min-h-[44px] rounded-lg bg-violet-600 px-5 py-2 text-sm font-medium text-white hover:bg-violet-500"
        >
          Go to Face Swap Studio
        </button>
      </div>
    );
  }

  const isRunning = activeJob.status === 'queued' || activeJob.status === 'processing' || activeJob.status === 'encoding';
  const isCompleted = activeJob.status === 'completed';
  const isFailed = activeJob.status === 'failed';
  const isCancelled = activeJob.status === 'cancelled';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Processing Dashboard</h1>
          <p className="mt-1 font-mono text-xs text-zinc-400 tabular-nums">Job ID: {activeJob.job_id}</p>
        </div>
        {isCompleted && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap"
            >
              <span>Before / After</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('export')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap"
            >
              <span>Export Video</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isCompleted && <CheckCircle2 className="h-6 w-6 text-emerald-400" />}
            {isFailed && <XCircle className="h-6 w-6 text-red-400" />}
            {isCancelled && <StopCircle className="h-6 w-6 text-amber-400" />}
            {isRunning && <Activity className="h-6 w-6 text-violet-400" />}
            <div>
              <p className="font-display text-lg font-semibold capitalize text-zinc-100">{activeJob.status}</p>
              <p className="text-sm text-zinc-400">{activeJob.stage}</p>
            </div>
          </div>

          <span className="font-mono text-2xl font-bold text-zinc-100 tabular-nums">
            {activeJob.progress_percent.toFixed(1)}%
          </span>
        </div>

        <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-zinc-900">
          <div
            className={`h-full transition-all duration-300 ${
              isFailed
                ? 'bg-red-500'
                : isCancelled
                  ? 'bg-amber-500'
                  : isCompleted
                    ? 'bg-emerald-500'
                    : 'bg-gradient-to-r from-violet-500 to-blue-500'
            }`}
            style={{width: `${Math.min(100, Math.max(0, activeJob.progress_percent))}%`}}
          />
        </div>

        <div className="mt-6 grid gap-4 border-t border-zinc-800 pt-5 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
          <div>
            <span className="text-xs text-zinc-400">Frames Processed</span>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              {activeJob.frames_processed} / {activeJob.total_frames || '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-zinc-400">Throughput & ETA</span>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              {activeJob.fps_rate.toFixed(1)} fps ·{' '}
              {activeJob.eta_seconds !== null ? `${activeJob.eta_seconds.toFixed(0)}s` : '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-zinc-400">Elapsed GPU Time</span>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              {activeJob.elapsed_seconds.toFixed(1)}s
            </p>
          </div>
          <div>
            <span className="text-xs text-zinc-400">Actual Compute Cost</span>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              ${activeJob.estimated_cost_usd.toFixed(5)}
            </p>
          </div>
        </div>

        {activeJob.error && (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{activeJob.error}</span>
          </div>
        )}

        {isRunning && (
          <div className="mt-6 flex justify-end border-t border-zinc-800 pt-5">
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-2 text-sm font-medium text-red-200 hover:bg-red-950/50 disabled:opacity-50"
            >
              <StopCircle className="h-4 w-4" />
              <span>{cancelling ? 'Cancelling...' : 'Cancel Processing'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
