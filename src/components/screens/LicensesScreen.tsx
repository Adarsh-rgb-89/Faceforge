import React from 'react';
import {AlertTriangle, CheckCircle2, ExternalLink, Scale} from 'lucide-react';

interface LicenseEntry {
  component: string;
  role: string;
  codeLicense: string;
  weightsLicense: string;
  commercialSafe: boolean;
  notes: string;
  url: string;
}

const LICENSE_AUDIT: LicenseEntry[] = [
  {
    component: 'FaceForge AI (Web + FastAPI Backend)',
    role: 'Studio UI, Media Proxy, Pipeline Orchestrator',
    codeLicense: 'MIT',
    weightsLicense: 'No weights bundled',
    commercialSafe: true,
    notes: 'Full repository code is MIT-licensed. Restricted checkpoints are never distributed.',
    url: 'https://opensource.org/license/mit',
  },
  {
    component: 'OpenCV & OpenCV Zoo YuNet',
    role: 'Face Detection, 5-Point Landmarks & Affine Warping',
    codeLicense: 'Apache-2.0',
    weightsLicense: 'MIT (YuNet 2023mar)',
    commercialSafe: true,
    notes: 'Commercially usable face detection and LAB color-transfer blending pipeline.',
    url: 'https://github.com/opencv/opencv_zoo',
  },
  {
    component: 'ONNX Runtime (GPU / CPU)',
    role: 'Hardware-Accelerated Neural Inference',
    codeLicense: 'MIT',
    weightsLicense: 'Runtime engine only',
    commercialSafe: true,
    notes: 'Executes CUDA, CoreML, and CPU ONNX models with replaceable provider architecture.',
    url: 'https://onnxruntime.ai',
  },
  {
    component: 'FFmpeg / FFprobe',
    role: 'Media Probing, Frame Extraction, H.264/AAC Encoding',
    codeLicense: 'LGPL v2.1+ / GPL (build-dependent)',
    weightsLicense: 'N/A',
    commercialSafe: true,
    notes: 'Preserves aspect ratio, audio streams, and AI-disclosure metadata. Respect LGPL/GPL when redistributing binaries.',
    url: 'https://ffmpeg.org/legal.html',
  },
  {
    component: 'Custom ONNX Provider (User-Supplied)',
    role: 'Production Face Embedding & Swapper Checkpoints',
    codeLicense: 'MIT (Adapter)',
    weightsLicense: 'User-Supplied (Apache-2.0 / MIT / Proprietary)',
    commercialSafe: true,
    notes: 'Recommended commercial path: supply your own licensed or self-trained ONNX swapper and embedder checkpoints.',
    url: 'https://onnx.ai',
  },
  {
    component: 'InsightFace (buffalo_l / inswapper_128)',
    role: 'Optional Research Face Swapper',
    codeLicense: 'MIT (Library Code)',
    weightsLicense: 'Non-Commercial Research Only',
    commercialSafe: false,
    notes: 'CRITICAL: Open-source code does NOT make InsightFace pretrained checkpoints commercial. Requires non-commercial attestation.',
    url: 'https://github.com/deepinsight/insightface',
  },
  {
    component: 'FaceFusion (Architecture Reference)',
    role: 'Evaluated Pipeline Patterns',
    codeLicense: 'MIT',
    weightsLicense: 'Mixed / Upstream Non-Commercial Restrictions',
    commercialSafe: false,
    notes: 'Evaluated for temporal smoothing and occlusion masking concepts; bundled model weights carry upstream restrictions.',
    url: 'https://github.com/facefusion/facefusion',
  },
];

export const LicensesScreen: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-zinc-100">About &amp; Open-Source Licenses</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Open-source code licenses do not automatically extend to pretrained neural network weights. FaceForge AI
          enforces strict separation between code and user-supplied checkpoints.
        </p>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#0D0F14] overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-zinc-800 px-5 py-4">
          <Scale className="h-5 w-5 text-violet-400" />
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Component &amp; Model Checkpoint License Audit
          </h2>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {LICENSE_AUDIT.map((item) => (
            <div key={item.component} className="grid gap-3 p-5 md:grid-cols-12 md:items-center">
              <div className="md:col-span-4">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-zinc-100 hover:text-violet-300"
                >
                  <span>{item.component}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
                </a>
                <p className="mt-0.5 text-xs text-zinc-400">{item.role}</p>
              </div>

              <div className="md:col-span-3 text-xs">
                <p className="text-zinc-400">
                  Code: <span className="font-mono text-zinc-200">{item.codeLicense}</span>
                </p>
                <p className="mt-0.5 text-zinc-400">
                  Weights: <span className="font-mono text-zinc-200">{item.weightsLicense}</span>
                </p>
              </div>

              <div className="md:col-span-2">
                {item.commercialSafe ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Commercial-Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                    <AlertTriangle className="h-4 w-4" /> Non-Commercial Weights
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-zinc-400 md:col-span-3">{item.notes}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-[#0B0D12] p-6">
        <h2 className="font-display text-base font-semibold text-zinc-100">Privacy, Safety &amp; Free Mode Pledge</h2>
        <ul className="mt-3 space-y-2 text-sm text-zinc-400">
          <li>1. Zero subscriptions, watermarks, or artificial feature gates—connect any compatible GPU server.</li>
          <li>2. Mandatory consent attestation before inference; non-consensual intimate imagery is blocked.</li>
          <li>3. Ephemeral temporary storage with automatic TTL deletion and immediate user purge controls.</li>
        </ul>
      </div>
    </div>
  );
};
