import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  OPEN_SOURCE_MODELS,
  OPEN_SUBSCRIPTION_PLANS,
  getOpenModelById,
  type OpenModelCategory,
  type OpenModelSpec,
} from '../../shared/openModelsCatalog.ts';

export type OpenJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'worker_offline';

export interface OpenGenerationJob {
  id: string;
  uid: string;
  email: string;
  category: OpenModelCategory;
  modelId: string;
  modelName: string;
  backend: OpenModelSpec['inferenceBackend'];
  workflow: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  width: number;
  height: number;
  steps?: number;
  seed?: number;
  durationSec?: number;
  voiceId?: string;
  language?: string;
  consentAccepted?: boolean;
  consentStatement?: string;
  status: OpenJobStatus;
  progress: number;
  retries: number;
  maxRetries: number;
  creditCost: number;
  workerPromptId?: string;
  outputUrl?: string;
  outputMime?: string;
  outputText?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OpenWorkerEndpointStatus {
  id: string;
  label: string;
  envVar: string;
  configured: boolean;
  online: boolean;
  latencyMs: number | null;
  vramFreeGb?: number | null;
  vramTotalGb?: number | null;
  detail: string;
}

interface PersistedOpenStore {
  jobs: OpenGenerationJob[];
  disabledModelIds: string[];
  adminCreditOverrides: Record<string, number>;
  abuseFlags: Array<{
    id: string;
    uid: string;
    reason: string;
    promptPreview: string;
    createdAt: string;
  }>;
  consentRecords: Array<{
    uid: string;
    kind: 'face_avatar' | 'voice_clone';
    subjectName: string;
    acceptedAt: string;
    ipHash: string;
  }>;
}

const STORE_FILE = path.resolve(process.cwd(), '.m2m-open-inference-store.json');

const BLOCKED_MODERATION_RE =
  /\b(csam|child\s*porn|deepfake\s+porn|non[- ]consensual\s+nude|bomb\s+making|suicide\s+instructions|steal\s+credit\s+card)\b/i;

const PRIVATE_IP_RE =
  /^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|192\.168\.|0\.|::1|fc00:|fe80:)/i;

function loadStore(): PersistedOpenStore {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<PersistedOpenStore>;
      return {
        jobs: Array.isArray(raw.jobs) ? raw.jobs.slice(-500) : [],
        disabledModelIds: Array.isArray(raw.disabledModelIds) ? raw.disabledModelIds : [],
        adminCreditOverrides:
          raw.adminCreditOverrides && typeof raw.adminCreditOverrides === 'object'
            ? raw.adminCreditOverrides
            : {},
        abuseFlags: Array.isArray(raw.abuseFlags) ? raw.abuseFlags.slice(-200) : [],
        consentRecords: Array.isArray(raw.consentRecords) ? raw.consentRecords.slice(-500) : [],
      };
    }
  } catch {
    // start fresh if unreadable
  }
  return {
    jobs: [],
    disabledModelIds: [],
    adminCreditOverrides: {},
    abuseFlags: [],
    consentRecords: [],
  };
}

let store: PersistedOpenStore = loadStore();

function saveStore() {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // keep in memory if filesystem is read-only
  }
}

