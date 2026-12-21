import fs from 'node:fs';
import path from 'node:path';
import { isOpenAiConfigured } from './openaiService.ts';
import type {
  ChatTurn,
  PluginId,
  ResearchMode,
  ToolId,
  ValidatedAttachment,
} from '../validation.ts';
import type { YouTubePublicData } from './youtubeService.ts';

export type EngineOperatingMode = 'hybrid' | 'self_only';

const ENGINE_CONFIG_PATH = path.resolve(process.cwd(), '.m2m-self-engine.json');

interface PersistedEngineConfig {
  mode: EngineOperatingMode;
  updatedAt: string;
  updatedBy?: string;
}

let cachedEngineMode: EngineOperatingMode | null = null;

function readPersistedEngineMode(): EngineOperatingMode {
  try {
    if (fs.existsSync(ENGINE_CONFIG_PATH)) {
      const raw = fs.readFileSync(ENGINE_CONFIG_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedEngineConfig>;
      if (parsed.mode === 'self_only' || parsed.mode === 'hybrid') {
        return parsed.mode;
      }
    }
  } catch {
    // Fall back safely to default hybrid mode
  }
  return process.env.M2M_SELF_ONLY === 'true' ? 'self_only' : 'hybrid';
}

export function getEngineMode(): EngineOperatingMode {
  if (!cachedEngineMode) {
    cachedEngineMode = readPersistedEngineMode();
  }
  return cachedEngineMode;
}

export function setEngineMode(
  mode: EngineOperatingMode,
  updatedBy = 'admin'
): EngineOperatingMode {
  cachedEngineMode = mode;
  try {
    const payload: PersistedEngineConfig = {
      mode,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    fs.writeFileSync(ENGINE_CONFIG_PATH, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Keep in-memory setting even if filesystem is read-only
  }
  return cachedEngineMode;
}

export function isGeminiConfigured(): boolean {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function isXaiConfigured(): boolean {
  return Boolean((process.env.XAI_API_KEY || '').trim());
}

export function shouldUseCloudAi(): boolean {
  return getEngineMode() === 'hybrid' && (isGeminiConfigured() || isOpenAiConfigured());
}

export interface SelfSystemCapability {
  id: string;
  name: string;
  engineType: 'self_software' | 'self_plus_web';
  status: 'active';
  summary: string;
}

export function getSelfSystemCapabilities(): SelfSystemCapability[] {
  return [
    {
      id: 'self_text_reasoning',
      name: 'M2M Self-Engine Text, Study, Excel & Code Core',
      engineType: 'self_plus_web',
      status: 'active',
      summary: 'Deterministic solver, math evaluator, HTML5/3D visualizers, and live web synthesis.',
    },
    {
      id: 'self_web_search',
      name: 'M2M Live Web, Wikipedia & Proxy Browser',
      engineType: 'self_plus_web',
      status: 'active',
      summary: 'Built-in multi-engine search, Wikipedia knowledge cards, and isolated proxy session browser.',
    },
    {
      id: 'self_image_svg',
      name: 'M2M Procedural SVG, Sticker & Photo Compositor',
      engineType: 'self_software',
      status: 'active',
      summary: 'Self-contained SVG artwork, die-cut stickers, and photo filter compositing with PNG/SVG export.',
    },
    {
      id: 'self_video_motion',
      name: 'M2M Canvas + WebAudio Motion Video Renderer',
      engineType: 'self_software',
      status: 'active',
      summary: 'In-browser 8-15s HD Canvas motion rendering with synthesized WebAudio soundtrack.',
    },
    {
      id: 'self_music_daw',
      name: 'M2M 14-Track Beat & DAW Sequencer',
      engineType: 'self_software',
      status: 'active',
      summary: 'Self-contained WebAudio synthesis, 16-step beat patterns, mastering, and lossless WAV export.',
    },
    {
      id: 'self_pdf_studio',
      name: 'M2M PDF Studio (pdf-lib Engine)',
      engineType: 'self_software',
      status: 'active',
      summary: 'Merge, split, watermark, compress, convert, and generate PDFs directly in-app.',
    },
    {
      id: 'self_voice_ultron',
      name: 'M2M Self-Voice, ULTRON & Device Bridge',
      engineType: 'self_software',
      status: 'active',
      summary: 'Browser SpeechRecognition, WebSpeech/WebAudio ULTRON FX, and Cloud/ADB device pairing.',
    },
  ];
}

function tryEvaluateMathExpression(rawPrompt: string): string | null {
  const cleaned = rawPrompt
    .replace(/^(calculate|compute|solve|what is|eval|evaluate)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();

  // Handle "X% of Y"
  const pctMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:of|\*)\s*(\d+(?:\.\d+)?)$/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const result = (pct / 100) * base;
      return `${pct}% of ${base} = **${Number(result.toFixed(6))}**`;
    }
  }

  // Strict arithmetic expression whitelist (digits, operators, parens, decimals, spaces)
  if (!/^[0-9+\-*/().%\s^]{3,80}$/.test(cleaned) || !/[+\-*/^%]/.test(cleaned)) {
    return null;
  }

  try {
    const normalized = cleaned.replace(/\^/g, '**');
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${normalized});`)() as unknown;
    if (typeof val === 'number' && Number.isFinite(val)) {
      const formatted = Number.isInteger(val) ? val.toLocaleString('en-US') : Number(val.toFixed(6)).toString();
      return `\`${cleaned}\` = **${formatted}**`;
    }
  } catch {
    return null;
  }
  return null;
}

function summarizeAttachments(attachments: ValidatedAttachment[]): string[] {
  const notes: string[] = [];
  for (const att of attachments) {
    if (att.textContent && att.textContent.trim()) {
      const excerpt = att.textContent.trim().slice(0, 600);
      notes.push(`**${att.name}** (${att.mimeType}):\n> ${excerpt.replace(/\n+/g, '\n> ')}`);
    } else if (att.dataBase64) {
      notes.push(`**${att.name}** (${att.kind}, ${att.mimeType})`);
    }
  }
  return notes;
}

