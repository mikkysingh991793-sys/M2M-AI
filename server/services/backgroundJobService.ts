import crypto from 'node:crypto';
import { streamTextResponse } from './geminiService.ts';
import { fetchTopicVisualMedia } from './mediaSearchService.ts';
import type { ValidatedAiRequest } from '../validation.ts';

export interface BackgroundAiJob {
  id: string;
  userId: string;
  toolId: string;
  convId?: string;
  promptPreview: string;
  status: 'running' | 'completed' | 'failed';
  text: string;
  model: string;
  sources: Array<{ title: string; uri: string }>;
  media: { images: unknown[]; videos: unknown[] } | null;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

type JobListener = (event: {
  type: 'chunk' | 'done' | 'error';
  text?: string;
  model?: string;
  sources?: Array<{ title: string; uri: string }>;
  media?: { images: unknown[]; videos: unknown[] } | null;
  error?: string;
}) => void;

const JOB_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_TOTAL_JOBS = 400;

const jobs = new Map<string, BackgroundAiJob>();
const jobListeners = new Map<string, Set<JobListener>>();

function pruneExpiredJobs() {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs.entries()) {
    if (job.updatedAt < cutoff && job.status !== 'running') {
      jobs.delete(id);
      jobListeners.delete(id);
    }
  }
  while (jobs.size > MAX_TOTAL_JOBS) {
    const oldestKey = jobs.keys().next().value;
    if (!oldestKey) break;
    jobs.delete(oldestKey);
    jobListeners.delete(oldestKey);
  }
}

function emitJobEvent(
  jobId: string,
  event: {
    type: 'chunk' | 'done' | 'error';
    text?: string;
    model?: string;
    sources?: Array<{ title: string; uri: string }>;
    media?: { images: unknown[]; videos: unknown[] } | null;
    error?: string;
  }
) {
  const listeners = jobListeners.get(jobId);
  if (!listeners) return;
  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      // ignore listener errors
    }
  }
}

export function startBackgroundAiJob(params: {
  userId: string;
  convId?: string;
  request: ValidatedAiRequest;
}): BackgroundAiJob {
  pruneExpiredJobs();

  const id = `job_${crypto.randomBytes(8).toString('hex')}`;
  const now = Date.now();
  const job: BackgroundAiJob = {
    id,
    userId: params.userId,
    toolId: params.request.toolId,
    convId: params.convId,
    promptPreview: params.request.prompt.slice(0, 120),
    status: 'running',
    text: '',
    model: 'gemini-4-hydrogen',
    sources: [],
    media: null,
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(id, job);

  // Detached execution — intentionally never tied to the HTTP response abort signal
  // so AI tool responses finish reliably even if the mobile tab/PWA is minimized or switched.
  void (async () => {
    try {
      const { toolId, prompt, history, options, researchMode, plugins, attachments } =
        params.request;

      const mediaPromise =
        toolId === 'music'
          ? Promise.resolve({ images: [], videos: [] })
          : fetchTopicVisualMedia({
              toolId,
              prompt,
              forceEnrich: plugins.includes('youtube_media'),
            }).catch(() => ({ images: [], videos: [] }));

      const result = await streamTextResponse({
        toolId,
        prompt,
        history,
        options,
        researchMode,
        plugins,
        attachments,
        onChunk: (chunk) => {
          job.text += chunk;
          job.updatedAt = Date.now();
          emitJobEvent(id, { type: 'chunk', text: chunk });
        },
      });

      const media = await Promise.race([
        mediaPromise,
        new Promise<{ images: never[]; videos: never[] }>((resolve) =>
          setTimeout(() => resolve({ images: [], videos: [] }), 1800)
        ),
      ]);

      job.status = 'completed';
      job.model = result.model;
      job.text = result.fullText || job.text;
      job.sources = result.sources;
      job.media = media;
      job.updatedAt = Date.now();

      emitJobEvent(id, {
        type: 'done',
        model: job.model,
        text: job.text,
        sources: job.sources,
        media: job.media,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Background AI execution failed.';
      job.status = 'failed';
      job.error = message;
      job.updatedAt = Date.now();
      emitJobEvent(id, { type: 'error', error: message });
    }
  })();

  return job;
}

export function getBackgroundAiJobForUser(
  jobId: string,
  userId: string
): BackgroundAiJob | null {
  const job = jobs.get(jobId);
  if (!job || job.userId !== userId) return null;
  return job;
}

export function listBackgroundAiJobsForUser(userId: string): BackgroundAiJob[] {
  pruneExpiredJobs();
  return Array.from(jobs.values())
    .filter((j) => j.userId === userId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 15);
}

export function subscribeToBackgroundJob(
  jobId: string,
  listener: JobListener
): () => void {
  let set = jobListeners.get(jobId);
  if (!set) {
    set = new Set();
    jobListeners.set(jobId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      jobListeners.delete(jobId);
    }
  };
}
