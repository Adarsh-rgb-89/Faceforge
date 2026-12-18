import React, {useState} from 'react';
import {CheckCircle2, Cpu, RefreshCw, Save, Server, Shield, XCircle} from 'lucide-react';
import type {BackendConfig, BackendHealth} from '../../types/studio';
import {PWAInstallButton} from '../PWAInstallButton';

interface SettingsScreenProps {
  backendConfig: BackendConfig | null;
  backendHealth: BackendHealth | null;
  onConfigSaved: (config: BackendConfig) => void;
  onRefreshHealth: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  backendConfig,
  backendHealth,
  onConfigSaved,
  onRefreshHealth,
}) => {
  const [backendUrl, setBackendUrl] = useState(backendConfig?.backendUrl || '');
  const [apiKey, setApiKey] = useState('');
  const [gpuHourlyRateUsd, setGpuHourlyRateUsd] = useState(backendConfig?.gpuHourlyRateUsd ?? 0.45);
  const [ttlMinutes, setTtlMinutes] = useState(backendConfig?.ttlMinutes ?? 30);
  const [autoDeleteLocalUploads, setAutoDeleteLocalUploads] = useState(
    backendConfig?.autoDeleteLocalUploads ?? true
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const saveConfig = async (clearKey = false) => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch('/api/backend/config', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          backendUrl,
          apiKey: apiKey.trim() || undefined,
          clearApiKey: clearKey,
          gpuHourlyRateUsd: Number(gpuHourlyRateUsd),
          ttlMinutes: Number(ttlMinutes),
          autoDeleteLocalUploads,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update settings.');
      }
      setApiKey('');
      onConfigSaved(data);
      await onRefreshHealth();
      setFeedback({type: 'ok', text: 'Configuration saved on Express proxy server and connection verified.'});
    } catch (err) {
      setFeedback({type: 'err', text: err instanceof Error ? err.message : 'Unable to save settings.'});
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await onRefreshHealth();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-100">Settings & GPU Backend</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Connect your self-hosted FastAPI GPU server. API tokens remain strictly in server memory and are never
            exposed to the browser.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-red-500/40 bg-red-950/30 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6 lg:col-span-7">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-violet-400" />
            <h2 className="font-display text-lg font-semibold text-zinc-100">External Inference Backend</h2>
          </div>

          <div>
            <label htmlFor="backend-url" className="block text-xs font-medium text-zinc-300">
              FastAPI GPU Server URL
            </label>
            <input
              id="backend-url"
              type="url"
              placeholder="http://localhost:8000 or https://gpu.example.com"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-zinc-500">
              Free Mode: connect any local CUDA workstation, RunPod/Lambda GPU container, or LAN server running{' '}
              <code className="font-mono text-zinc-400">backend/main.py</code>.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="backend-key" className="block text-xs font-medium text-zinc-300">
                Bearer API Key (Optional)
              </label>
              {backendConfig?.hasApiKey && (
                <button
                  type="button"
                  onClick={() => void saveConfig(true)}
                  className="text-xs text-red-300 hover:text-red-200"
                >
                  Clear stored key
                </button>
              )}
            </div>
            <input
              id="backend-key"
              type="password"
              placeholder={backendConfig?.hasApiKey ? '•••••••••••• (stored on server)' : 'Enter optional INFERENCE_API_KEY'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="gpu-rate" className="block text-xs font-medium text-zinc-300">
                GPU Hourly Rate (USD/hr, for real cost tracking)
              </label>
              <input
                id="gpu-rate"
                type="number"
                min={0}
                max={50}
                step={0.01}
                value={gpuHourlyRateUsd}
                onChange={(e) => setGpuHourlyRateUsd(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3.5 font-mono text-sm text-zinc-100 tabular-nums focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ttl-minutes" className="block text-xs font-medium text-zinc-300">
                Temp Upload Auto-Delete TTL (minutes)
              </label>
              <input
                id="ttl-minutes"
                type="number"
                min={5}
                max={240}
                value={ttlMinutes}
                onChange={(e) => setTtlMinutes(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-[#090A0F] px-3.5 font-mono text-sm text-zinc-100 tabular-nums focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-zinc-800 bg-[#090A0F] px-4 py-2.5 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={autoDeleteLocalUploads}
              onChange={(e) => setAutoDeleteLocalUploads(e.target.checked)}
              className="h-4 w-4 rounded accent-violet-500"
            />
            <span>Automatically delete temporary face and video uploads immediately after job forwarding/completion</span>
          </label>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveConfig(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save & Verify Connection'}</span>
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} />
              <span>Ping Health</span>
            </button>
          </div>
        </div>

        {/* Live Diagnostics Panel */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-[#0D0F14] p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-zinc-100">Backend Diagnostics</h2>
            {backendHealth?.connected ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                <XCircle className="h-4 w-4" /> Disconnected
              </span>
            )}
          </div>

          {backendHealth?.connected ? (
            <div className="space-y-3 border-t border-zinc-800 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Acceleration</span>
                <span className="font-mono text-zinc-100">
                  {backendHealth.gpu_accelerated ? 'NVIDIA CUDA GPU' : 'CPU Fallback'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">ONNX Providers</span>
                <span className="font-mono text-zinc-100">
                  {backendHealth.execution_providers?.join(', ') || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Face Detector</span>
                <span className="text-zinc-100">{backendHealth.detector || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Backend FFmpeg</span>
                <span className="text-zinc-100">{backendHealth.ffmpeg_available ? 'Available' : 'Missing'}</span>
              </div>

              {backendHealth.models && backendHealth.models.length > 0 && (
                <div className="border-t border-zinc-800 pt-3">
                  <p className="font-medium text-zinc-300">Model Checkpoints in MODELS_DIR</p>
                  <ul className="mt-2 space-y-2">
                    {backendHealth.models.map((m) => (
                      <li key={m.id} className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">{m.name}</span>
                        <span className={m.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                          {m.weights_present ? 'Weights Loaded' : 'Weights Missing'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-[#090A0F] p-4 text-xs leading-relaxed text-zinc-400">
              <p className="flex items-center gap-2 font-medium text-zinc-200">
                <Cpu className="h-4 w-4 text-blue-400" />
                <span>Self-Hosted GPU Quick Start</span>
              </p>
              <p className="mt-2">{backendHealth?.message || 'Enter your FastAPI server URL and click Save.'}</p>
              <pre className="mt-3 overflow-x-auto rounded-lg border border-zinc-800 bg-black p-3 font-mono text-[11px] text-zinc-300">
{`cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000`}
              </pre>
            </div>
          )}

          <div className="flex items-start gap-2.5 border-t border-zinc-800 pt-4 text-xs text-zinc-400">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
            <span>
              SSRF protections block cloud metadata endpoints (169.254.169.254) and non-HTTP schemes. Set{' '}
              <code className="font-mono text-zinc-300">ALLOW_LOCAL_INFERENCE=false</code> in production cloud deployments
              to restrict private network addresses.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
