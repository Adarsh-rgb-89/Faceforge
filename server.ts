import crypto from 'crypto';
import {execFile} from 'child_process';
import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'fs';
import multer from 'multer';
import os from 'os';
import path from 'path';
import {Readable} from 'stream';
import {promisify} from 'util';
import {createServer as createViteServer} from 'vite';

dotenv.config();

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_MB = Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB || 250), 10), 2048);
const DEFAULT_TTL_MINUTES = Math.min(Math.max(Number(process.env.TEMP_FILE_TTL_MINUTES || 30), 5), 240);
const ALLOW_LOCAL_INFERENCE = (process.env.ALLOW_LOCAL_INFERENCE ?? 'true').toLowerCase() === 'true';

const TEMP_ROOT = path.resolve(os.tmpdir(), 'faceforge-ai-uploads');
fs.mkdirSync(TEMP_ROOT, {recursive: true});

interface MediaRecord {
  id: string;
  kind: 'face' | 'video';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  filePath: string;
  createdAt: number;
  expiresAt: number;
  metadata: Record<string, unknown>;
  keyframes?: string[];
}

interface BackendRuntimeConfig {
  backendUrl: string;
  apiKey: string;
  gpuHourlyRateUsd: number;
  ttlMinutes: number;
  autoDeleteLocalUploads: boolean;
}

interface TrackedJob {
  id: string;
  createdAt: string;
  faceMediaId: string;
  videoMediaId: string;
  targetFaceIndex: number;
  resolution: '720p' | '1080p' | 'original';
  aiDisclosure: boolean;
  consentConfirmed: boolean;
  authorizationType: string;
  backendUrl: string;
}

const mediaRegistry = new Map<string, MediaRecord>();
const jobRegistry = new Map<string, TrackedJob>();

const runtimeConfig: BackendRuntimeConfig = {
  backendUrl: (process.env.INFERENCE_BACKEND_URL || '').trim().replace(/\/+$/, ''),
  apiKey: (process.env.INFERENCE_API_KEY || '').trim(),
  gpuHourlyRateUsd: 0.45,
  ttlMinutes: DEFAULT_TTL_MINUTES,
  autoDeleteLocalUploads: true,
};

function safeResolveInTemp(filename: string): string {
  const safeName = path.basename(filename);
  const resolved = path.resolve(TEMP_ROOT, safeName);
  if (!resolved.startsWith(TEMP_ROOT + path.sep)) {
    throw new Error('Invalid temporary file path');
  }
  return resolved;
}

function removeMediaRecord(id: string): boolean {
  const rec = mediaRegistry.get(id);
  if (!rec) return false;
  try {
    if (fs.existsSync(rec.filePath)) {
      fs.unlinkSync(rec.filePath);
    }
  } catch {
    // Ignore unlink errors during cleanup
  }
  mediaRegistry.delete(id);
  return true;
}

// Background automatic deletion sweeper for temporary files
setInterval(() => {
  const now = Date.now();
  for (const [id, rec] of mediaRegistry.entries()) {
    if (now >= rec.expiresAt) {
      removeMediaRecord(id);
    }
  }
}, 60_000).unref();

function validateBackendUrl(rawUrl: string): {valid: boolean; normalized?: string; reason?: string} {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return {valid: true, normalized: ''};
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {valid: false, reason: 'Invalid URL format. Include http:// or https://.'};
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {valid: false, reason: 'Only http:// and https:// inference endpoints are supported.'};
  }

  const host = parsed.hostname.toLowerCase();
  // Always block cloud instance metadata endpoints and zero-network
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0' ||
    host === 'metadata.google.internal'
  ) {
    return {valid: false, reason: 'Link-local and metadata addresses are blocked for security.'};
  }

  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isLocalHost && !ALLOW_LOCAL_INFERENCE) {
    return {
      valid: false,
      reason: 'Local/private inference hosts are disabled by server policy (ALLOW_LOCAL_INFERENCE=false).',
    };
  }

  return {valid: true, normalized: `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`};
}