function getWorkerBaseUrl(envVar: string): string {
  const raw = (process.env[envVar] || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    // Allow explicit operator-configured self-hosted worker origins only (never arbitrary user input).
    // Block cloud metadata IP unconditionally.
    if (parsed.hostname === '169.254.169.254' || parsed.hostname === 'metadata.google.internal') {
      return '';
    }
    if (
      process.env.ALLOW_PRIVATE_GPU_WORKERS !== 'true' &&
      PRIVATE_IP_RE.test(parsed.hostname) &&
      parsed.hostname !== 'localhost'
    ) {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function getWorkerAuthHeaders(): Record<string, string> {
  const token = (process.env.OPEN_WORKER_AUTH_TOKEN || '').trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function probeEndpoint(
  id: string,
  label: string,
  envVar: string,
  healthPath: string
): Promise<OpenWorkerEndpointStatus> {
  const baseUrl = getWorkerBaseUrl(envVar);
  if (!baseUrl) {
    return {
      id,
      label,
      envVar,
      configured: false,
      online: false,
      latencyMs: null,
      detail: `Set ${envVar} in server environment to connect your self-hosted worker.`,
    };
  }
  const started = Date.now();
  try {
    const resp = await fetch(`${baseUrl}${healthPath}`, {
      headers: getWorkerAuthHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    const latencyMs = Date.now() - started;
    if (!resp.ok) {
      return {
        id,
        label,
        envVar,
        configured: true,
        online: false,
        latencyMs,
        detail: `Worker responded HTTP ${resp.status}. Verify bearer token and health endpoint.`,
      };
    }
    let vramFreeGb: number | null = null;
    let vramTotalGb: number | null = null;
    try {
      const json = (await resp.json()) as {
        system?: { vram_free?: number; vram_total?: number };
        devices?: Array<{ vram_free?: number; vram_total?: number }>;
        vram_free_gb?: number;
        vram_total_gb?: number;
      };
      if (typeof json.vram_free_gb === 'number') vramFreeGb = json.vram_free_gb;
      if (typeof json.vram_total_gb === 'number') vramTotalGb = json.vram_total_gb;
      const dev0 = json.devices?.[0];
      if (dev0 && typeof dev0.vram_free === 'number') {
        vramFreeGb = Math.round((dev0.vram_free / 1024 ** 3) * 10) / 10;
      }
      if (dev0 && typeof dev0.vram_total === 'number') {
        vramTotalGb = Math.round((dev0.vram_total / 1024 ** 3) * 10) / 10;
      }
    } catch {
      // plain OK health response is fine
    }
    return {
      id,
      label,
      envVar,
      configured: true,
      online: true,
      latencyMs,
      vramFreeGb,
      vramTotalGb,
      detail: 'Connected & ready for zero-API-key self-hosted inference.',
    };
  } catch {
    return {
      id,
      label,
      envVar,
      configured: true,
      online: false,
      latencyMs: Date.now() - started,
      detail: 'Worker unreachable or timed out.',
    };
  }
}

export async function getAllWorkersStatus(): Promise<OpenWorkerEndpointStatus[]> {
  return Promise.all([
    probeEndpoint('comfyui', 'ComfyUI GPU Worker (SDXL / FLUX / Wan / LTX)', 'COMFYUI_BASE_URL', '/system_stats'),
    probeEndpoint('kokoro_tts', 'Open TTS Worker (Kokoro / Piper)', 'OPEN_TTS_BASE_URL', '/health'),
    probeEndpoint('faster_whisper', 'Open STT Worker (Faster-Whisper)', 'OPEN_WHISPER_BASE_URL', '/health'),
    probeEndpoint('avatar', 'Avatar & Lip-Sync Worker (MuseTalk / LivePortrait)', 'OPEN_AVATAR_BASE_URL', '/health'),
    probeEndpoint('ollama', 'Self-Hosted LLM Worker (Ollama)', 'OPEN_LLM_BASE_URL', '/api/tags'),
  ]);
}

export function getPublicModelsState() {
  return {
    models: OPEN_SOURCE_MODELS.map((m) => ({
      ...m,
      enabledByAdmin: !store.disabledModelIds.includes(m.id),
    })),
    plans: OPEN_SUBSCRIPTION_PLANS,
    zeroApiKeyReady: true,
    localBrowserModelsReady: true,
  };
}

export function checkPromptSafety(uid: string, prompt: string): { ok: boolean; reason?: string } {
  if (BLOCKED_MODERATION_RE.test(prompt)) {
    store.abuseFlags.push({
      id: `flag_${crypto.randomBytes(6).toString('hex')}`,
      uid,
      reason: 'Blocked safety moderation keyword',
      promptPreview: prompt.slice(0, 100),
      createdAt: new Date().toISOString(),
    });
    saveStore();
    return {
      ok: false,
      reason: 'Prompt rejected by M2M AI safety & legal moderation policy.',
    };
  }
  return { ok: true };
}

export function recordLikenessConsent(params: {
  uid: string;
  kind: 'face_avatar' | 'voice_clone';
  subjectName: string;
  ip: string;
}) {
  const ipHash = crypto.createHash('sha256').update(params.ip || 'unknown').digest('hex').slice(0, 16);
  store.consentRecords.push({
    uid: params.uid,
    kind: params.kind,
    subjectName: params.subjectName.slice(0, 120),
    acceptedAt: new Date().toISOString(),
    ipHash,
  });
  saveStore();
}

export function hasRecentConsent(uid: string, kind: 'face_avatar' | 'voice_clone'): boolean {
  return store.consentRecords.some((r) => r.uid === uid && r.kind === kind);
}

export function getUserCreditsBalance(uid: string, defaultMonthlyCredits: number): number {
  const used = store.jobs
    .filter((j) => j.uid === uid && j.status === 'completed')
    .reduce((acc, j) => acc + j.creditCost, 0);
  const override = store.adminCreditOverrides[uid];
  const allowance = typeof override === 'number' ? override : defaultMonthlyCredits;
  return Math.max(0, allowance - used);
}

export function listUserJobs(uid: string, limit = 40): OpenGenerationJob[] {
  return store.jobs
    .filter((j) => j.uid === uid)
    .slice(-Math.min(Math.max(limit, 1), 100))
    .reverse();
}

export function deleteUserJob(uid: string, jobId: string): boolean {
  const before = store.jobs.length;
  store.jobs = store.jobs.filter((j) => !(j.uid === uid && j.id === jobId));
  if (store.jobs.length !== before) {
    saveStore();
    return true;
  }
  return false;
}

export function deleteAllUserData(uid: string): { deletedJobs: number; deletedConsents: number } {
  const jobsBefore = store.jobs.length;
  const consentsBefore = store.consentRecords.length;
  store.jobs = store.jobs.filter((j) => j.uid !== uid);
  store.consentRecords = store.consentRecords.filter((r) => r.uid !== uid);
  delete store.adminCreditOverrides[uid];
  saveStore();
  return {
    deletedJobs: jobsBefore - store.jobs.length,
    deletedConsents: consentsBefore - store.consentRecords.length,
  };
}

function buildComfyUiImageWorkflow(job: OpenGenerationJob): Record<string, unknown> {
  const seed = typeof job.seed === 'number' ? job.seed : Math.floor(Math.random() * 2_000_000_000);
  const steps = job.modelId === 'flux-1-schnell' ? 4 : Math.min(Math.max(job.steps || 24, 4), 50);
  const cfg = job.modelId === 'flux-1-schnell' ? 1.0 : 6.5;
  const ckptName =
    job.modelId === 'flux-1-schnell'
      ? process.env.COMFYUI_FLUX_MODEL || 'flux1-schnell-fp8.safetensors'
      : process.env.COMFYUI_SDXL_MODEL || 'sd_xl_base_1.0.safetensors';

  return {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps,
        cfg,
        sampler_name: job.modelId === 'flux-1-schnell' ? 'euler' : 'dpmpp_2m',
        scheduler: 'normal',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckptName } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width: job.width, height: job.height, batch_size: 1 } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: job.prompt, clip: ['4', 1] } },
    '7': {
      class_type: 'CLIPTextEncode',
      inputs: { text: job.negativePrompt || 'blurry, distorted, low quality, watermark', clip: ['4', 1] },
    },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: `m2m_${job.id}`, images: ['8', 0] } },
  };
}

