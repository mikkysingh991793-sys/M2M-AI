const OPENAI_CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_OPENAI_MODEL = 'gpt-6-luna';
const OPENAI_REQUEST_TIMEOUT_MS = 45_000;
const OPENAI_COOLDOWN_MS = 60_000;

export interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface CooldownState {
  until: number;
  reason: string;
}

let openAiCooldown: CooldownState | null = null;

function getRawOpenAiKey(): string {
  return (process.env.OPENAI_API_KEY || '').trim();
}

export function isOpenAiKeyFormatValid(rawKey = getRawOpenAiKey()): boolean {
  if (!rawKey) return false;
  // Standard OpenAI secret API keys start with sk- (or sk-proj- / sk-svcacct- etc.)
  return /^sk-[A-Za-z0-9_-]{20,}$/.test(rawKey);
}

export function isOpenAiConfigured(): boolean {
  return isOpenAiKeyFormatValid();
}

export function getOpenAiModel(): string {
  const configured = (process.env.OPENAI_MODEL || '').trim();
  if (configured && /^[a-zA-Z0-9._-]{3,64}$/.test(configured)) {
    return configured;
  }
  return DEFAULT_OPENAI_MODEL;
}

export function isOpenAiInCooldown(): boolean {
  if (!openAiCooldown) return false;
  if (Date.now() >= openAiCooldown.until) {
    openAiCooldown = null;
    return false;
  }
  return true;
}

function setOpenAiCooldown(reason: string, durationMs = OPENAI_COOLDOWN_MS): void {
  openAiCooldown = {
    until: Date.now() + durationMs,
    reason,
  };
}

export function getOpenAiStatus(): {
  configured: boolean;
  keyPresent: boolean;
  keyFormatValid: boolean;
  model: string;
  cooldownActive: boolean;
} {
  const raw = getRawOpenAiKey();
  const keyFormatValid = isOpenAiKeyFormatValid(raw);
  return {
    configured: keyFormatValid,
    keyPresent: raw.length > 0,
    keyFormatValid,
    model: getOpenAiModel(),
    cooldownActive: isOpenAiInCooldown(),
  };
}

function extractRetryMsFromResponse(status: number, bodyText: string): number {
  if (status === 401 || status === 403) {
    return 5 * 60_000; // Pause longer for invalid/unauthorized keys
  }
  if (status === 429 && /insufficient_quota/i.test(bodyText)) {
    return 5 * 60_000; // Free-tier quota exhausted
  }
  return OPENAI_COOLDOWN_MS;
}

function combineAbortSignals(external?: AbortSignal, timeoutMs = OPENAI_REQUEST_TIMEOUT_MS): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('OpenAI request timed out.'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(external?.reason || new Error('Request cancelled by client.'));
  };

  if (external) {
    if (external.aborted) {
      onExternalAbort();
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function generateOpenAiChat(params: {
  systemInstruction?: string;
  messages: OpenAiMessage[];
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  abortSignal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const apiKey = getRawOpenAiKey();
  if (!isOpenAiKeyFormatValid(apiKey)) {
    throw new Error('OPENAI_API_KEY is not configured with a valid OpenAI secret key (sk-...).');
  }
  if (isOpenAiInCooldown()) {
    throw new Error(`OpenAI temporarily paused (${openAiCooldown?.reason || 'cooldown'}).`);
  }

  const model = getOpenAiModel();
  const messages: OpenAiMessage[] = [];
  if (params.systemInstruction && params.systemInstruction.trim()) {
    messages.push({ role: 'system', content: params.systemInstruction.trim() });
  }
  for (const m of params.messages) {
    if (m.content && m.content.trim()) {
      messages.push({ role: m.role, content: m.content });
    }
  }

  const { signal, cleanup } = combineAbortSignals(params.abortSignal);
  try {
    const response = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: params.maxTokens ?? 4096,
        ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      if (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500) {
        setOpenAiCooldown(`HTTP ${response.status}`, extractRetryMsFromResponse(response.status, errBody));
      }
      throw new Error(`OpenAI API returned HTTP ${response.status}.`);
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      throw new Error('OpenAI returned an empty response.');
    }
    openAiCooldown = null;
    return { text, model: data.model || model };
  } finally {
    cleanup();
  }
}

export async function streamOpenAiChat(params: {
  systemInstruction?: string;
  messages: OpenAiMessage[];
  maxTokens?: number;
  temperature?: number;
  abortSignal?: AbortSignal;
  onChunk: (chunkText: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const apiKey = getRawOpenAiKey();
  if (!isOpenAiKeyFormatValid(apiKey)) {
    throw new Error('OPENAI_API_KEY is not configured with a valid OpenAI secret key (sk-...).');
  }
  if (isOpenAiInCooldown()) {
    throw new Error(`OpenAI temporarily paused (${openAiCooldown?.reason || 'cooldown'}).`);
  }

  const model = getOpenAiModel();
  const messages: OpenAiMessage[] = [];
  if (params.systemInstruction && params.systemInstruction.trim()) {
    messages.push({ role: 'system', content: params.systemInstruction.trim() });
  }
  for (const m of params.messages) {
    if (m.content && m.content.trim()) {
      messages.push({ role: m.role, content: m.content });
    }
  }

  const { signal, cleanup } = combineAbortSignals(params.abortSignal, 90_000);
  try {
    const response = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        max_tokens: params.maxTokens ?? 4096,
        ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
      }),
      signal,
    });

    if (!response.ok || !response.body) {
      const errBody = await response.text().catch(() => '');
      if (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500) {
        setOpenAiCooldown(`HTTP ${response.status}`, extractRetryMsFromResponse(response.status, errBody));
      }
      throw new Error(`OpenAI streaming API returned HTTP ${response.status}.`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let resolvedModel = model;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            model?: string;
            choices?: Array<{ delta?: { content?: string } }>;
          };
          if (parsed.model) resolvedModel = parsed.model;
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            params.onChunk(delta);
          }
        } catch {
          // Ignore malformed keepalive chunks
        }
      }
    }

    if (!fullText.trim()) {
      throw new Error('OpenAI stream completed without text.');
    }
    openAiCooldown = null;
    return { fullText, model: resolvedModel };
  } finally {
    cleanup();
  }
}

export async function generateOpenAiStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  maxTokens?: number;
  abortSignal?: AbortSignal;
}): Promise<{ data: T; model: string; inputChars: number; outputChars: number }> {
  const sys = `${params.systemInstruction}\n\nIMPORTANT: Return ONLY a valid JSON object with no markdown fences or extra commentary.`;
  const result = await generateOpenAiChat({
    systemInstruction: sys,
    messages: [{ role: 'user', content: params.prompt }],
    jsonMode: true,
    maxTokens: params.maxTokens ?? 4096,
    abortSignal: params.abortSignal,
  });

  const cleaned = result.text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const data = JSON.parse(cleaned) as T;
  return {
    data,
    model: `openai:${result.model}`,
    inputChars: params.systemInstruction.length + params.prompt.length,
    outputChars: result.text.length,
  };
}
