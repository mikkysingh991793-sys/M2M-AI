# M2M StoryVerse AI — Deployment & Operations Guide

## 1. Environment Variables & Secrets

Configure private keys **strictly on the server** (never prefix secrets with `VITE_`):

- `GEMINI_API_KEY` *(Required)* — Powers story generation (`gemini-helium`, fallback `gemini-3.5-flash-lite`), previous-episode audio transcription (`gemini-3.5-transcribe`), multi-speaker audiobook TTS (`gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`), localization, and QC editorial review.
- `APP_URL` *(Required in production)* — Public HTTPS URL for CORS/auth origins.
- `ELEVENLABS_API_KEY` *(Optional)* — Placeholder for future custom-cloned external voices. Shown as **Optional / Unset** until configured.
- `OPENAI_API_KEY` *(Optional)* — Placeholder for optional secondary TTS/Whisper adapter.

Public client-only configuration:
- `VITE_FIREBASE_APPCHECK_KEY` *(Optional but recommended)* — Enables Firebase App Check (reCAPTCHA v3) on Firestore & Storage requests.

## 2. Firebase Firestore & Storage Rules

Deploy updated rules from the repository root:

```bash
firebase deploy --only firestore:rules,storage
```

Collections added for M2M StoryVerse AI:
- `stories` — Series metadata, continuity memory JSON, and published status.
- `episodes` — Indexed episode records linked to stories/scripts/jobs.
- `characters` — Persistent character library with assigned voices.
- `scripts` — Full serialized screenplays (inline editing, translations, QC).
- `voice_profiles` — Per-speaker voice tuning presets.
- `audio_jobs` — Metadata mirror of synthesis jobs.
- `storyverseConfig` — Public-read / Admin-write plan quotas (`free`, `basic`, `pro`, `ultimate`) and feature toggles.
- `storyverseUsage` — Immutable per-user usage/cost records.
- `storyverseModeration` — Content review queue (Admin-moderated).

Storage paths (`storage.rules`):
- `/storyverse/{userId}/{uploads|audiobooks|music}/{fileName}` — Strictly scoped to the verified owner and admins with a 100 MB per-file limit and audio/document MIME allowlist.

## 3. Audio Storage & Cost Notes

- Generated WAV files are served directly from a bounded server-side cache (**260 MB max / 6-hour rolling window**) for immediate preview, waveform scrubbing, and download. Users should download exported WAV/mixed WAV files locally or wire permanent Firebase Storage archiving for long-term library retention.
- API usage for **3 full 20–30 minute multi-act scripts + multi-speaker TTS synthesis** consumes real Gemini quota/billing tokens. Tune monthly limits in **Admin Dashboard → StoryVerse AI → Subscription Plans & Quotas**.
- **Language voice transparency**: 24 languages have verified Gemini 3.8 TTS support, 5 Indian/Asian languages (Urdu, Punjabi, Odia, Assamese, Thai) are flagged **experimental**, and Sanskrit is **script/localization only** until a dedicated Sanskrit TTS model is connected.

## 4. Production Build & Cloud Run Start

```bash
npm run build
NODE_ENV=production node server.ts
```

Note: Inline episode uploads are capped at **16 MB per file / 20 MB combined per request** to keep Node.js memory stable. Compress or split long audio files before uploading.
