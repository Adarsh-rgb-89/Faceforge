import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  Film,
  Home,
  ScanFace,
  Settings,
  Sliders,
  SplitSquareHorizontal,
  Upload,
  Download,
} from 'lucide-react';
import {OfflineIndicator} from './components/OfflineIndicator';
import {CompareScreen} from './components/screens/CompareScreen';
import {ExportScreen} from './components/screens/ExportScreen';
import {HomeScreen} from './components/screens/HomeScreen';
import {LicensesScreen} from './components/screens/LicensesScreen';
import {ProcessingScreen} from './components/screens/ProcessingScreen';
import {SettingsScreen} from './components/screens/SettingsScreen';
import {StudioScreen} from './components/screens/StudioScreen';
import {TargetFaceScreen} from './components/screens/TargetFaceScreen';
import {UploadFaceScreen} from './components/screens/UploadFaceScreen';
import {UploadVideoScreen} from './components/screens/UploadVideoScreen';
import type {
  BackendConfig,
  BackendHealth,
  DetectedFace,
  JobStatus,
  ScreenId,
  SwapJobSettings,
  SystemCapabilities,
  UploadedFace,
  UploadedVideo,
} from './types/studio';

const DESKTOP_PRIMARY_NAV: {id: ScreenId; label: string}[] = [
  {id: 'home', label: 'Home'},
  {id: 'studio', label: 'Studio'},
  {id: 'processing', label: 'Jobs'},
  {id: 'settings', label: 'Settings'},
  {id: 'licenses', label: 'Licenses'},
];

const MOBILE_BOTTOM_NAV: {id: ScreenId; label: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'home', label: 'Home', icon: Home},
  {id: 'studio', label: 'Studio', icon: Sliders},
  {id: 'processing', label: 'Process', icon: Activity},
  {id: 'settings', label: 'Settings', icon: Settings},
];

