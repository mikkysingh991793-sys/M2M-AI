import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_STORYVERSE_PLANS,
  type ContinuityAnalysis,
  type ExtractedCharacter,
  type GeneratedEpisodeScript,
  type StoryAudioJobSnapshot,
  type StoryPlanTier,
  type StoryVersionKey,
  type StoryversePlanLimits,
  type VoiceCastAssignment,
} from '../../shared/storyverseCatalog';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';

export interface StoryRecord {
  id: string;
  ownerId: string;
  title: string;
  genre: string;
  defaultLanguage: string;
  status: 'draft' | 'in_progress' | 'approved' | 'published';
  matureConfirmed: boolean;
  episodeCount: number;
  synopsis?: string;
  worldNotes?: string;
  continuityJson?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EpisodeRecord {
  id: string;
  ownerId: string;
  storyId: string;
  episodeNumber: number;
  versionKey: StoryVersionKey;
  title: string;
  languageCode: string;
  status: 'draft' | 'approved' | 'published';
  wordCount: number;
  estimatedDurationMin: number;
  scriptId?: string;
  audioJobId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterRecord {
  id: string;
  ownerId: string;
  storyId?: string;
  name: string;
  role?: string;
  personality?: string;
  speechPattern?: string;
  relationships?: string;
  voiceName: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoryverseConfigDoc {
  id: 'public';
  plans: Record<StoryPlanTier, StoryversePlanLimits>;
  matureRomanceEnabled: boolean;
  multilingualEnabled: boolean;
  maintenanceNotice: string;
}

export interface StoryverseModerationRecord {
  id: string;
  ownerId: string;
  scriptId: string;
  reason: string;
  status: 'pending' | 'approved' | 'flagged' | 'removed';
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function listUserStories(ownerId: string): Promise<StoryRecord[]> {
  try {
    const q = query(collection(db, 'stories'), where('ownerId', '==', ownerId), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ ...(d.data() as StoryRecord), id: d.id }));
    const toMs = (v: unknown): number => {
      if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
        return (v as { toMillis: () => number }).toMillis();
      }
      if (v && typeof v === 'object' && 'seconds' in v) {
        return Number((v as { seconds: number }).seconds) * 1000;
      }
      return 0;
    };
    return items.sort((a, b) => toMs(b.updatedAt) - toMs(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stories');
  }
}

export async function listPublishedStories(): Promise<StoryRecord[]> {
  try {
    const q = query(collection(db, 'stories'), where('status', '==', 'published'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as StoryRecord), id: d.id }));
  } catch {
    return [];
  }
}

export async function saveStory(params: {
  id?: string;
  ownerId: string;
  title: string;
  genre: string;
  defaultLanguage: string;
  status: StoryRecord['status'];
  matureConfirmed: boolean;
  episodeCount: number;
  synopsis?: string;
  worldNotes?: string;
  continuity?: ContinuityAnalysis | null;
}): Promise<StoryRecord> {
  const id = params.id || safeId('story');
  const ref = doc(db, 'stories', id);
  const continuityJson = params.continuity
    ? JSON.stringify(params.continuity).slice(0, 118000)
    : undefined;

  const safeEpisodeCount = Math.max(0, Math.min(10000, Math.round(params.episodeCount || 0)));
  try {
    const existing = params.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        id,
        ownerId: params.ownerId,
        title: params.title.slice(0, 180),
        genre: params.genre.slice(0, 80),
        defaultLanguage: params.defaultLanguage.slice(0, 16),
        status: params.status,
        matureConfirmed: params.matureConfirmed,
        episodeCount: safeEpisodeCount,
        synopsis: (params.synopsis || '').slice(0, 4000),
        worldNotes: (params.worldNotes || '').slice(0, 8000),
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      };
      if (continuityJson !== undefined) updatePayload.continuityJson = continuityJson;
      await setDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id,
        ownerId: params.ownerId,
        title: params.title.slice(0, 180),
        genre: params.genre.slice(0, 80),
        defaultLanguage: params.defaultLanguage.slice(0, 16),
        status: params.status,
        matureConfirmed: params.matureConfirmed,
        episodeCount: safeEpisodeCount,
        synopsis: (params.synopsis || '').slice(0, 4000),
        worldNotes: (params.worldNotes || '').slice(0, 8000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (continuityJson !== undefined) createPayload.continuityJson = continuityJson;
      await setDoc(ref, createPayload);
    }
    return {
      id,
      ownerId: params.ownerId,
      title: params.title,
      genre: params.genre,
      defaultLanguage: params.defaultLanguage,
      status: params.status,
      matureConfirmed: params.matureConfirmed,
      episodeCount: params.episodeCount,
      synopsis: params.synopsis,
      worldNotes: params.worldNotes,
      continuityJson,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stories/${id}`);
  }
}

export async function deleteStory(storyId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stories/${storyId}`);
  }
}