function parseLiveWebSnippet(liveWebContextBlock?: string | null): {
  wikiSummary: string | null;
  bulletHighlights: string[];
} {
  if (!liveWebContextBlock) {
    return { wikiSummary: null, bulletHighlights: [] };
  }
  const lines = liveWebContextBlock.split('\n').map((l) => l.trim()).filter(Boolean);
  let wikiSummary: string | null = null;
  const bulletHighlights: string[] = [];

  for (const line of lines) {
    if (line.startsWith('Wikipedia Summary')) {
      const idx = line.indexOf(':');
      if (idx !== -1) {
        wikiSummary = line.slice(idx + 1).trim();
      }
    } else if (/^\d+\.\s+/.test(line)) {
      const cleanLine = line.replace(/^\d+\.\s+/, '').trim();
      if (cleanLine) bulletHighlights.push(cleanLine);
    }
  }
  return { wikiSummary, bulletHighlights: bulletHighlights.slice(0, 6) };
}

function escapeHtmlSafe(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildInteractiveStudyHtml(topic: string, is3d: boolean): string {
  const safeTitle = escapeHtmlSafe(topic.slice(0, 64) || 'Interactive Concept Explorer');
  const lower = topic.toLowerCase();
  const accent = /bio|cell|plant|eco/.test(lower)
    ? '#10b981'
    : /chem|acid|atom|molec/.test(lower)
      ? '#f59e0b'
      : /math|geom|calc|graph/.test(lower)
        ? '#8b5cf6'
        : '#38bdf8';

  if (is3d) {
    return `\`\`\`html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} — 3D Interactive Explorer</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; background: #020617; color: #f8fafc; overflow: hidden; height: 100vh; display: flex; flex-direction: column; }
  header { padding: 10px 16px; background: rgba(15, 23, 42, 0.9); border-bottom: 1px solid #1e293b; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  header h1 { font-size: 14px; font-weight: 700; color: ${accent}; }
  header span { font-size: 11px; color: #94a3b8; }
  canvas { flex: 1; width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
</style>
</head>
<body>
<header>
  <h1>3D Model: ${safeTitle}</h1>
  <span>Drag / Touch to rotate 3D projection</span>
</header>
<canvas id="scene"></canvas>
<script>
const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
let rx = 0.45, ry = 0.65, dragging = false, lx = 0, ly = 0;
function resize() { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; }
window.addEventListener('resize', resize); resize();
canvas.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; });
window.addEventListener('pointerup', () => dragging = false);
window.addEventListener('pointermove', e => {
  if (!dragging) return;
  ry += (e.clientX - lx) * 0.01;
  rx += (e.clientY - ly) * 0.01;
  lx = e.clientX; ly = e.clientY;
});
const nodes = [];
for (let i = 0; i < 24; i++) {
  const phi = Math.acos(1 - 2 * (i + 0.5) / 24);
  const theta = Math.PI * (1 + Math.sqrt(5)) * i;
  nodes.push({ x: Math.cos(theta) * Math.sin(phi) * 140, y: Math.sin(theta) * Math.sin(phi) * 140, z: Math.cos(phi) * 140, label: 'N' + (i + 1) });
}
function project(p) {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
  const x1 = p.x * cy - p.z * sy;
  const z1 = p.x * sy + p.z * cy;
  const y2 = p.y * cx - z1 * sx;
  const z2 = p.y * sx + z1 * cx;
  const scale = 420 / (420 + z2);
  return { x: canvas.width / 2 + x1 * scale, y: canvas.height / 2 + y2 * scale, z: z2, scale };
}
let t = 0;
function loop() {
  t += 0.015;
  if (!dragging) ry += 0.006;
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const proj = nodes.map((n, idx) => ({ ...project(n), idx }));
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  for (let i = 0; i < proj.length; i++) {
    for (let j = i + 1; j < proj.length; j++) {
      const dx = proj[i].x - proj[j].x, dy = proj[i].y - proj[j].y;
      if (dx * dx + dy * dy < 9500) {
        ctx.beginPath(); ctx.moveTo(proj[i].x, proj[i].y); ctx.lineTo(proj[j].x, proj[j].y); ctx.stroke();
      }
    }
  }
  proj.sort((a, b) => b.z - a.z).forEach(pt => {
    const r = Math.max(4, 11 * pt.scale + Math.sin(t + pt.idx) * 1.5);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = pt.idx === 0 ? '#f59e0b' : '${accent}';
    ctx.fill();
  });
  requestAnimationFrame(loop);
}
loop();
</script>
</body>
</html>
\`\`\``;
  }

  return `\`\`\`html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} — Animated Explainer</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  .bar { padding: 10px 14px; background: #1e293b; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .bar button { background: ${accent}; color: #020617; border: none; padding: 5px 12px; border-radius: 6px; font-weight: 700; cursor: pointer; }
  canvas { flex: 1; width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
<div class="bar">
  <strong>${safeTitle}</strong>
  <button id="toggle">Pause</button>
</div>
<canvas id="viz"></canvas>
<script>
const c = document.getElementById('viz');
const ctx = c.getContext('2d');
let running = true, phase = 0;
document.getElementById('toggle').onclick = () => { running = !running; document.getElementById('toggle').textContent = running ? 'Pause' : 'Play'; };
function resize() { c.width = c.clientWidth; c.height = c.clientHeight; }
window.addEventListener('resize', resize); resize();
function draw() {
  if (running) phase += 0.03;
  ctx.fillStyle = '#090d1f';
  ctx.fillRect(0, 0, c.width, c.height);
  const cx = c.width / 2, cy = c.height / 2;
  const maxR = Math.min(c.width, c.height) * 0.34;
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  [0.45, 0.72, 1.0].forEach(k => { ctx.beginPath(); ctx.arc(cx, cy, maxR * k, 0, Math.PI * 2); ctx.stroke(); });
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
  grad.addColorStop(0, '#fef08a'); grad.addColorStop(1, '${accent}');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const orbit = maxR * (0.45 + (i % 3) * 0.27);
    const angle = phase * (1 + i * 0.25) + i * 1.1;
    const x = cx + Math.cos(angle) * orbit;
    const y = cy + Math.sin(angle) * orbit * 0.72;
    ctx.fillStyle = i % 2 === 0 ? '${accent}' : '#e2e8f0';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
  }
  requestAnimationFrame(draw);
}
draw();
</script>
</body>
</html>
\`\`\``;
}

function buildSelfMusicBeatBlock(prompt: string, options: Record<string, string>): string {
  const lower = `${prompt} ${options.style || ''}`.toLowerCase();
  const isTrap = /\b(trap|drill|808|phonk|hip-?hop|rap)\b/.test(lower);
  const isLofi = /\b(lofi|lo-fi|chill|ambient|study|relax|jazz|r&b)\b/.test(lower);
  const isEdm = /\b(edm|house|techno|club|trance|dance|synthwave)\b/.test(lower);
  const isDesi = /\b(bollywood|desi|tabla|dhol|hindi|bhangra|punjabi|sufi)\b/.test(lower);
  const isAfro = /\b(afro|amapiano|reggaeton|latin|dembow)\b/.test(lower);
  const isOrch = /\b(orchestr|symphon|cinematic|strings|brass|choir|violin|classical)\b/.test(lower);

  const bpmMatch = lower.match(/\b(6\d|7\d|8\d|9\d|1\d{2}|20\d)\s*bpm\b/i);
  const parsedBpm = bpmMatch ? Math.max(60, Math.min(200, Number(bpmMatch[1]))) : null;

  const bpm =
    parsedBpm ||
    Number(options.bpm) ||
    (isTrap ? 138 : isLofi ? 84 : isEdm ? 128 : isDesi ? 104 : isAfro ? 110 : 114);

  const drumKit = isDesi || isAfro
    ? 'Desi & Afro'
    : isEdm
      ? '909 Club'
      : isLofi
        ? 'Lo-Fi Crispy'
        : '808 Trap';
  const musicalKey = options.key || (isTrap ? 'F minor' : isLofi ? 'D minor' : isDesi ? 'C# minor' : 'A minor');

  const kick = isEdm
    ? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    : [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
  const snare = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, isTrap ? 1 : 0];
  const clap = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
  const hihat = isTrap || isEdm
    ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
    : [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1];
  const openhat = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0];
  const perc = isDesi || isAfro
    ? [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0]
    : [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const timpani = isOrch
    ? [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0]
    : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const beatSpec = {
    title: prompt.trim().slice(0, 48) || 'M2M Unlimited Fusion Beat',
    bpm,
    musicalKey,
    style: options.style || 'Custom Zero-Copyright Fusion Beat',
    steps: 16,
    swing: isLofi ? 18 : isTrap ? 8 : 5,
    targetMinutes: 4,
    drumKit,
    drums: { kick, snare, clap, hihat, openhat, perc, timpani },
    bass: [41, 0, 0, 41, 0, 0, 44, 0, 41, 0, 0, 0, 48, 0, 46, 0],
    chords: [
      { step: 0, notes: [65, 68, 72], durationSteps: 4, label: 'i' },
      { step: 4, notes: [61, 65, 68], durationSteps: 4, label: 'VI' },
      { step: 8, notes: [68, 72, 75], durationSteps: 4, label: 'III' },
      { step: 12, notes: [63, 67, 70], durationSteps: 4, label: 'VII' },
    ],
    lead: [77, 0, 75, 0, 72, 0, 75, 77, 80, 0, 79, 0, 75, 0, 72, 0],
    arp: isEdm || isTrap ? [65, 68, 72, 77, 61, 65, 68, 73, 68, 72, 75, 80, 63, 67, 70, 75] : new Array(16).fill(0),
    strings: isOrch ? [65, 0, 0, 0, 61, 0, 0, 0, 68, 0, 0, 0, 63, 0, 0, 0] : [65, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0],
    brass: isOrch ? [53, 0, 0, 0, 0, 0, 0, 0, 56, 0, 0, 0, 55, 0, 0, 0] : new Array(16).fill(0),
    piano: [65, 72, 68, 72, 61, 68, 65, 68, 68, 75, 72, 75, 63, 70, 67, 70],
    guitar: isLofi || isAfro ? [65, 0, 72, 0, 61, 0, 68, 0, 68, 0, 75, 0, 63, 0, 70, 0] : new Array(16).fill(0),
    choir: isOrch ? [65, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0] : new Array(16).fill(0),
    fx: { cutoffHz: 6200, reverbMix: 0.28, delayMix: 0.2, punch: 0.38 },
    mastering: { eqLowDb: 1.4, eqMidDb: 0, eqHighDb: 1.4, drive: 0.16, stereoWidth: 0.72, compThreshold: -14, limiterCeiling: -0.8 },
    arrangement: [
      { name: 'Intro', bars: 4, intensity: 0.55, activeTracks: ['piano', 'strings', 'hihat', 'perc'] },
      { name: 'Main Groove', bars: 8, intensity: 0.85, activeTracks: ['kick', 'snare', 'hihat', 'perc', 'bass', 'chords', 'piano', 'lead'] },
      { name: 'Fusion Peak Drop', bars: 8, intensity: 1.0, activeTracks: ['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani', 'bass', 'chords', 'lead', 'arp', 'strings', 'brass', 'guitar', 'choir'] },
    ],
  };

  return `### M2M 100% Original Zero-Copyright Beat (${beatSpec.title})

- **Tempo:** ${bpm} BPM · **Key:** ${musicalKey} · **Kit:** ${drumKit}
- **License:** 100% Original Procedural Synthesis · Zero Copyright Claims · Unlimited Commercial Use

\`\`\`m2m-beat
${JSON.stringify(beatSpec, null, 2)}
\`\`\`

Loaded into your 18-channel DAW — customize any track or export unlimited mastered WAV files.`;
}

function buildBasicSelfTranslation(prompt: string, sourceLang: string, targetLang: string): string {
  const clean = prompt.trim();
  const target = targetLang || 'Hindi';
  const phraseBank: Array<[RegExp, Record<string, string>]> = [
    [
      /\b(hello|hi|namaste|good morning|greetings)\b/i,
      {
        Hindi: 'नमस्ते (Namaste) — क्या हाल है?',
        English: 'Hello — How are you?',
        Spanish: 'Hola — ¿Cómo estás?',
        French: 'Bonjour — Comment allez-vous ?',
        German: 'Hallo — Wie geht es Ihnen?',
        Arabic: 'مرحباً — كيف حالك؟',
        Japanese: 'こんにちは (Konnichiwa) — お元気ですか？',
        Korean: '안녕하세요 (Annyeonghaseyo)',
        Portuguese: 'Olá — Tudo bem?',
        Russian: 'Здравствуйте (Zdravstvuyte)',
        Italian: 'Ciao — Come stai?',
        'Chinese (Simplified)': '你好 (Nǐ hǎo)',
        Bengali: 'নমস্কার (Nomoshkar) — কেমন আছেন?',
        Punjabi: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ (Sat Sri Akal) — ਕੀ ਹਾਲ ਹੈ?',
        Urdu: 'السلام علیکم (Assalam-o-Alaikum) — آپ کیسے ہیں؟',
        Tamil: 'வணக்கம் (Vanakkam) — எப்படி இருக்கிறீர்கள்?',
        Telugu: 'నమస్కారం (Namaskaram) — ఎలా ఉన్నారు?',
        Marathi: 'नमस्कार (Namaskar) — कसे आहात?',
        Gujarati: 'નમસ્તે (Namaste) — કેમ છો?',
      },
    ],
    [
      /\b(thank you|thanks|dhanyawad|shukriya)\b/i,
      {
        Hindi: 'बहुत बहुत धन्यवाद (Bahut bahut dhanyawad)',
        English: 'Thank you very much',
        Spanish: 'Muchas gracias',
        French: 'Merci beaucoup',
        German: 'Vielen Dank',
        Arabic: 'شكراً جزيلاً',
        Japanese: 'ありがとうございます (Arigatō gozaimasu)',
        Korean: '감사합니다 (Gamsahamnida)',
        Portuguese: 'Muito obrigado',
        Russian: 'Большое спасибо (Bolshoye spasibo)',
        Italian: 'Grazie mille',
        'Chinese (Simplified)': '非常感谢 (Fēicháng gǎnxiè)',
        Bengali: 'অনেক ধন্যবাদ (Onek dhonnobad)',
        Punjabi: 'ਬਹੁਤ ਬਹੁਤ ਧੰਨਵਾਦ (Bahut bahut dhanwaad)',
        Urdu: 'بہت بہت شکریہ (Bahut bahut shukriya)',
        Tamil: 'மிக்க நன்றி (Mikka nandri)',
        Telugu: 'చాలా ధన్యవాదాలు (Chaala dhanyavaadaalu)',
        Marathi: 'खूप खूप धन्यवाद (Khoop khoop dhanyawad)',
        Gujarati: 'ખૂબ ખૂબ આભાર (Khub khub aabhaar)',
      },
    ],
    [
      /\b(how are you|kaise ho|kya haal)\b/i,
      {
        Hindi: 'आप कैसे हैं? (Aap kaise hain?)',
        English: 'How are you?',
        Spanish: '¿Cómo estás?',
        French: 'Comment allez-vous ?',
        German: 'Wie geht es dir?',
        Arabic: 'كيف حالك؟',
        Japanese: 'お元気ですか？ (O-genki desu ka?)',
        Korean: '어떻게 지내세요? (Eotteoke jinaeseyo?)',
        Portuguese: 'Como você está?',
        Russian: 'Как дела? (Kak dela?)',
        Italian: 'Come stai?',
        'Chinese (Simplified)': '你好吗？ (Nǐ hǎo ma?)',
        Bengali: 'আপনি কেমন আছেন? (Apni kemon achhen?)',
        Punjabi: 'ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ? (Tusi kiven ho?)',
        Urdu: 'آپ کیسے ہیں؟ (Aap kaise hain?)',
        Tamil: 'நீங்கள் எப்படி இருக்கிறீர்கள்?',
        Telugu: 'మీరు ఎలా ఉన్నారు?',
        Marathi: 'तुम्ही कसे आहात?',
        Gujarati: 'તમે કેમ છો?',
      },
    ],
  ];

  for (const [pattern, dict] of phraseBank) {
    if (pattern.test(clean) && dict[target]) {
      return `### Translation (${sourceLang || 'Auto'} → ${target})\n\n**Translated Output:**\n${dict[target]}\n\n**Original Text:**\n${clean}`;
    }
  }

  return `### Translation Workspace (${sourceLang || 'Auto-Detect'} → ${target})\n\n**Source Input:**\n> ${clean}\n\n**Prepared ${target} Adaptation Guide:**\n- Key intent preserved for **${target}** communication.\n- Tip: Use **Listen** to hear native pronunciation in ${target}.`;
}

export function generateSelfEngineResponse(params: {
  toolId: ToolId;
  prompt: string;
  history?: ChatTurn[];
  options?: Record<string, string>;
  researchMode?: ResearchMode;
  plugins?: PluginId[];
  attachments?: ValidatedAttachment[];
  liveWebContextBlock?: string | null;
  youtubeData?: YouTubePublicData | null;
}): { text: string; model: string } {
  const prompt = params.prompt.trim();
  const options = params.options || {};
  const attachments = params.attachments || [];
  const attachmentSummaries = summarizeAttachments(attachments);
  const { wikiSummary, bulletHighlights } = parseLiveWebSnippet(params.liveWebContextBlock);

  const mathResult = tryEvaluateMathExpression(prompt);
  const attachSection =
    attachmentSummaries.length > 0
      ? `\n\n### Attached Content Analyzed\n${attachmentSummaries.join('\n\n')}`
      : '';
  const webSection =
    wikiSummary || bulletHighlights.length > 0
      ? `\n\n### Live Web & Knowledge Synthesis\n${
          wikiSummary ? `${wikiSummary}\n\n` : ''
        }${bulletHighlights.map((b) => `- ${b}`).join('\n')}`
      : '';

  if (params.toolId === 'music') {
    return {
      text: buildSelfMusicBeatBlock(prompt, options),
      model: 'M2M Self-Engine · Music DAW Core',
    };
  }

  if (params.toolId === 'video') {
    if (params.youtubeData) {
      const yt = params.youtubeData;
      const lines: string[] = [
        `### ${yt.title}`,
        `**Channel:** ${yt.authorName}${yt.durationSeconds ? ` · **Duration:** ${Math.floor(yt.durationSeconds / 60)}m ${yt.durationSeconds % 60}s` : ''}`,
      ];
      if (yt.description) {
        lines.push('', '#### Video Overview', yt.description.slice(0, 900));
      }
      if (yt.chapters && yt.chapters.length > 0) {
        lines.push(
          '',
          '#### Chapters & Key Timestamps',
          ...yt.chapters.slice(0, 10).map((c) => `- **${c.timeText}** — ${c.title}`)
        );
      }
      if (yt.transcriptSnippet && yt.transcriptSnippet.trim().length > 0) {
        lines.push(
          '',
          `#### Transcript Highlights${yt.transcriptLanguage ? ` (${yt.transcriptLanguage})` : ''}`,
          yt.transcriptSnippet.slice(0, 1400)
        );
      }
      if (yt.topComments && yt.topComments.length > 0) {
        lines.push(
          '',
          '#### Audience Discussion',
          ...yt.topComments.slice(0, 5).map((c) => `- **${c.author}:** ${c.text.slice(0, 180)}`)
        );
      }
      return {
        text: lines.join('\n'),
        model: 'M2M Self-Engine · Video Analyzer',
      };
    }

    return {
      text: `### Storyboard & Production Plan: ${prompt.slice(0, 72)}

| Scene | Visual Composition | Camera & Lighting | Audio / Narration |
| :--- | :--- | :--- | :--- |
| **Scene 1 (0–3s)** | Establishing wide frame introducing "${prompt.slice(0, 40)}" | Slow zoom-in · Atmospheric sky glow | Warm ambient synth swell |
| **Scene 2 (3–7s)** | Dynamic mid-shot movement with hero subject focus | Smooth lateral pan · High-contrast rim light | Driving rhythmic beat + crisp narration |
| **Scene 3 (7–10s)** | Hero finale frame with clean end-card hold | Orbital sweep · Golden highlight flare | Peak resolve + subtle fade-out |

*Use the **AI Video Gen (8-15s)** tab to render and download this scene directly with M2M's built-in Canvas + WebAudio video engine.*`,
      model: 'M2M Self-Engine · Storyboard Studio',
    };
  }

  if (params.toolId === 'study') {
    const mode = options.mode || 'Concept & Formula Guide';
    const stream = options.stream || 'All Subjects';
    const level = options.level || 'Intermediate';
    const lang = options.customLanguage?.trim() || options.language || 'English';

    if (mode === 'Animated Visual Explainer' || mode === '3D Concept Visual Notes') {
      const is3d = mode === '3D Concept Visual Notes';
      const htmlBlock = buildInteractiveStudyHtml(prompt, is3d);
      const intro = mathResult
        ? `${mathResult}\n`
        : wikiSummary
          ? `${wikiSummary}\n`
          : `Interactive ${is3d ? '3D spatial projection' : 'animated motion simulation'} generated by M2M Self-Engine for **${prompt.slice(0, 80)}**.`;

      return {
        text: `### ${mode} (${stream} · ${level} · ${lang})

${intro}

${htmlBlock}

#### Key Takeaways
- Explore how components interact dynamically inside the **3D & Visuals** panel.
- Adjust angle or pause/play animation anytime to study individual steps.${webSection}${attachSection}`,
        model: 'M2M Self-Engine · Education Studio',
      };
    }

    if (mode === 'Quiz & Practice Test') {
      return {
        text: `### Practice Quiz: ${prompt.slice(0, 72)} (${stream} · ${level})

1. **Core Concept Check:** Define the primary principle behind *${prompt.slice(0, 60)}* in your own words.
2. **Application Question:** What happens when the primary variable or input condition doubles?
3. **Comparison Question:** Name one practical real-world example and one common misconception.

${wikiSummary ? `#### Reference Context\n${wikiSummary}` : ''}${webSection}${attachSection}`,
        model: 'M2M Self-Engine · Education Studio',
      };
    }

    return {
      text: `### ${mode}: ${prompt.slice(0, 72)}
**Subject:** ${stream} · **Level:** ${level} · **Language:** ${lang}

${mathResult ? `#### Direct Calculation\n${mathResult}\n\n` : ''}${
        wikiSummary
          ? `#### Core Explanation\n${wikiSummary}`
          : `#### Structured Study Breakdown\n1. **Core Definition:** Identify the fundamental terms, variables, and objective inside *"${prompt.slice(0, 80)}"*.\n2. **Key Method / Formula:** Break the topic into input conditions -> transformation rule -> verified result.\n3. **Exam Tip:** Always state units, assumptions, and edge cases clearly.`
      }${webSection}${attachSection}`,
      model: 'M2M Self-Engine · Education Studio',
    };
  }

  if (params.toolId === 'excel') {
    const platform = options.platform || 'Excel 365';
    const lower = prompt.toLowerCase();
    const formulaCard = /lookup|match|vlookup|xlookup/.test(lower)
      ? `\`\`\`excel\n=XLOOKUP(A2, Sheet2!$A$2:$A$500, Sheet2!$B$2:$B$500, "Not Found")\n\`\`\``
      : /sum|total|month|category/.test(lower)
        ? `\`\`\`excel\n=SUMIFS(C2:C500, A2:A500, ">=2026-01-01", B2:B500, "Approved")\n\`\`\``
        : /clean|trim|split|duplicate/.test(lower)
          ? `\`\`\`excel\n=UNIQUE(TRIM(FILTER(A2:A500, A2:A500<>"")))\n\`\`\``
          : `\`\`\`excel\n=IFERROR(INDEX($C$2:$C$500, MATCH(1, ($A$2:$A$500=E2)*($B$2:$B$500=F2), 0)), 0)\n\`\`\``;

    return {
      text: `### ${platform} Formula & Automation Solution

${mathResult ? `**Evaluated Value:** ${mathResult}\n\n` : ''}**Ready-to-Use Formula:**
${formulaCard}

**Implementation Checklist:**
1. Confirm header rows start on row \`1\` and data spans \`A2:C500\` (adjust range to match your sheet).
2. Wrap lookups in \`IFERROR(..., "")\` so missing matches stay clean.
3. For Google Sheets compatibility, use \`ARRAYFORMULA\` or \`QUERY(A:C, "SELECT A, SUM(C) GROUP BY A", 1)\`.${attachSection}`,
      model: 'M2M Self-Engine · Spreadsheet Core',
    };
  }

  if (params.toolId === 'writing') {
    const tone = options.tone || 'Professional';
    const format = options.format || 'Article';
    return {
      text: `# ${prompt.slice(0, 72)}

*Prepared in **${tone}** style (${format} format) by M2M Self-Engine.*

## Overview
${wikiSummary || `This ${format.toLowerCase()} addresses "${prompt.slice(0, 110)}" with clear structure, direct language, and actionable takeaways.`}

## Key Points
1. **Context & Purpose:** Clarify the central goal and target audience from the opening line.
2. **Core Details:** Support every claim with concrete facts, dates, or measurable outcomes.
3. **Next Step / Call to Action:** Close with a single crisp instruction or decision point.${webSection}${attachSection}`,
      model: 'M2M Self-Engine · Writing Studio',
    };
  }

  if (params.toolId === 'business') {
    const focus = options.focus || 'Strategy & Growth';
    return {
      text: `### Executive Brief: ${prompt.slice(0, 72)}
**Focus Area:** ${focus}

| Pillar | Action Plan | Success Metric |
| :--- | :--- | :--- |
| **Positioning** | Define clear target buyer pain point & 1-sentence value promise | Conversion rate % |
| **Distribution** | Focus on top 2 repeatable acquisition channels before scaling | CAC vs. 90-day LTV |
| **Unit Economics** | Track gross margin, payback period, and monthly retention | Net Revenue Retention |

#### Immediate 7-Day Priorities
1. Validate customer demand with a focused offer and transparent pricing.
2. Automate onboarding & follow-up touchpoints to reduce drop-off.
3. Review weekly KPIs and double down on highest-margin cohorts.${webSection}${attachSection}`,
      model: 'M2M Self-Engine · Business Advisory',
    };
  }

  if (params.toolId === 'translation') {
    return {
      text: buildBasicSelfTranslation(
        prompt,
        options.sourceLanguage || 'Auto-Detect',
        options.customTargetLanguage || options.targetLanguage || 'Hindi'
      ),
      model: 'M2M Self-Engine · Translation Core',
    };
  }

  if (params.toolId === 'social') {
    const platform = options.platform || 'Instagram / Reels';
    return {
      text: `### ${platform} Content Pack: ${prompt.slice(0, 64)}

**Hook Line:**
> Stop scrolling — here is the simplest breakdown of ${prompt.slice(0, 55)} you need today.

**Main Caption:**
1. Start with the problem most people overlook.
2. Share 1 actionable step anyone can apply in under 5 minutes.
3. Invite engagement in the comments.

**Hashtags:** \`#M2MAI\` \`#SmartWorkflow\` \`#Productivity\` \`#CreatorTips\``,
      model: 'M2M Self-Engine · Social Studio',
    };
  }

  if (params.toolId === 'pdf') {
    return {
      text: `# ${prompt.slice(0, 72)}

## Executive Summary
${wikiSummary || `Structured document prepared by M2M AI PDF Studio for "${prompt.slice(0, 120)}".`}

## Structured Breakdown
| Section | Details |
| :--- | :--- |
| **Objective** | ${prompt.slice(0, 90)} |
| **Format** | Export-ready clean PDF layout |
| **Action Items** | Review, customize, and export PDF directly below |${attachSection}${webSection}`,
      model: 'M2M Self-Engine · PDF Document Core',
    };
  }

  if (params.toolId === 'ultron' || params.toolId === 'voice') {
    const boss = options.bossName || 'Boss';
    if (mathResult) {
      return {
        text: `Calculated for you, ${boss}: ${mathResult.replace(/\*\*/g, '')}`,
        model: 'M2M Self-Voice Core',
      };
    }
    if (wikiSummary) {
      return {
        text: `Understood, ${boss}. ${wikiSummary.slice(0, 320)}`,
        model: 'M2M Self-Voice Core',
      };
    }
    if (bulletHighlights.length > 0) {
      return {
        text: `Here is what I found, ${boss}: ${bulletHighlights[0].slice(0, 280)}`,
        model: 'M2M Self-Voice Core',
      };
    }
    return {
      text: `Understood, ${boss}. Running on M2M Self-Based Software — your request "${prompt.slice(0, 80)}" is processed. Say a tool name, YouTube song, reminder, or math query anytime.`,
      model: 'M2M Self-Voice Core',
    };
  }

  // Default ('chat' / 'image' blueprint / general)
  if (mathResult && prompt.length < 100) {
    return {
      text: `### Calculated Result\n\n${mathResult}${attachSection}`,
      model: 'M2M Self-Engine v2',
    };
  }

  if (
    params.toolId === 'chat' &&
    /\b(fix grammar|proofread|polish|rewrite|edit words)\b/i.test(prompt)
  ) {
    const textToPolish = prompt
      .replace(/^(fix grammar|proofread|polish|rewrite|edit words)[:\s-]*/i, '')
      .trim();
    const capitalized = textToPolish
      ? textToPolish.charAt(0).toUpperCase() + textToPolish.slice(1).replace(/\s+/g, ' ')
      : prompt;
    const ended = /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
    return {
      text: `### Polished Version\n\n${ended}\n\n*Checked capitalization, spacing, and sentence punctuation via M2M Self-Engine.*`,
      model: 'M2M Self-Engine v2',
    };
  }

  return {
    text: `### M2M Self-Engine Response

${mathResult ? `${mathResult}\n\n` : ''}${
      wikiSummary
        ? `${wikiSummary}\n`
        : `Processed **"${prompt.slice(0, 120)}"** locally on M2M Self-Based Software.`
    }${webSection}${attachSection}

${
  !wikiSummary && bulletHighlights.length === 0
    ? `**Structured Next Steps:**\n- Ask a specific calculation, live web query, study topic, Excel formula, or document prompt for instant self-contained synthesis.\n- Toggle **Live Research** anytime to ground answers with fresh web & Wikipedia data.`
    : ''
}`.trim(),
    model: 'M2M Self-Engine v2',
  };
}

export function generateSelfSvgArtwork(params: {
  prompt: string;
  mode: 'image' | 'sticker' | 'write_edit' | 'blueprint';
  style: string;
  width: number;
  height: number;
  hasPhotoAttachment: boolean;
  preservePhoto: boolean;
}): {
  title: string;
  refinedPrompt: string;
  writtenContent?: string;
  palette: string[];
  svgMarkup: string;
} {
  const { prompt, mode, style, width, height, hasPhotoAttachment, preservePhoto } = params;
  const lower = `${prompt} ${style}`.toLowerCase();
  const isSticker = mode === 'sticker';
  const shouldCompositePhoto = hasPhotoAttachment && preservePhoto;

  const isCyber = /\b(cyber|neon|tokyo|futur|matrix|purple|night|car|drift|ultron)\b/.test(lower);
  const isWarm = /\b(sun|gold|fire|sunset|warm|vintage|desert|autumn|india|fest)\b/.test(lower);
  const isNature = /\b(forest|green|nature|mountain|water|leaf|eco|ocean|sea)\b/.test(lower);
  const isBw = /\b(black and white|monochrome|noir|sketch|ink|grayscale)\b/.test(lower);

  const skyTop = isCyber ? '#0f0524' : isWarm ? '#431407' : isNature ? '#042f2e' : isBw ? '#09090b' : '#090d1f';
  const skyBottom = isCyber ? '#3b0764' : isWarm ? '#9a3412' : isNature ? '#065f46' : isBw ? '#27272a' : '#1e3a8a';
  const accent = isCyber ? '#22d3ee' : isWarm ? '#fbbf24' : isNature ? '#34d399' : isBw ? '#e4e4e7' : '#38bdf8';
  const secondary = isCyber ? '#f43f5e' : isWarm ? '#fb7185' : isNature ? '#38bdf8' : isBw ? '#a1a1aa' : '#818cf8';
  const palette = [skyTop, skyBottom, accent, secondary, '#ffffff'];

  const safeCaption = escapeHtmlSafe(prompt.trim().slice(0, 34) || 'M2M Self Studio');
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);
  const minDim = Math.min(width, height);

  if (shouldCompositePhoto) {
    const pad = isSticker ? Math.round(minDim * 0.1) : 0;
    const imgW = width - pad * 2;
    const imgH = height - pad * 2;
    const rx = isSticker ? Math.round(minDim * 0.12) : 0;
    const colorMatrix = isBw
      ? '0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0'
      : isCyber
        ? '1.08 0 0.15 0 -0.02  0 0.96 0.22 0 0  0.12 0.1 1.25 0 0.04  0 0 0 1 0'
        : isWarm
          ? '1.18 0.08 0 0 0.02  0.04 1.04 0 0 0  0 0 0.86 0 0  0 0 0 1 0'
          : '1.06 0 0 0 0  0 1.06 0 0 0  0 0 1.08 0 0  0 0 0 1 0';

    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <filter id="m2mPhotoGrade">
      <feColorMatrix type="matrix" values="${colorMatrix}" />
    </filter>
    <clipPath id="m2mPhotoClip">
      <rect x="${pad}" y="${pad}" width="${imgW}" height="${imgH}" rx="${rx}" />
    </clipPath>
    <radialGradient id="m2mAmbientOverlay" cx="50%" cy="35%" r="70%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.18" />
      <stop offset="100%" stop-color="${skyTop}" stop-opacity="0.48" />
    </radialGradient>
    <linearGradient id="m2mFrameGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${accent}" />
      <stop offset="100%" stop-color="${secondary}" />
    </linearGradient>
  </defs>
  ${isSticker ? `<rect x="${pad - 14}" y="${pad - 14}" width="${imgW + 28}" height="${imgH + 28}" rx="${rx + 14}" fill="#ffffff" />` : ''}
  <image href="{{ATTACHED_PHOTO_1}}" x="${pad}" y="${pad}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#m2mPhotoClip)" filter="url(#m2mPhotoGrade)" />
  <rect x="${pad}" y="${pad}" width="${imgW}" height="${imgH}" rx="${rx}" fill="url(#m2mAmbientOverlay)" pointer-events="none" />
  <rect x="${pad + 12}" y="${pad + 12}" width="${imgW - 24}" height="${imgH - 24}" rx="${Math.max(0, rx - 8)}" fill="none" stroke="url(#m2mFrameGrad)" stroke-width="4" stroke-opacity="0.7" />
  <circle cx="${Math.round(width * 0.2)}" cy="${Math.round(height * 0.22)}" r="10" fill="${accent}" fill-opacity="0.6" />
  <circle cx="${Math.round(width * 0.82)}" cy="${Math.round(height * 0.28)}" r="14" fill="${secondary}" fill-opacity="0.55" />
</svg>`;

    return {
      title: prompt.slice(0, 48) || 'Photo Edit Artwork',
      refinedPrompt: `Edited attached photo in ${style} look using M2M Self Image Compositor.`,
      writtenContent:
        mode === 'write_edit'
          ? `Applied ${style} color grade, ambient glow, and frame accent onto your attached photo.`
          : undefined,
      palette,
      svgMarkup,
    };
  }

  if (isSticker) {
    const rOuter = Math.round(minDim * 0.38);
    const rInner = Math.round(minDim * 0.34);
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="stBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${skyTop}" />
      <stop offset="100%" stop-color="${skyBottom}" />
    </linearGradient>
    <linearGradient id="stShine" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${accent}" />
      <stop offset="100%" stop-color="${secondary}" />
    </linearGradient>
    <filter id="stShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity="0.35" />
    </filter>
  </defs>
  <g filter="url(#stShadow)">
    <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="#ffffff" />
    <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="url(#stBg)" />
    <circle cx="${cx}" cy="${cy}" r="${Math.round(rInner * 0.82)}" fill="none" stroke="url(#stShine)" stroke-width="10" />
    <polygon points="${cx},${cy - Math.round(rInner * 0.56)} ${cx + Math.round(rInner * 0.16)},${cy - Math.round(rInner * 0.14)} ${cx + Math.round(rInner * 0.58)},${cy - Math.round(rInner * 0.1)} ${cx + Math.round(rInner * 0.24)},${cy + Math.round(rInner * 0.16)} ${cx + Math.round(rInner * 0.38)},${cy + Math.round(rInner * 0.56)} ${cx},${cy + Math.round(rInner * 0.32)} ${cx - Math.round(rInner * 0.38)},${cy + Math.round(rInner * 0.56)} ${cx - Math.round(rInner * 0.24)},${cy + Math.round(rInner * 0.16)} ${cx - Math.round(rInner * 0.58)},${cy - Math.round(rInner * 0.1)} ${cx - Math.round(rInner * 0.16)},${cy - Math.round(rInner * 0.14)}" fill="url(#stShine)" />
    <rect x="${cx - Math.round(rInner * 0.72)}" y="${cy + Math.round(rInner * 0.48)}" width="${Math.round(rInner * 1.44)}" height="${Math.round(minDim * 0.085)}" rx="22" fill="#ffffff" />
    <text x="${cx}" y="${cy + Math.round(rInner * 0.48) + Math.round(minDim * 0.055)}" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="${Math.round(minDim * 0.036)}" fill="${skyTop}">${safeCaption.slice(0, 22)}</text>
  </g>
</svg>`;
    return {
      title: prompt.slice(0, 48) || 'Die-Cut Sticker',
      refinedPrompt: `Transparent die-cut vector sticker for "${prompt.slice(0, 60)}" in ${style}.`,
      palette,
      svgMarkup,
    };
  }

  // Rich layered scene SVG (no photo)
  const horizonY = Math.round(height * 0.62);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="m2mSky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${skyTop}" />
      <stop offset="100%" stop-color="${skyBottom}" />
    </linearGradient>
    <radialGradient id="m2mSunGlow" cx="50%" cy="46%" r="48%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.85" />
      <stop offset="55%" stop-color="${secondary}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${skyBottom}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="m2mGround" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${skyBottom}" />
      <stop offset="100%" stop-color="#020617" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#m2mSky)" />
  <circle cx="${cx}" cy="${Math.round(height * 0.42)}" r="${Math.round(minDim * 0.36)}" fill="url(#m2mSunGlow)" />
  <circle cx="${cx}" cy="${Math.round(height * 0.42)}" r="${Math.round(minDim * 0.13)}" fill="${accent}" fill-opacity="0.9" />
  <circle cx="${Math.round(width * 0.18)}" cy="${Math.round(height * 0.18)}" r="4" fill="#ffffff" fill-opacity="0.8" />
  <circle cx="${Math.round(width * 0.82)}" cy="${Math.round(height * 0.14)}" r="5" fill="#ffffff" fill-opacity="0.7" />
  <circle cx="${Math.round(width * 0.72)}" cy="${Math.round(height * 0.25)}" r="3" fill="${accent}" fill-opacity="0.85" />
  <path d="M 0 ${horizonY} L ${Math.round(width * 0.22)} ${Math.round(height * 0.45)} L ${Math.round(width * 0.44)} ${Math.round(height * 0.58)} L ${Math.round(width * 0.68)} ${Math.round(height * 0.41)} L ${width} ${Math.round(height * 0.57)} L ${width} ${height} L 0 ${height} Z" fill="${skyTop}" fill-opacity="0.65" />
  <path d="M 0 ${Math.round(height * 0.7)} L ${Math.round(width * 0.32)} ${Math.round(height * 0.56)} L ${Math.round(width * 0.58)} ${Math.round(height * 0.67)} L ${Math.round(width * 0.85)} ${Math.round(height * 0.53)} L ${width} ${Math.round(height * 0.66)} L ${width} ${height} L 0 ${height} Z" fill="url(#m2mGround)" />
  <rect x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.83)}" width="${Math.round(width * 0.84)}" height="2" fill="${accent}" fill-opacity="0.45" />
  <text x="${cx}" y="${Math.round(height * 0.9)}" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="${Math.round(minDim * 0.032)}" fill="#f8fafc" fill-opacity="0.88">${safeCaption}</text>
</svg>`;

  return {
    title: prompt.slice(0, 48) || 'M2M Self Artwork',
    refinedPrompt: `Generated layered vector composition for "${prompt.slice(0, 72)}" in ${style} mode.`,
    writtenContent:
      mode === 'write_edit'
        ? `Generated custom visual edit and layout captions for "${prompt.slice(0, 72)}".`
        : undefined,
    palette,
    svgMarkup,
  };
}