const WORKFLOW_SUBNAV: {id: ScreenId; label: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'studio', label: 'Overview', icon: Sliders},
  {id: 'upload-face', label: 'Upload Face', icon: Upload},
  {id: 'upload-video', label: 'Upload Video', icon: Film},
  {id: 'target-face', label: 'Target Face', icon: ScanFace},
  {id: 'processing', label: 'Processing', icon: Activity},
  {id: 'compare', label: 'Compare', icon: SplitSquareHorizontal},
  {id: 'export', label: 'Export', icon: Download},
];

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [backendConfig, setBackendConfig] = useState<BackendConfig | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);

  const [uploadedFace, setUploadedFace] = useState<UploadedFace | null>(null);
  const [uploadedVideo, setUploadedVideo] = useState<UploadedVideo | null>(null);
  const [detectedFaces, setDetectedFaces] = useState<DetectedFace[]>([]);
  const [analyzedFrameUrl, setAnalyzedFrameUrl] = useState<string | null>(null);
  const [selectedFaceIndex, setSelectedFaceIndex] = useState<number>(0);
  const [activeJob, setActiveJob] = useState<JobStatus | null>(null);

  const [jobSettings, setJobSettings] = useState<SwapJobSettings>({
    resolution: '1080p',
    preserveAudio: true,
    temporalSmoothing: 0.65,
    colorTransfer: true,
    aiDisclosure: true,
    modelProvider: 'custom_onnx',
    allowNonCommercialModel: false,
    consentConfirmed: false,
    authorizationType: 'self_portrait',
  });

  const refreshHealth = useCallback(async () => {
    try {
      const [capRes, cfgRes, healthRes] = await Promise.all([
        fetch('/api/system/capabilities'),
        fetch('/api/backend/config'),
        fetch('/api/backend/health'),
      ]);
      if (capRes.ok) setCapabilities(await capRes.json());
      if (cfgRes.ok) setBackendConfig(await cfgRes.json());
      if (healthRes.ok) setBackendHealth(await healthRes.json());
    } catch {
      // Keep previous state on transient network failure
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  // Real polling when a GPU job is actively running
  useEffect(() => {
    if (!activeJob) return;
    if (activeJob.status === 'completed' || activeJob.status === 'failed' || activeJob.status === 'cancelled') {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/inference/jobs/${encodeURIComponent(activeJob.job_id)}`);
        if (res.ok) {
          const data = (await res.json()) as JobStatus;
          setActiveJob(data);
        }
      } catch {
        // Retry on next tick
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [activeJob]);

  const showWorkflowBar =
    screen === 'studio' ||
    screen === 'upload-face' ||
    screen === 'upload-video' ||
    screen === 'target-face' ||
    screen === 'processing' ||
    screen === 'compare' ||
    screen === 'export';

  return (
    <div className="min-h-screen bg-[#07080B] text-zinc-100 flex flex-col">
      {/* Top Bar Contract: Brand wordmark — Nav Links — 1 Primary Action */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#07080B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="font-display text-lg font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded"
          >
            FaceForge AI
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {DESKTOP_PRIMARY_NAV.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                    active
                      ? 'border-violet-500 text-zinc-50'
                      : 'border-transparent text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setScreen('studio')}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
            >
              Open Studio
            </button>
          </div>
        </div>
      </header>

      {/* Studio Sub-Navigation Toolbar */}
      {showWorkflowBar && (
        <div className="border-b border-zinc-800/70 bg-[#0A0C11]">
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6">
            {WORKFLOW_SUBNAV.map((step) => {
              const Icon = step.icon;
              const active = screen === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setScreen(step.id)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-violet-400' : 'text-zinc-500'}`} />
                  <span>{step.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-10">
        {screen === 'home' && (
          <HomeScreen
            onNavigate={setScreen}
            backendHealth={backendHealth}
            backendConfig={backendConfig}
            capabilities={capabilities}
            uploadedFace={uploadedFace}
            uploadedVideo={uploadedVideo}
            activeJob={activeJob}
            onRefreshHealth={refreshHealth}
          />
        )}

        {screen === 'studio' && (
          <StudioScreen
            uploadedFace={uploadedFace}
            uploadedVideo={uploadedVideo}
            detectedFaces={detectedFaces}
            selectedFaceIndex={selectedFaceIndex}
            backendHealth={backendHealth}
            settings={jobSettings}
            onUpdateSettings={(patch) => setJobSettings((prev) => ({...prev, ...patch}))}
            onJobStarted={(job) => setActiveJob(job)}
            onNavigate={setScreen}
          />
        )}

        {screen === 'upload-face' && (
          <UploadFaceScreen
            uploadedFace={uploadedFace}
            onFaceUploaded={(face) => setUploadedFace(face)}
            onFaceRemoved={() => setUploadedFace(null)}
            onNavigate={setScreen}
          />
        )}

        {screen === 'upload-video' && (
          <UploadVideoScreen
            uploadedVideo={uploadedVideo}
            onVideoUploaded={(video) => {
              setUploadedVideo(video);
              setDetectedFaces([]);
              setAnalyzedFrameUrl(null);
              setSelectedFaceIndex(0);
            }}
            onVideoRemoved={() => {
              setUploadedVideo(null);
              setDetectedFaces([]);
              setAnalyzedFrameUrl(null);
            }}
            onNavigate={setScreen}
          />
        )}

        {screen === 'target-face' && (
          <TargetFaceScreen
            uploadedVideo={uploadedVideo}
            backendHealth={backendHealth}
            detectedFaces={detectedFaces}
            analyzedFrameUrl={analyzedFrameUrl}
            selectedFaceIndex={selectedFaceIndex}
            onDetected={(faces, frameUrl) => {
              setDetectedFaces(faces);
              setAnalyzedFrameUrl(frameUrl);
            }}
            onSelectFace={setSelectedFaceIndex}
            onNavigate={setScreen}
          />
        )}

        {screen === 'processing' && (
          <ProcessingScreen
            activeJob={activeJob}
            onJobUpdated={(job) => setActiveJob(job)}
            onNavigate={setScreen}
          />
        )}

        {screen === 'compare' && (
          <CompareScreen uploadedVideo={uploadedVideo} activeJob={activeJob} onNavigate={setScreen} />
        )}

        {screen === 'export' && (
          <ExportScreen
            activeJob={activeJob}
            uploadedVideo={uploadedVideo}
            settings={jobSettings}
            onPurged={() => setActiveJob(null)}
            onNavigate={setScreen}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            backendConfig={backendConfig}
            backendHealth={backendHealth}
            onConfigSaved={(cfg) => setBackendConfig(cfg)}
            onRefreshHealth={refreshHealth}
          />
        )}

        {screen === 'licenses' && <LicensesScreen />}
      </main>

      {/* Desktop Footer */}
      <footer className="hidden border-t border-zinc-800/80 bg-[#07080B] py-5 md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-zinc-500">
          <span>FaceForge AI · MIT Open-Source Platform</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setScreen('licenses')} className="hover:text-zinc-300">
              Open-Source Licenses
            </button>
            <button type="button" onClick={() => setScreen('settings')} className="hover:text-zinc-300">
              GPU Backend Config
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (<= 15% viewport height with Top Bar) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 border-t border-zinc-800 bg-[#090A0F]/95 backdrop-blur-md md:hidden"
      >
        {MOBILE_BOTTOM_NAV.map((tab) => {
          const Icon = tab.icon;
          const active = screen === tab.id || (tab.id === 'studio' && showWorkflowBar && screen !== 'processing');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScreen(tab.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-violet-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        {/* Quick licenses link accessible on mobile via Home card or top bar? Let's keep 4 clean tabs and licenses reachable from Home & Settings */}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