export async function saveEpisodeAndScript(params: {
  ownerId: string;
  storyId: string;
  script: GeneratedEpisodeScript;
  audioJobId?: string;
}): Promise<void> {
  const scriptId = params.script.id;
  const episodeId = `ep_${scriptId}`;
  const payloadJson = JSON.stringify(params.script);
  if (payloadJson.length > 590000) {
    throw new Error('Script exceeds Firestore document size limit. Export JSON locally.');
  }

  try {
    const scriptRef = doc(db, 'scripts', scriptId);
    const existingScript = await getDoc(scriptRef);
    await setDoc(scriptRef, {
      id: scriptId,
      ownerId: params.ownerId,
      storyId: params.storyId,
      episodeNumber: params.script.episodeNumber,
      versionKey: params.script.versionKey,
      title: params.script.title.slice(0, 240),
      languageCode: params.script.languageCode.slice(0, 16),
      status: params.script.status,
      payloadJson,
      createdAt: existingScript.exists() ? existingScript.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const epRef = doc(db, 'episodes', episodeId);
    const existingEp = await getDoc(epRef);
    const epData: Record<string, unknown> = {
      id: episodeId,
      ownerId: params.ownerId,
      storyId: params.storyId,
      episodeNumber: params.script.episodeNumber,
      versionKey: params.script.versionKey,
      title: params.script.title.slice(0, 240),
      languageCode: params.script.languageCode.slice(0, 16),
      status: params.script.status,
      wordCount: Math.max(0, Math.round(params.script.actualWordCount)),
      estimatedDurationMin: Math.max(0, params.script.estimatedDurationMin),
      scriptId,
      createdAt: existingEp.exists() ? existingEp.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.audioJobId) epData.audioJobId = params.audioJobId;
    await setDoc(epRef, epData);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `scripts/${scriptId}`);
  }
}

export async function listUserScripts(ownerId: string): Promise<GeneratedEpisodeScript[]> {
  try {
    const q = query(collection(db, 'scripts'), where('ownerId', '==', ownerId), limit(60));
    const snap = await getDocs(q);
    const results: GeneratedEpisodeScript[] = [];
    for (const d of snap.docs) {
      const data = d.data() as { payloadJson?: string };
      if (!data.payloadJson) continue;
      try {
        results.push(JSON.parse(data.payloadJson) as GeneratedEpisodeScript);
      } catch {
        // Skip malformed legacy doc
      }
    }
    return results.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    return [];
  }
}

export async function listUserEpisodes(ownerId: string): Promise<EpisodeRecord[]> {
  try {
    const q = query(collection(db, 'episodes'), where('ownerId', '==', ownerId), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as EpisodeRecord), id: d.id }));
  } catch {
    return [];
  }
}

export async function saveCharacterRecord(params: {
  id?: string;
  ownerId: string;
  storyId?: string;
  character: ExtractedCharacter;
}): Promise<CharacterRecord> {
  const id = params.id || safeId('char');
  const ref = doc(db, 'characters', id);
  try {
    const existing = params.id ? await getDoc(ref) : null;
    const payload: Record<string, unknown> = {
      id,
      ownerId: params.ownerId,
      name: params.character.name.slice(0, 100),
      role: (params.character.role || '').slice(0, 120),
      personality: (params.character.personality || '').slice(0, 2000),
      speechPattern: (params.character.speechPattern || '').slice(0, 1000),
      relationships: (params.character.relationships || '').slice(0, 2000),
      voiceName: params.character.suggestedVoice,
      createdAt: existing && existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.storyId) payload.storyId = params.storyId;
    await setDoc(ref, payload);
    return {
      id,
      ownerId: params.ownerId,
      storyId: params.storyId,
      name: params.character.name,
      role: params.character.role,
      personality: params.character.personality,
      speechPattern: params.character.speechPattern,
      relationships: params.character.relationships,
      voiceName: params.character.suggestedVoice,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `characters/${id}`);
  }
}

export async function listUserCharacters(ownerId: string): Promise<CharacterRecord[]> {
  try {
    const q = query(collection(db, 'characters'), where('ownerId', '==', ownerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as CharacterRecord), id: d.id }));
  } catch {
    return [];
  }
}

export async function deleteCharacterRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'characters', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `characters/${id}`);
  }
}