export async function createAndDispatchOpenJob(params: {
  uid: string;
  email: string;
  modelId: string;
  workflow: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  width: number;
  height: number;
  steps?: number;
  seed?: number;
  durationSec?: number;
  voiceId?: string;
  language?: string;
  consentAccepted?: boolean;
  consentStatement?: string;
  clientIp: string;
}): Promise<OpenGenerationJob> {
  const model = getOpenModelById(params.modelId);
  if (!model) {
    throw Object.assign(new Error('Requested open-source model was not found in registry.'), { statusCode: 400 });
  }
  if (store.disabledModelIds.includes(model.id)) {
    throw Object.assign(new Error(`${model.name} is currently disabled by administrator policy.`), { statusCode: 403 });
  }

  const safety = checkPromptSafety(params.uid, params.prompt);
  if (!safety.ok) {
    throw Object.assign(new Error(safety.reason || 'Prompt blocked.'), { statusCode: 400 });
  }

  if ((model.category === 'avatar' && model.inferenceBackend !== 'browser_canvas') || params.workflow === 'voice_clone') {
    if (!params.consentAccepted) {
      throw Object.assign(
        new Error('Explicit likeness/voice authorization consent is required before running avatar or cloning jobs.'),
        { statusCode: 400 }
      );
    }
    recordLikenessConsent({
      uid: params.uid,
      kind: params.workflow === 'voice_clone' ? 'voice_clone' : 'face_avatar',
      subjectName: params.consentStatement || 'Authorized self likeness',
      ip: params.clientIp,
    });
  }

  const now = new Date().toISOString();
  const job: OpenGenerationJob = {
    id: `ojob_${crypto.randomBytes(6).toString('hex')}`,
    uid: params.uid,
    email: params.email,
    category: model.category,
    modelId: model.id,
    modelName: model.name,
    backend: model.inferenceBackend,
    workflow: params.workflow,
    prompt: params.prompt.slice(0, 2000),
    negativePrompt: params.negativePrompt?.slice(0, 600),
    aspectRatio: params.aspectRatio,
    width: params.width,
    height: params.height,
    steps: params.steps,
    seed: params.seed,
    durationSec: params.durationSec,
    voiceId: params.voiceId,
    language: params.language,
    consentAccepted: params.consentAccepted,
    consentStatement: params.consentStatement?.slice(0, 200),
    status: 'queued',
    progress: 0,
    retries: 0,
    maxRetries: 2,
    creditCost: model.creditCost,
    createdAt: now,
    updatedAt: now,
  };

  store.jobs.push(job);
  if (store.jobs.length > 500) store.jobs = store.jobs.slice(-500);
  saveStore();

  // Dispatch honestly to the configured self-hosted backend (never fabricate outputs!)
  if (model.inferenceBackend === 'comfyui') {
    const baseUrl = getWorkerBaseUrl('COMFYUI_BASE_URL');
    if (!baseUrl) {
      job.status = 'worker_offline';
      job.errorMessage = `Self-hosted ComfyUI GPU worker is not connected (COMFYUI_BASE_URL not configured). Deploy /self-hosted/docker-compose.yml on a GPU server to enable ${model.name}, or use the built-in Local Canvas / Free Motion engines.`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
    try {
      const workflowGraph =
        model.category === 'image'
          ? buildComfyUiImageWorkflow(job)
          : {
              // Template payload forwarded to your custom ComfyUI video worker wrapper
              m2m_video_request: {
                modelId: model.id,
                workflow: job.workflow,
                prompt: job.prompt,
                negativePrompt: job.negativePrompt,
                width: job.width,
                height: job.height,
                durationSec: job.durationSec || 5,
                seed: job.seed,
              },
            };

      const resp = await fetch(`${baseUrl}/prompt`, {
        method: 'POST',
        headers: getWorkerAuthHeaders(),
        body: JSON.stringify({ prompt: workflowGraph, client_id: job.id }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        throw new Error(`ComfyUI worker returned HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { prompt_id?: string };
      job.workerPromptId = data.prompt_id;
      job.status = 'processing';
      job.progress = 20;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = `Failed to dispatch to ComfyUI worker: ${err instanceof Error ? err.message : 'Network error'}`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
  }

  if (model.inferenceBackend === 'kokoro_tts' || model.inferenceBackend === 'piper_tts') {
    const baseUrl = getWorkerBaseUrl('OPEN_TTS_BASE_URL');
    if (!baseUrl) {
      job.status = 'worker_offline';
      job.errorMessage = `Self-hosted TTS worker is not connected (OPEN_TTS_BASE_URL not configured). Use the built-in Browser Web Speech synthesizer right now or launch Kokoro-FastAPI from /self-hosted/.`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
    try {
      const resp = await fetch(`${baseUrl}/v1/audio/speech`, {
        method: 'POST',
        headers: getWorkerAuthHeaders(),
        body: JSON.stringify({
          model: model.id === 'piper-tts' ? 'piper' : 'kokoro',
          input: job.prompt,
          voice: job.voiceId || 'af_heart',
          response_format: 'mp3',
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!resp.ok) {
        throw new Error(`TTS worker returned HTTP ${resp.status}`);
      }
      const audioBuf = Buffer.from(await resp.arrayBuffer());
      job.outputMime = resp.headers.get('content-type') || 'audio/mpeg';
      job.outputUrl = `data:${job.outputMime};base64,${audioBuf.toString('base64')}`;
      job.status = 'completed';
      job.progress = 100;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = `TTS worker error: ${err instanceof Error ? err.message : 'Unavailable'}`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
  }

  if (model.inferenceBackend === 'musetalk' || model.inferenceBackend === 'liveportrait') {
    const baseUrl = getWorkerBaseUrl('OPEN_AVATAR_BASE_URL');
    if (!baseUrl) {
      job.status = 'worker_offline';
      job.errorMessage = `Self-hosted Avatar worker is not connected (OPEN_AVATAR_BASE_URL not configured). Preview with the built-in Local Talking Avatar or deploy the MuseTalk/LivePortrait worker.`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
    try {
      const resp = await fetch(`${baseUrl}/jobs/avatar`, {
        method: 'POST',
        headers: getWorkerAuthHeaders(),
        body: JSON.stringify({
          jobId: job.id,
          modelId: model.id,
          prompt: job.prompt,
          aspectRatio: job.aspectRatio,
          consentVerified: true,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) throw new Error(`Avatar worker returned HTTP ${resp.status}`);
      job.status = 'processing';
      job.progress = 25;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = `Avatar worker error: ${err instanceof Error ? err.message : 'Unavailable'}`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
  }

  if (model.inferenceBackend === 'ollama') {
    const baseUrl = getWorkerBaseUrl('OPEN_LLM_BASE_URL');
    if (!baseUrl) {
      job.status = 'worker_offline';
      job.errorMessage = 'Self-hosted Ollama server is not connected (OPEN_LLM_BASE_URL not configured). Run "ollama serve" and expose it to your backend.';
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
    try {
      const resp = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: getWorkerAuthHeaders(),
        body: JSON.stringify({
          model: process.env.OPEN_LLM_MODEL || 'qwen2.5:7b-instruct',
          prompt: job.prompt,
          stream: false,
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!resp.ok) throw new Error(`Ollama returned HTTP ${resp.status}`);
      const json = (await resp.json()) as { response?: string };
      job.outputText = json.response || '';
      job.status = 'completed';
      job.progress = 100;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = `Ollama error: ${err instanceof Error ? err.message : 'Unavailable'}`;
      job.updatedAt = new Date().toISOString();
      saveStore();
      return job;
    }
  }

  // Built-in browser models run client-side; log completion record for history if posted
  job.status = 'completed';
  job.progress = 100;
  job.updatedAt = new Date().toISOString();
  saveStore();
  return job;
}

export async function refreshJobStatusFromWorker(uid: string, jobId: string): Promise<OpenGenerationJob | null> {
  const job = store.jobs.find((j) => j.uid === uid && j.id === jobId);
  if (!job) return null;
  if (job.backend !== 'comfyui' || !job.workerPromptId || job.status !== 'processing') {
    return job;
  }
  const baseUrl = getWorkerBaseUrl('COMFYUI_BASE_URL');
  if (!baseUrl) return job;

  try {
    const resp = await fetch(`${baseUrl}/history/${encodeURIComponent(job.workerPromptId)}`, {
      headers: getWorkerAuthHeaders(),
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return job;
    const hist = (await resp.json()) as Record<
      string,
      { outputs?: Record<string, { images?: Array<{ filename: string; subfolder?: string; type?: string }> }> }
    >;
    const entry = hist[job.workerPromptId];
    const firstImg = entry?.outputs?.['9']?.images?.[0];
    if (firstImg?.filename) {
      job.outputUrl = `/api/open-ai/comfy-output?filename=${encodeURIComponent(firstImg.filename)}&subfolder=${encodeURIComponent(firstImg.subfolder || '')}&type=${encodeURIComponent(firstImg.type || 'output')}`;
      job.outputMime = 'image/png';
      job.status = 'completed';
      job.progress = 100;
      job.updatedAt = new Date().toISOString();
      saveStore();
    }
  } catch {
    // keep processing
  }
  return job;
}

export async function proxyComfyOutput(params: {
  filename: string;
  subfolder: string;
  type: string;
}): Promise<{ buffer: Buffer; contentType: string } | null> {
  const baseUrl = getWorkerBaseUrl('COMFYUI_BASE_URL');
  if (!baseUrl) return null;
  // Path safety: reject path traversal characters in filename/subfolder
  if (
    !params.filename ||
    params.filename.includes('..') ||
    params.filename.includes('/') ||
    params.filename.includes('\\') ||
    params.subfolder.includes('..')
  ) {
    return null;
  }
  const safeType = params.type === 'temp' ? 'temp' : 'output';
  const target = `${baseUrl}/view?filename=${encodeURIComponent(params.filename)}&subfolder=${encodeURIComponent(params.subfolder)}&type=${safeType}`;
  const resp = await fetch(target, {
    headers: getWorkerAuthHeaders(),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) return null;
  const contentType = resp.headers.get('content-type') || 'image/png';
  const buffer = Buffer.from(await resp.arrayBuffer());
  return { buffer, contentType };
}

export async function getAdminOverview() {
  const workers = await getAllWorkersStatus();
  const totalJobs = store.jobs.length;
  const completedJobs = store.jobs.filter((j) => j.status === 'completed').length;
  const failedJobs = store.jobs.filter((j) => j.status === 'failed').length;
  const offlineJobs = store.jobs.filter((j) => j.status === 'worker_offline').length;
  const activeUsers = new Set(store.jobs.map((j) => j.uid)).size;

  return {
    workers,
    stats: {
      totalJobs,
      completedJobs,
      failedJobs,
      offlineJobs,
      activeUsers,
      abuseFlagsCount: store.abuseFlags.length,
      consentRecordsCount: store.consentRecords.length,
      estimatedGpuSpendUsd: Math.round(
        store.jobs
          .filter((j) => j.status === 'completed')
          .reduce((acc, j) => acc + (getOpenModelById(j.modelId)?.estimatedGpuCostUsdPerRun || 0), 0) * 1000
      ) / 1000,
    },
    disabledModelIds: store.disabledModelIds,
    recentJobs: store.jobs.slice(-40).reverse(),
    abuseFlags: store.abuseFlags.slice(-30).reverse(),
    creditOverrides: store.adminCreditOverrides,
    modelsCount: OPEN_SOURCE_MODELS.length,
  };
}

export function setModelEnabledAdmin(modelId: string, enabled: boolean): string[] {
  if (!getOpenModelById(modelId)) {
    throw Object.assign(new Error('Unknown model ID'), { statusCode: 400 });
  }
  const set = new Set(store.disabledModelIds);
  if (enabled) set.delete(modelId);
  else set.add(modelId);
  store.disabledModelIds = Array.from(set);
  saveStore();
  return store.disabledModelIds;
}

export function setUserCreditOverrideAdmin(uid: string, credits: number) {
  if (!uid || !/^[a-zA-Z0-9_-]{4,128}$/.test(uid)) {
    throw Object.assign(new Error('Invalid user ID'), { statusCode: 400 });
  }
  const clamped = Math.max(0, Math.min(100000, Math.floor(credits)));
  store.adminCreditOverrides[uid] = clamped;
  saveStore();
  return { uid, credits: clamped };
}
