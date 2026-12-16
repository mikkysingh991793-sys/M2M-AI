import {
  STUDIO_SCHEMA_VERSION,
  createDefaultStudioProject,
  type StudioProjectDocument,
} from '../../../shared/studioProject';

const DB_NAME = 'm2m_studio_storage_v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const STORE_VERSIONS = 'versions';
const LS_INDEX_KEY = 'm2m_studio_projects_index_v1';
const LS_ACTIVE_ID_KEY = 'm2m_studio_active_project_v1';

export interface StudioLocalAsset {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio' | 'lut' | 'raw';
  sizeBytes: number;
  dataUrl: string;
  createdAtIso: string;
}

export interface StudioLocalVersion {
  id: string;
  projectId: string;
  label: string;
  createdAtIso: string;
  snapshotJson: string;
}

function openStudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
          const vs = db.createObjectStore(STORE_VERSIONS, { keyPath: 'id' });
          vs.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

function readLocalFallbackList(): StudioProjectDocument[] {
  try {
    const raw = window.localStorage.getItem(LS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StudioProjectDocument[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalFallbackList(list: StudioProjectDocument[]) {
  try {
    window.localStorage.setItem(LS_INDEX_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignore quota exceeded on localStorage
  }
}

export function getLastActiveStudioProjectId(): string | null {
  try {
    return window.localStorage.getItem(LS_ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function setLastActiveStudioProjectId(id: string): void {
  try {
    window.localStorage.setItem(LS_ACTIVE_ID_KEY, id);
  } catch {
    // Ignore
  }
}

export async function saveLocalStudioProject(project: StudioProjectDocument): Promise<void> {
  const stamped: StudioProjectDocument = {
    ...project,
    schemaVersion: STUDIO_SCHEMA_VERSION,
    updatedAtIso: new Date().toISOString(),
  };

  const db = await openStudioDb();
  if (db) {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(stamped);
      await txDone(tx);
    } catch {
      // Fallback handled below
    }
  }

  // Keep lightweight index in localStorage (strip oversized inline data URLs if huge)
  const fallbackList = readLocalFallbackList().filter((p) => p.id !== stamped.id);
  const compact: StudioProjectDocument = {
    ...stamped,
    layers: stamped.layers.map((l) =>
      l.src && l.src.length > 60000 ? { ...l, src: l.assetId ? `asset://${l.assetId}` : '' } : l
    ),
    clips: stamped.clips.map((c) =>
      c.src && c.src.length > 60000 ? { ...c, src: c.assetId ? `asset://${c.assetId}` : '' } : c
    ),
  };
  fallbackList.unshift(compact);
  writeLocalFallbackList(fallbackList);
  setLastActiveStudioProjectId(stamped.id);
}

export async function listLocalStudioProjects(): Promise<StudioProjectDocument[]> {
  const db = await openStudioDb();
  if (db) {
    try {
      const result = await new Promise<StudioProjectDocument[]>((resolve) => {
        const tx = db.transaction(STORE_PROJECTS, 'readonly');
        const req = tx.objectStore(STORE_PROJECTS).getAll();
        req.onsuccess = () => resolve((req.result as StudioProjectDocument[]) || []);
        req.onerror = () => resolve([]);
      });
      if (result.length > 0) {
        return result.sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
      }
    } catch {
      // Fall back to localStorage
    }
  }
  return readLocalFallbackList().sort((a, b) =>
    (b.updatedAtIso || '').localeCompare(a.updatedAtIso || '')
  );
}

export async function deleteLocalStudioProject(projectId: string): Promise<void> {
  const db = await openStudioDb();
  if (db) {
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_VERSIONS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      const vStore = tx.objectStore(STORE_VERSIONS);
      const idx = vStore.index('projectId');
      const keysReq = idx.getAllKeys(projectId);
      keysReq.onsuccess = () => {
        for (const key of keysReq.result || []) {
          vStore.delete(key);
        }
      };
      await txDone(tx);
    } catch {
      // Ignore
    }
  }
  writeLocalFallbackList(readLocalFallbackList().filter((p) => p.id !== projectId));
}

export async function saveLocalStudioAsset(asset: StudioLocalAsset): Promise<void> {
  const db = await openStudioDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).put(asset);
    await txDone(tx);
  } catch {
    // Ignore storage limits
  }
}

export async function listLocalStudioAssets(): Promise<StudioLocalAsset[]> {
  const db = await openStudioDb();
  if (!db) return [];
  try {
    return await new Promise<StudioLocalAsset[]>((resolve) => {
      const tx = db.transaction(STORE_ASSETS, 'readonly');
      const req = tx.objectStore(STORE_ASSETS).getAll();
      req.onsuccess = () => resolve((req.result as StudioLocalAsset[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteLocalStudioAsset(assetId: string): Promise<void> {
  const db = await openStudioDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).delete(assetId);
    await txDone(tx);
  } catch {
    // Ignore
  }
}

export async function saveLocalVersionSnapshot(
  project: StudioProjectDocument,
  label: string
): Promise<StudioLocalVersion> {
  const version: StudioLocalVersion = {
    id: `lver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    label: label.trim().slice(0, 100) || 'Auto Snapshot',
    createdAtIso: new Date().toISOString(),
    snapshotJson: JSON.stringify(project),
  };
  const db = await openStudioDb();
  if (db) {
    try {
      const tx = db.transaction(STORE_VERSIONS, 'readwrite');
      tx.objectStore(STORE_VERSIONS).put(version);
      await txDone(tx);
    } catch {
      // Ignore
    }
  }
  return version;
}

export async function listLocalVersionSnapshots(
  projectId: string
): Promise<StudioLocalVersion[]> {
  const db = await openStudioDb();
  if (!db) return [];
  try {
    return await new Promise<StudioLocalVersion[]>((resolve) => {
      const tx = db.transaction(STORE_VERSIONS, 'readonly');
      const idx = tx.objectStore(STORE_VERSIONS).index('projectId');
      const req = idx.getAll(projectId);
      req.onsuccess = () => {
        const rows = ((req.result as StudioLocalVersion[]) || []).sort((a, b) =>
          b.createdAtIso.localeCompare(a.createdAtIso)
        );
        resolve(rows.slice(0, 30));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function clearAllLocalStudioData(): Promise<void> {
  try {
    window.localStorage.removeItem(LS_INDEX_KEY);
    window.localStorage.removeItem(LS_ACTIVE_ID_KEY);
  } catch {
    // Ignore
  }
  const db = await openStudioDb();
  if (db) {
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_ASSETS, STORE_VERSIONS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).clear();
      tx.objectStore(STORE_ASSETS).clear();
      tx.objectStore(STORE_VERSIONS).clear();
      await txDone(tx);
    } catch {
      // Ignore
    }
  }
}

export function serializeProjectForCloudSync(project: StudioProjectDocument): string {
  const compact: StudioProjectDocument = {
    ...project,
    brushStrokes: project.brushStrokes.slice(-80),
    layers: project.layers.map((layer) => ({
      ...layer,
      src:
        layer.src && layer.src.startsWith('data:') && layer.src.length > 8000
          ? layer.assetId
            ? `asset://${layer.assetId}`
            : ''
          : layer.src,
    })),
    clips: project.clips.map((clip) => ({
      ...clip,
      src:
        clip.src && clip.src.startsWith('data:') && clip.src.length > 8000
          ? clip.assetId
            ? `asset://${clip.assetId}`
            : ''
          : clip.src,
    })),
  };
  return JSON.stringify(compact);
}

export function exportProjectToM2mstBlob(project: StudioProjectDocument): Blob {
  const payload = {
    format: 'm2m-studio-project',
    schemaVersion: STUDIO_SCHEMA_VERSION,
    exportedAtIso: new Date().toISOString(),
    project,
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/vnd.m2m.studio+json',
  });
}

export function parseImportedM2mstJson(rawText: string): StudioProjectDocument {
  const parsed = JSON.parse(rawText) as
    | { project?: Partial<StudioProjectDocument> }
    | Partial<StudioProjectDocument>;
  const candidate =
    'project' in parsed && parsed.project ? parsed.project : (parsed as Partial<StudioProjectDocument>);
  if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.layers)) {
    throw new Error('Invalid .m2mst project file structure.');
  }
  const base = createDefaultStudioProject(candidate.name || 'Imported Project', candidate.activeWorkspace || 'photo_editor');
  return {
    ...base,
    ...candidate,
    id:
      typeof candidate.id === 'string' && /^[a-zA-Z0-9_-]{3,120}$/.test(candidate.id)
        ? candidate.id
        : base.id,
    schemaVersion: STUDIO_SCHEMA_VERSION,
    updatedAtIso: new Date().toISOString(),
  };
}