export async function saveVoiceProfile(ownerId: string, cast: VoiceCastAssignment): Promise<void> {
  const safeSpeaker = cast.speaker.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'voice';
  const id = `vp_${ownerId.slice(0, 10)}_${safeSpeaker}`;
  try {
    await setDoc(doc(db, 'voice_profiles', id), {
      id,
      ownerId,
      speaker: cast.speaker.slice(0, 80),
      voiceName: cast.voiceName,
      styleHint: cast.styleHint.slice(0, 300),
      speed: cast.speed,
      pitchSemitones: cast.pitchSemitones,
      volume: cast.volume,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking preset persistence
  }
}

export async function listUserVoiceProfiles(ownerId: string): Promise<VoiceCastAssignment[]> {
  try {
    const q = query(collection(db, 'voice_profiles'), where('ownerId', '==', ownerId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as VoiceCastAssignment;
      return {
        speaker: data.speaker,
        voiceName: data.voiceName,
        styleHint: data.styleHint || '',
        speed: data.speed || 1,
        pitchSemitones: data.pitchSemitones || 0,
        volume: data.volume || 1,
      };
    });
  } catch {
    return [];
  }
}

export async function persistAudioJobMeta(ownerId: string, job: StoryAudioJobSnapshot): Promise<void> {
  try {
    await setDoc(doc(db, 'audio_jobs', job.id), {
      id: job.id,
      ownerId,
      scriptId: job.scriptId,
      versionKey: job.versionKey,
      title: job.title.slice(0, 240),
      languageCode: job.languageCode.slice(0, 16),
      status: job.status,
      totalScenes: job.totalScenes,
      completedScenes: job.completedScenes,
      failedScenes: job.failedScenes,
      fullDurationSec: job.fullDurationSec || 0,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Do not interrupt synthesis UX if metadata mirror fails
  }
}

export async function logStoryverseUsageEvent(params: {
  ownerId: string;
  action: string;
  languageCode?: string;
  estimatedCostUsd: number;
}): Promise<void> {
  const id = safeId('svu');
  try {
    await setDoc(doc(db, 'storyverseUsage', id), {
      id,
      ownerId: params.ownerId,
      action: params.action.slice(0, 120),
      languageCode: (params.languageCode || 'en').slice(0, 16),
      estimatedCostUsd: Math.max(0, Math.min(500, params.estimatedCostUsd)),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchStoryverseConfig(): Promise<StoryverseConfigDoc> {
  try {
    const snap = await getDoc(doc(db, 'storyverseConfig', 'public'));
    if (!snap.exists()) {
      return {
        id: 'public',
        plans: DEFAULT_STORYVERSE_PLANS,
        matureRomanceEnabled: true,
        multilingualEnabled: true,
        maintenanceNotice: '',
      };
    }
    const data = snap.data() as {
      plansJson?: string;
      matureRomanceEnabled?: boolean;
      multilingualEnabled?: boolean;
      maintenanceNotice?: string;
    };
    const parsedPlans = data.plansJson
      ? (JSON.parse(data.plansJson) as Record<StoryPlanTier, StoryversePlanLimits>)
      : DEFAULT_STORYVERSE_PLANS;
    return {
      id: 'public',
      plans: { ...DEFAULT_STORYVERSE_PLANS, ...parsedPlans },
      matureRomanceEnabled: data.matureRomanceEnabled !== false,
      multilingualEnabled: data.multilingualEnabled !== false,
      maintenanceNotice: data.maintenanceNotice || '',
    };
  } catch {
    return {
      id: 'public',
      plans: DEFAULT_STORYVERSE_PLANS,
      matureRomanceEnabled: true,
      multilingualEnabled: true,
      maintenanceNotice: '',
    };
  }
}

export async function saveStoryverseConfigAdmin(config: StoryverseConfigDoc): Promise<void> {
  try {
    await setDoc(doc(db, 'storyverseConfig', 'public'), {
      id: 'public',
      plansJson: JSON.stringify(config.plans).slice(0, 19500),
      matureRomanceEnabled: config.matureRomanceEnabled,
      multilingualEnabled: config.multilingualEnabled,
      maintenanceNotice: config.maintenanceNotice.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'storyverseConfig/public');
  }
}

export async function listModerationQueueAdmin(): Promise<StoryverseModerationRecord[]> {
  try {
    const q = query(collection(db, 'storyverseModeration'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as StoryverseModerationRecord), id: d.id }));
  } catch {
    return [];
  }
}

export async function updateModerationItemAdmin(
  id: string,
  status: StoryverseModerationRecord['status'],
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'storyverseModeration', id), {
      status,
      adminNote: adminNote.slice(0, 800),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `storyverseModeration/${id}`);
  }
}
