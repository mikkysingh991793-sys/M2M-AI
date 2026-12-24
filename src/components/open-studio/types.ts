import type { OpenModelCategory, OpenModelSpec, OpenPlanAllowance } from '../../../shared/openModelsCatalog';

export type OpenJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'worker_offline';

export interface OpenModelWithState extends OpenModelSpec {
  enabledByAdmin: boolean;
}

export interface OpenWorkerStatus {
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

export interface OpenJobRecord {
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
  status: OpenJobStatus;
  progress: number;
  creditCost: number;
  outputUrl?: string;
  outputMime?: string;
  outputText?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OpenCatalogResponse {
  models: OpenModelWithState[];
  plans: OpenPlanAllowance[];
  workers: OpenWorkerStatus[];
  zeroApiKeyReady: boolean;
  localBrowserModelsReady: boolean;
}

export interface OpenAdminOverview {
  workers: OpenWorkerStatus[];
  stats: {
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    offlineJobs: number;
    activeUsers: number;
    abuseFlagsCount: number;
    consentRecordsCount: number;
    estimatedGpuSpendUsd: number;
  };
  disabledModelIds: string[];
  recentJobs: OpenJobRecord[];
  abuseFlags: Array<{
    id: string;
    uid: string;
    reason: string;
    promptPreview: string;
    createdAt: string;
  }>;
  creditOverrides: Record<string, number>;
  modelsCount: number;
}

export interface DispatchJobPayload {
  modelId: string;
  workflow: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio?: string;
  steps?: number;
  seed?: number;
  durationSec?: number;
  voiceId?: string;
  language?: string;
  consentAccepted?: boolean;
  consentStatement?: string;
}

export function isWorkerOnlineForBackend(
  workers: OpenWorkerStatus[],
  backend: OpenModelSpec['inferenceBackend']
): boolean {
  if (backend === 'browser_canvas') return true;
  if (backend === 'comfyui') return workers.some((w) => w.id === 'comfyui' && w.online);
  if (backend === 'kokoro_tts' || backend === 'piper_tts') {
    return workers.some((w) => (w.id === 'tts' || w.id === 'kokoro_tts') && w.online);
  }
  if (backend === 'faster_whisper') return workers.some((w) => (w.id === 'faster_whisper' || w.id === 'whisper') && w.online);
  if (backend === 'musetalk' || backend === 'liveportrait') {
    return workers.some((w) => w.id === 'avatar' && w.online);
  }
  if (backend === 'ollama') return workers.some((w) => (w.id === 'ollama' || w.id === 'llm') && w.online);
  return false;
}