async function detectMagicBytes(filePath: string): Promise<'jpeg' | 'png' | 'webp' | 'mp4_mov' | 'unknown'> {
  const fd = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const {bytesRead} = await fd.read(buf, 0, 16, 0);
    if (bytesRead < 8) return 'unknown';

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    // WEBP: RIFF....WEBP
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
      return 'webp';
    }
    // MP4 / MOV ISO BMFF: offset 4..8 == 'ftyp' or 'moov' or 'mdat' or 'wide'
    const box = buf.subarray(4, 8).toString('ascii');
    if (box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free') {
      return 'mp4_mov';
    }
    return 'unknown';
  } finally {
    await fd.close();
  }
}

async function probeMedia(filePath: string): Promise<Record<string, unknown>> {
  const {stdout} = await execFileAsync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    {timeout: 15_000}
  );
  return JSON.parse(stdout) as Record<string, unknown>;
}

async function extractVideoKeyframes(filePath: string, durationSec: number): Promise<string[]> {
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0.2 ? durationSec : 1;
  const timestamps = [0.05, 0.25, 0.55, 0.85].map((ratio) =>
    Math.max(0, Math.min(safeDuration - 0.05, safeDuration * ratio)).toFixed(2)
  );
  const frames: string[] = [];

  for (const ts of timestamps) {
    try {
      const {stdout} = await execFileAsync(
        'ffmpeg',
        [
          '-ss',
          ts,
          '-i',
          filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=480:-2',
          '-q:v',
          '4',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          'pipe:1',
        ],
        {encoding: 'buffer', maxBuffer: 5 * 1024 * 1024, timeout: 10_000}
      );
      if (Buffer.isBuffer(stdout) && stdout.length > 0) {
        frames.push(`data:image/jpeg;base64,${stdout.toString('base64')}`);
      }
    } catch {
      // Skip frame if seeking near end fails
    }
  }
  return frames;
}

async function extractFrameAtTimestamp(filePath: string, timestampSec: number): Promise<Buffer> {
  const ts = Math.max(0, timestampSec).toFixed(2);
  const {stdout} = await execFileAsync(
    'ffmpeg',
    ['-ss', ts, '-i', filePath, '-frames:v', '1', '-q:v', '2', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'],
    {encoding: 'buffer', maxBuffer: 12 * 1024 * 1024, timeout: 15_000}
  );
  return stdout;
}

function buildBackendHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {...extra};
  if (runtimeConfig.apiKey) {
    headers['Authorization'] = `Bearer ${runtimeConfig.apiKey}`;
  }
  return headers;
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TEMP_ROOT),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  // Local FFmpeg & server status
  app.get('/api/system/capabilities', async (_req: Request, res: Response) => {
    let ffmpegAvailable = false;
    let ffmpegVersion = '';
    try {
      const {stdout} = await execFileAsync('ffmpeg', ['-version'], {timeout: 3000});
      ffmpegAvailable = true;
      ffmpegVersion = stdout.split('\n')[0] || 'ffmpeg available';
    } catch {
      ffmpegAvailable = false;
    }

    res.json({
      ffmpegAvailable,
      ffmpegVersion,
      maxUploadMb: MAX_UPLOAD_MB,
      ttlMinutes: runtimeConfig.ttlMinutes,
      allowLocalInference: ALLOW_LOCAL_INFERENCE,
      activeTempFiles: mediaRegistry.size,
      backendConfigured: Boolean(runtimeConfig.backendUrl),
    });
  });

  // Get sanitized backend settings (never returns API key!)
  app.get('/api/backend/config', (_req: Request, res: Response) => {
    res.json({
      backendUrl: runtimeConfig.backendUrl,
      hasApiKey: Boolean(runtimeConfig.apiKey),
      gpuHourlyRateUsd: runtimeConfig.gpuHourlyRateUsd,
      ttlMinutes: runtimeConfig.ttlMinutes,
      autoDeleteLocalUploads: runtimeConfig.autoDeleteLocalUploads,
      allowLocalInference: ALLOW_LOCAL_INFERENCE,
    });
  });

  // Update backend settings safely
  app.post('/api/backend/config', (req: Request, res: Response) => {
    const {backendUrl, apiKey, clearApiKey, gpuHourlyRateUsd, ttlMinutes, autoDeleteLocalUploads} = req.body ?? {};

    if (typeof backendUrl === 'string') {
      const check = validateBackendUrl(backendUrl);
      if (!check.valid) {
        res.status(400).json({error: check.reason});
        return;
      }
      runtimeConfig.backendUrl = check.normalized || '';
    }

    if (clearApiKey === true) {
      runtimeConfig.apiKey = '';
    } else if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
      runtimeConfig.apiKey = apiKey.trim();
    }

    if (typeof gpuHourlyRateUsd === 'number' && Number.isFinite(gpuHourlyRateUsd) && gpuHourlyRateUsd >= 0 && gpuHourlyRateUsd <= 50) {
      runtimeConfig.gpuHourlyRateUsd = Number(gpuHourlyRateUsd.toFixed(4));
    }

    if (typeof ttlMinutes === 'number' && Number.isFinite(ttlMinutes) && ttlMinutes >= 5 && ttlMinutes <= 240) {
      runtimeConfig.ttlMinutes = Math.round(ttlMinutes);
    }

    if (typeof autoDeleteLocalUploads === 'boolean') {
      runtimeConfig.autoDeleteLocalUploads = autoDeleteLocalUploads;
    }

    res.json({
      backendUrl: runtimeConfig.backendUrl,
      hasApiKey: Boolean(runtimeConfig.apiKey),
      gpuHourlyRateUsd: runtimeConfig.gpuHourlyRateUsd,
      ttlMinutes: runtimeConfig.ttlMinutes,
      autoDeleteLocalUploads: runtimeConfig.autoDeleteLocalUploads,
    });
  });

  // Ping external GPU inference backend /health
  app.get('/api/backend/health', async (_req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.json({
        configured: false,
        connected: false,
        message: 'No external GPU inference backend URL configured yet.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(`${runtimeConfig.backendUrl}/health`, {
        method: 'GET',
        headers: buildBackendHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!upstream.ok) {
        res.json({
          configured: true,
          connected: false,
          statusCode: upstream.status,
          message: `Inference backend responded with HTTP ${upstream.status}`,
        });
        return;
      }

      const data = await upstream.json();
      res.json({
        configured: true,
        connected: true,
        ...data,
      });
    } catch (err) {
      clearTimeout(timer);
      res.json({
        configured: true,
        connected: false,
        message: err instanceof Error ? err.message : 'Unable to reach inference backend',
      });
    }
  });

  // Upload & inspect source face image
  app.post('/api/media/upload-face', uploadMiddleware.single('file'), async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({error: 'No image file provided.'});
      return;
    }

    const safePath = safeResolveInTemp(file.filename);
    try {
      const kind = await detectMagicBytes(safePath);
      if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') {
        fs.unlinkSync(safePath);
        res.status(400).json({error: 'Unsupported image format. Please upload a valid JPEG, PNG, or WebP portrait.'});
        return;
      }

      const probe = await probeMedia(safePath);
      const streams = Array.isArray(probe.streams) ? (probe.streams as Array<Record<string, unknown>>) : [];
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const width = Number(videoStream?.width || 0);
      const height = Number(videoStream?.height || 0);

      if (width < 64 || height < 64) {
        fs.unlinkSync(safePath);
        res.status(400).json({error: 'Image resolution is too small (minimum 64x64 pixels).'});
        return;
      }

      const id = crypto.randomUUID();
      const now = Date.now();
      const expiresAt = now + runtimeConfig.ttlMinutes * 60_000;
      const record: MediaRecord = {
        id,
        kind: 'face',
        originalName: path.basename(file.originalname),
        mimeType: file.mimetype || `image/${kind}`,
        sizeBytes: file.size,
        filePath: safePath,
        createdAt: now,
        expiresAt,
        metadata: {
          width,
          height,
          format: kind.toUpperCase(),
        },
      };
      mediaRegistry.set(id, record);

      res.json({
        id: record.id,
        kind: record.kind,
        originalName: record.originalName,
        sizeBytes: record.sizeBytes,
        expiresAt: record.expiresAt,
        metadata: record.metadata,
      });
    } catch (err) {
      if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
      res.status(500).json({error: err instanceof Error ? err.message : 'Failed to inspect uploaded face image.'});
    }
  });

  // Upload & inspect MP4/MOV video with real FFprobe + keyframe extraction
  app.post('/api/media/upload-video', uploadMiddleware.single('file'), async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({error: 'No video file provided.'});
      return;
    }

    const safePath = safeResolveInTemp(file.filename);
    try {
      const kind = await detectMagicBytes(safePath);
      if (kind !== 'mp4_mov') {
        fs.unlinkSync(safePath);
        res.status(400).json({error: 'Unsupported video container. Please upload a valid MP4 or MOV file.'});
        return;
      }

      const probe = await probeMedia(safePath);
      const streams = Array.isArray(probe.streams) ? (probe.streams as Array<Record<string, unknown>>) : [];
      const format = (probe.format as Record<string, unknown>) || {};
      const videoStream = streams.find((s) => s.codec_type === 'video');
      const audioStream = streams.find((s) => s.codec_type === 'audio');

      if (!videoStream) {
        fs.unlinkSync(safePath);
        res.status(400).json({error: 'Uploaded file does not contain a valid video stream.'});
        return;
      }

      const width = Number(videoStream.width || 0);
      const height = Number(videoStream.height || 0);
      const durationSec = Number(format.duration || videoStream.duration || 0);
      const rateParts = String(videoStream.r_frame_rate || '30/1').split('/');
      const fps =
        rateParts.length === 2 && Number(rateParts[1]) > 0
          ? Number((Number(rateParts[0]) / Number(rateParts[1])).toFixed(2))
          : 30;
      const estimatedFrames = Math.max(1, Math.round(durationSec * fps));
      const keyframes = await extractVideoKeyframes(safePath, durationSec);

      const id = crypto.randomUUID();
      const now = Date.now();
      const expiresAt = now + runtimeConfig.ttlMinutes * 60_000;
      const metadata = {
        width,
        height,
        fps,
        durationSeconds: Number(durationSec.toFixed(2)),
        estimatedFrames,
        videoCodec: String(videoStream.codec_name || 'unknown'),
        hasAudio: Boolean(audioStream),
        audioCodec: audioStream ? String(audioStream.codec_name || 'unknown') : null,
        aspectRatio: width > 0 && height > 0 ? `${width}:${height}` : 'unknown',
        container: path.extname(file.originalname).toUpperCase().replace('.', '') || 'MP4',
      };

      const record: MediaRecord = {
        id,
        kind: 'video',
        originalName: path.basename(file.originalname),
        mimeType: file.mimetype || 'video/mp4',
        sizeBytes: file.size,
        filePath: safePath,
        createdAt: now,
        expiresAt,
        metadata,
        keyframes,
      };
      mediaRegistry.set(id, record);

      res.json({
        id: record.id,
        kind: record.kind,
        originalName: record.originalName,
        sizeBytes: record.sizeBytes,
        expiresAt: record.expiresAt,
        metadata: record.metadata,
        keyframes,
      });
    } catch (err) {
      if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
      res.status(500).json({error: err instanceof Error ? err.message : 'Failed to inspect video with FFprobe.'});
    }
  });

  // Delete temporary uploaded media immediately
  app.delete('/api/media/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const removed = removeMediaRecord(id);
    res.json({removed, id});
  });

  // Detect faces in uploaded video frame or source image via connected FastAPI backend
  app.post('/api/inference/detect-faces', async (req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.status(503).json({
        error: 'External GPU inference backend is not configured. Open Settings to connect your FastAPI GPU server.',
        backendRequired: true,
      });
      return;
    }

    const {videoMediaId, faceMediaId, timestampSec = 0.5} = req.body ?? {};
    const targetId = typeof videoMediaId === 'string' ? videoMediaId : typeof faceMediaId === 'string' ? faceMediaId : '';
    const record = mediaRegistry.get(targetId);
    if (!record || !fs.existsSync(record.filePath)) {
      res.status(404).json({error: 'Uploaded media expired or not found. Please re-upload.'});
      return;
    }

    try {
      let frameBuffer: Buffer;
      let frameBase64: string;
      if (record.kind === 'video') {
        frameBuffer = await extractFrameAtTimestamp(record.filePath, Number(timestampSec) || 0);
        frameBase64 = `data:image/jpeg;base64,${frameBuffer.toString('base64')}`;
      } else {
        frameBuffer = await fs.promises.readFile(record.filePath);
        frameBase64 = `data:${record.mimeType};base64,${frameBuffer.toString('base64')}`;
      }

      const form = new FormData();
      form.append('frame', new Blob([new Uint8Array(frameBuffer)], {type: 'image/jpeg'}), 'frame.jpg');

      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/detect-faces`, {
        method: 'POST',
        headers: buildBackendHeaders(),
        body: form,
      });

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({error: text || `Backend face detection returned HTTP ${upstream.status}`});
        return;
      }

      const data = (await upstream.json()) as Record<string, unknown>;
      res.json({
        ...data,
        analyzedFrameDataUrl: frameBase64,
        timestampSec: Number(timestampSec) || 0,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to communicate with inference backend.',
      });
    }
  });

  // Start real face swap job on connected FastAPI GPU backend
  app.post('/api/inference/jobs', async (req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.status(503).json({
        error: 'External GPU inference backend is not configured. Open Settings to connect your FastAPI GPU server.',
        backendRequired: true,
      });
      return;
    }

    const {
      faceMediaId,
      videoMediaId,
      targetFaceIndex = 0,
      resolution = '1080p',
      preserveAudio = true,
      temporalSmoothing = 0.65,
      colorTransfer = true,
      faceEnhancer = false,
      aiDisclosure = true,
      modelProvider = 'custom_onnx',
      consentConfirmed,
      authorizationType,
      allowNonCommercialModel = false,
    } = req.body ?? {};

    if (consentConfirmed !== true || typeof authorizationType !== 'string' || !authorizationType.trim()) {
      res.status(400).json({
        error: 'Explicit consent and media authorization attestation are required before processing.',
      });
      return;
    }

    const faceRecord = mediaRegistry.get(String(faceMediaId || ''));
    const videoRecord = mediaRegistry.get(String(videoMediaId || ''));

    if (!faceRecord || !fs.existsSync(faceRecord.filePath) || faceRecord.kind !== 'face') {
      res.status(404).json({error: 'Source face upload not found or expired.'});
      return;
    }
    if (!videoRecord || !fs.existsSync(videoRecord.filePath) || videoRecord.kind !== 'video') {
      res.status(404).json({error: 'Target video upload not found or expired.'});
      return;
    }

    try {
      const [faceBytes, videoBytes] = await Promise.all([
        fs.promises.readFile(faceRecord.filePath),
        fs.promises.readFile(videoRecord.filePath),
      ]);

      const form = new FormData();
      form.append('source_face', new Blob([new Uint8Array(faceBytes)], {type: faceRecord.mimeType}), faceRecord.originalName);
      form.append('target_video', new Blob([new Uint8Array(videoBytes)], {type: videoRecord.mimeType}), videoRecord.originalName);
      form.append('target_face_index', String(Number(targetFaceIndex) || 0));
      form.append('resolution', ['720p', '1080p', 'original'].includes(resolution) ? resolution : '1080p');
      form.append('preserve_audio', String(Boolean(preserveAudio)));
      form.append('temporal_smoothing', String(Math.min(1, Math.max(0, Number(temporalSmoothing) || 0.65))));
      form.append('color_transfer', String(Boolean(colorTransfer)));
      form.append('face_enhancer', String(Boolean(faceEnhancer)));
      form.append('ai_disclosure', String(Boolean(aiDisclosure)));
      form.append('model_provider', String(modelProvider || 'custom_onnx'));
      form.append('consent_confirmed', 'true');
      form.append('authorization_type', authorizationType.trim());
      form.append('allow_non_commercial_model', String(Boolean(allowNonCommercialModel)));
      form.append('gpu_hourly_rate_usd', String(runtimeConfig.gpuHourlyRateUsd));

      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/jobs`, {
        method: 'POST',
        headers: buildBackendHeaders(),
        body: form,
      });

      const bodyText = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({error: bodyText || `Inference backend rejected job (HTTP ${upstream.status})`});
        return;
      }

      const jobData = JSON.parse(bodyText) as {job_id?: string; id?: string} & Record<string, unknown>;
      const jobId = String(jobData.job_id || jobData.id || '');

      if (jobId) {
        jobRegistry.set(jobId, {
          id: jobId,
          createdAt: new Date().toISOString(),
          faceMediaId: faceRecord.id,
          videoMediaId: videoRecord.id,
          targetFaceIndex: Number(targetFaceIndex) || 0,
          resolution: ['720p', '1080p', 'original'].includes(resolution) ? resolution : '1080p',
          aiDisclosure: Boolean(aiDisclosure),
          consentConfirmed: true,
          authorizationType: authorizationType.trim(),
          backendUrl: runtimeConfig.backendUrl,
        });
      }

      // Auto-delete local temporary face image immediately after forwarding if configured
      if (runtimeConfig.autoDeleteLocalUploads) {
        removeMediaRecord(faceRecord.id);
      }

      res.json(jobData);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to submit job to external GPU backend.',
      });
    }
  });

  // Poll job status
  app.get('/api/inference/jobs/:id', async (req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.status(503).json({error: 'Inference backend not configured.'});
      return;
    }
    const jobId = encodeURIComponent(String(req.params.id || ''));
    try {
      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/jobs/${jobId}`, {
        headers: buildBackendHeaders(),
      });
      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({error: text});
        return;
      }
      const data = JSON.parse(text) as Record<string, unknown>;
      // Clean up local video temp file once job completes or fails
      if (
        runtimeConfig.autoDeleteLocalUploads &&
        (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled')
      ) {
        const tracked = jobRegistry.get(String(req.params.id || ''));
        if (tracked) {
          removeMediaRecord(tracked.videoMediaId);
        }
      }
      res.json(data);
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Failed to fetch job status.'});
    }
  });

  // Cancel job
  app.post('/api/inference/jobs/:id/cancel', async (req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.status(503).json({error: 'Inference backend not configured.'});
      return;
    }
    const jobId = encodeURIComponent(String(req.params.id || ''));
    try {
      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/jobs/${jobId}/cancel`, {
        method: 'POST',
        headers: buildBackendHeaders(),
      });
      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({error: text});
        return;
      }
      res.json(JSON.parse(text));
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Failed to cancel job.'});
    }
  });

  // Stream processed video result
  app.get('/api/inference/jobs/:id/result', async (req: Request, res: Response) => {
    if (!runtimeConfig.backendUrl) {
      res.status(503).json({error: 'Inference backend not configured.'});
      return;
    }
    const jobId = encodeURIComponent(String(req.params.id || ''));
    const headers = buildBackendHeaders();
    if (req.headers.range) {
      headers['Range'] = req.headers.range;
    }
    try {
      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/jobs/${jobId}/result`, {
        headers,
      });
      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status).json({error: 'Processed video result not available.'});
        return;
      }
      res.status(upstream.status);
      const ct = upstream.headers.get('content-type') || 'video/mp4';
      const cd = upstream.headers.get('content-disposition');
      const cl = upstream.headers.get('content-length');
      const cr = upstream.headers.get('content-range');
      res.setHeader('Content-Type', ct);
      if (cd) res.setHeader('Content-Disposition', cd);
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);
      res.setHeader('Accept-Ranges', 'bytes');

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.pipe(res);
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Failed to stream processed video.'});
    }
  });

  // Delete job and remote temp files
  app.delete('/api/inference/jobs/:id', async (req: Request, res: Response) => {
    const rawId = String(req.params.id || '');
    const tracked = jobRegistry.get(rawId);
    if (tracked) {
      removeMediaRecord(tracked.faceMediaId);
      removeMediaRecord(tracked.videoMediaId);
      jobRegistry.delete(rawId);
    }
    if (!runtimeConfig.backendUrl) {
      res.json({deleted: true});
      return;
    }
    try {
      const upstream = await fetch(`${runtimeConfig.backendUrl}/api/v1/jobs/${encodeURIComponent(rawId)}`, {
        method: 'DELETE',
        headers: buildBackendHeaders(),
      });
      res.json({deleted: upstream.ok});
    } catch {
      res.json({deleted: false});
    }
  });

  // Error handler for multer upload limits
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({error: `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`});
        return;
      }
      res.status(400).json({error: err.message});
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FaceForge AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FaceForge AI server:', err);
  process.exit(1);
});
