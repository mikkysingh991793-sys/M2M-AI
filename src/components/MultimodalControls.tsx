import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Camera,
  Check,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  Paperclip,
  Plug,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  blobToBase64Audio,
  describeMicrophoneError,
  ensureMicrophoneAccess,
  normalizeRecordedAudioMimeType,
  pickSupportedAudioMimeType,
} from '../lib/microphonePermission';
import { useAuth } from '../context/AuthContext';

export type PluginId =
  | 'web_search'
  | 'diagrams_charts'
  | 'youtube_media'
  | 'sticker_studio'
  | 'code_builder';

export interface AttachmentItem {
  id: string;
  name: string;
  kind: 'camera' | 'photo' | 'file';
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
  sizeBytes?: number;
}

export const AVAILABLE_PLUGINS: Array<{
  id: PluginId;
  label: string;
  description: string;
}> = [
  {
    id: 'web_search',
    label: 'Web Search',
    description: 'Attach live Google Search & URL grounding for real-time 2026 facts.',
  },
  {
    id: 'diagrams_charts',
    label: 'Diagrams & Charts',
    description: 'Include structured Flowcharts, Bar Charts, and Timelines.',
  },
  {
    id: 'youtube_media',
    label: 'YouTube Media',
    description: 'Find & attach playable YouTube videos and reference links.',
  },
  {
    id: 'sticker_studio',
    label: 'Sticker & Visuals',
    description: 'Enhance visual composition, die-cut stickers, and vector layouts.',
  },
  {
    id: 'code_builder',
    label: 'Code & Live Preview',
    description: 'Include runnable HTML/CSS/JS or typed code implementations.',
  },
];

function makeAttachmentId(): string {
  return `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function compressImageFile(
  file: File,
  kind: 'camera' | 'photo'
): Promise<AttachmentItem> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to read image "${file.name}".`));
      el.src = objectUrl;
    });

    const maxAttempts = [
      { maxSide: 1280, quality: 0.84 },
      { maxSide: 1080, quality: 0.72 },
      { maxSide: 840, quality: 0.6 },
    ];

    let dataUrl = '';
    let base64 = '';
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable to process image.');

    for (const attempt of maxAttempts) {
      const scale = Math.min(1, attempt.maxSide / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 800) * scale));
      const height = Math.max(1, Math.round((img.height || 600) * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      base64 = dataUrl.split(',')[1] || '';
      if (base64.length <= 2_800_000) {
        break;
      }
    }

    return {
      id: makeAttachmentId(),
      name: file.name || (kind === 'camera' ? 'camera-photo.jpg' : 'photo.jpg'),
      kind,
      mimeType: 'image/jpeg',
      dataBase64: base64,
      previewUrl: dataUrl,
      sizeBytes: Math.round((base64.length * 3) / 4),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readDocumentFile(file: File): Promise<AttachmentItem> {
  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');

  if (file.type.startsWith('image/') && !lower.endsWith('.svg')) {
    return compressImageFile(file, 'photo');
  }

  if (isPdf) {
    if (file.size > 6_000_000) {
      throw new Error(`PDF "${file.name}" is larger than 6 MB. Please upload a smaller PDF.`);
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        resolve(res.split(',')[1] || '');
      };
      reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
      reader.readAsDataURL(file);
    });
    return {
      id: makeAttachmentId(),
      name: file.name,
      kind: 'file',
      mimeType: 'application/pdf',
      dataBase64: base64,
      sizeBytes: file.size,
    };
  }

  const text = await file.text();
  if (!text.trim()) {
    throw new Error(`File "${file.name}" appears to be empty.`);
  }
  const mimeType =
    file.type ||
    (lower.endsWith('.json')
      ? 'application/json'
      : lower.endsWith('.csv')
        ? 'text/csv'
        : lower.endsWith('.md')
          ? 'text/markdown'
          : lower.endsWith('.svg')
            ? 'image/svg+xml'
            : 'text/plain');

  return {
    id: makeAttachmentId(),
    name: file.name,
    kind: 'file',
    mimeType,
    textContent: text.slice(0, 24000),
    sizeBytes: file.size,
  };
}

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (attachment: AttachmentItem) => void;
}

const VIRTUAL_CAMERA_PATTERN = /\b(virtual|obs|snap|manycam|irm|infrared|ir camera|link|droidcam|iriun|dummy)\b/i;

export function CameraCaptureModal({
  isOpen,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const autoSwitchedRef = useRef(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [activeCameraLabel, setActiveCameraLabel] = useState<string>('');
  const [starting, setStarting] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      autoSwitchedRef.current = false;
      setStarting(false);
      setVideoReady(false);
      setCameraError(null);
      return;
    }

    let cancelled = false;
    let frameWatchdogId: number | null = null;
    let timeoutId: number | null = null;

    const acquireStream = async (): Promise<MediaStream> => {
      let timedOut = false;
      const requestPromise = (async () => {
        if (selectedDeviceId) {
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: selectedDeviceId } },
              audio: false,
            });
          } catch (deviceErr) {
            const errName = deviceErr instanceof DOMException ? deviceErr.name : '';
            if (errName === 'NotAllowedError' || errName === 'SecurityError') {
              throw deviceErr;
            }
          }
        }

        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        } catch (firstErr) {
          const errName = firstErr instanceof DOMException ? firstErr.name : '';
          if (errName === 'NotAllowedError' || errName === 'SecurityError') {
            throw firstErr;
          }
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      })().then((stream) => {
        if (timedOut || cancelled) {
          stream.getTracks().forEach((t) => t.stop());
        }
        return stream;
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          timedOut = true;
          reject(
            new Error(
              'Camera took too long to respond. Allow browser camera permission and tap "Retry Camera", or use "Take Photo" / "Choose Image" below.'
            )
          );
        }, 8000);
      });

      try {
        return await Promise.race([requestPromise, timeoutPromise]);
      } finally {
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
          timeoutId = null;
        }
      }
    };

    const startCamera = async () => {
      stopStream();
      setStarting(true);
      setVideoReady(false);
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live browser camera requires a secure HTTPS context with camera hardware. Use "Take Photo" or "Choose Image" below.'
        );
        setStarting(false);
        return;
      }

      try {
        const stream = await acquireStream();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoTracks = stream.getVideoTracks();
        if (videoTracks.length === 0) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error('No active video track found on this camera.');
        }

        const primaryTrack = videoTracks[0];
        primaryTrack.enabled = true;
        const trackSettings = primaryTrack.getSettings?.();
        const currentDeviceId = trackSettings?.deviceId || '';
        setActiveDeviceId(currentDeviceId);
        setActiveCameraLabel(primaryTrack.label || 'Camera');

        // Refresh camera list once permission is granted so user can switch physical cameras
        if (navigator.mediaDevices.enumerateDevices) {
          void navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (cancelled) return;
              const videoInputs = devices.filter((d) => d.kind === 'videoinput');
              setCameras(videoInputs);

              // If auto-selected camera looks like a virtual/IR placeholder and a real physical camera exists, switch automatically once
              if (
                !selectedDeviceId &&
                !autoSwitchedRef.current &&
                VIRTUAL_CAMERA_PATTERN.test(primaryTrack.label || '')
              ) {
                const betterCam = videoInputs.find(
                  (d) =>
                    d.deviceId &&
                    d.deviceId !== currentDeviceId &&
                    !VIRTUAL_CAMERA_PATTERN.test(d.label || '')
                );
                if (betterCam) {
                  autoSwitchedRef.current = true;
                  setSelectedDeviceId(betterCam.deviceId);
                }
              }
            })
            .catch(() => {});
        }

        primaryTrack.onended = () => {
          if (!cancelled) {
            setVideoReady(false);
            setStarting(false);
            setCameraError(
              'Camera stream stopped. Tap "Retry Camera" or use "Take Photo" / "Choose Image" below.'
            );
          }
        };

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.muted = true;
          videoEl.playsInline = true;
          videoEl.autoplay = true;
          videoEl.srcObject = stream;
          void videoEl.play().catch(() => {});

          if (videoEl.readyState >= 2 && !videoEl.paused && videoEl.videoWidth > 0) {
            setVideoReady(true);
            setStarting(false);
            return;
          }
        }

        // Guard against cameras that accept permission but never render live frames
        frameWatchdogId = window.setTimeout(() => {
          if (cancelled) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && v.videoWidth > 0) {
            if (v.paused) {
              void v.play().catch(() => {});
            }
            setVideoReady(true);
            setStarting(false);
          } else {
            stopStream();
            setVideoReady(false);
            setStarting(false);
            setCameraError(
              'Camera connected but no video frames appeared. If another app is using your webcam or a virtual camera is selected, switch camera below or tap "Take Photo".'
            );
          }
        }, 5000);
      } catch (err) {
        if (!cancelled) {
          stopStream();
          const msg = err instanceof Error ? err.message : 'Camera permission denied';
          const lower = msg.toLowerCase();
          const isDenied =
            lower.includes('denied') ||
            lower.includes('notallowed') ||
            lower.includes('permission');
          setVideoReady(false);
          setStarting(false);
          setCameraError(
            isDenied
              ? 'Camera access is currently blocked in your browser or preview permissions. Allow camera in your browser site settings and click "Retry Camera", or tap "Take Photo" / "Choose Image" below.'
              : msg.includes('too long')
                ? msg
                : `No live camera stream detected (${msg}). Tap "Take Photo" or "Choose Image" below.`
          );
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (frameWatchdogId !== null) window.clearTimeout(frameWatchdogId);
      stopStream();
    };
  }, [isOpen, facingMode, selectedDeviceId, retryNonce]);

  if (!isOpen) return null;

  const ensurePlaybackOnMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    }
    if (v.readyState >= 2 && !v.paused && v.videoWidth > 0) {
      setVideoReady(true);
      setStarting(false);
    }
  };

  const markVideoReady = () => {
    const v = videoRef.current;
    if (v && v.readyState >= 2 && v.videoWidth > 0) {
      if (v.paused) {
        void v.play().catch(() => {});
      }
      setVideoReady(true);
      setStarting(false);
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const item = await compressImageFile(file, 'camera');
      stopStream();
      onCapture(item);
      onClose();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to read photo.');
    }
  };

  const handleSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.split(',')[1] || '';

    onCapture({
      id: makeAttachmentId(),
      name: `camera-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`,
      kind: 'camera',
      mimeType: 'image/jpeg',
      dataBase64: base64,
      previewUrl: dataUrl,
      sizeBytes: Math.round((base64.length * 3) / 4),
    });
    stopStream();
    onClose();
  };

  const showSpinnerOverlay = (starting || !videoReady) && !cameraError;
  const shouldMirrorPreview = facingMode === 'user' && !selectedDeviceId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Camera Capture
            </h3>
            {activeCameraLabel && videoReady && !cameraError && (
              <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                · {activeCameraLabel}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={ensurePlaybackOnMetadata}
              onLoadedData={markVideoReady}
              onCanPlay={markVideoReady}
              onPlaying={markVideoReady}
              className={`w-full h-full object-cover ${shouldMirrorPreview ? '-scale-x-100' : ''} ${cameraError ? 'hidden' : 'block'}`}
            />

            {showSpinnerOverlay && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-4 text-center">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                  <span>Starting camera...</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Choose Image</span>
                  </button>
                </div>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center space-y-3 bg-slate-950">
                <p className="text-xs text-amber-300 leading-relaxed">
                  {cameraError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Choose Image</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {cameras.length > 1 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="m2m-camera-select"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Camera:
              </label>
              <select
                id="m2m-camera-select"
                value={selectedDeviceId || activeDeviceId || ''}
                onChange={(e) => {
                  setSelectedDeviceId(e.target.value);
                  setRetryNonce((n) => n + 1);
                }}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {cameras.map((cam, idx) => (
                  <option key={cam.deviceId || `cam-${idx}`} value={cam.deviceId}>
                    {cam.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => void handleFilePicked(e)}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFilePicked(e)}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!cameraError && (
                <button
                  type="button"
                  onClick={() => {
                    if (cameras.length > 1) {
                      const currentIdx = cameras.findIndex(
                        (c) => c.deviceId === (selectedDeviceId || activeDeviceId)
                      );
                      const nextCam = cameras[(currentIdx + 1) % cameras.length];
                      if (nextCam?.deviceId) {
                        setSelectedDeviceId(nextCam.deviceId);
                        return;
                      }
                    }
                    setSelectedDeviceId('');
                    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Flip Camera</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Device Camera</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Choose Image</span>
              </button>
            </div>

            {!cameraError && (
              <button
                type="button"
                disabled={!videoReady}
                onClick={handleSnapshot}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Capture Photo</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AttachmentPreviewBar({
  attachments,
  onRemove,
}: {
  attachments: AttachmentItem[];
  onRemove: (id: string) => void;
}) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((att) => (
        <div
          key={att.id}
          className="inline-flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
        >
          {att.previewUrl ? (
            <img
              src={att.previewUrl}
              alt={att.name}
              className="w-7 h-7 rounded object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <span className="w-7 h-7 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
              <FileText className="w-3.5 h-3.5" />
            </span>
          )}
          <span className="max-w-[140px] truncate font-medium">{att.name}</span>
          <button
            type="button"
            onClick={() => onRemove(att.id)}
            aria-label={`Remove ${att.name}`}
            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

interface MultimodalActionBarProps {
  attachments: AttachmentItem[];
  onAddAttachments: (items: AttachmentItem[]) => void;
  onAttachmentError: (message: string) => void;
  plugins: PluginId[];
  onTogglePlugin: (id: PluginId) => void;
  thinkHarder: boolean;
  onToggleThinkHarder: () => void;
  onStartVoiceChat?: () => void;
  onDictatePrompt?: (transcript: string) => void;
  disabled?: boolean;
}

export function MultimodalActionBar({
  attachments,
  onAddAttachments,
  onAttachmentError,
  plugins,
  onTogglePlugin,
  thinkHarder,
  onToggleThinkHarder,
  onStartVoiceChat,
  onDictatePrompt,
  disabled = false,
}: MultimodalActionBarProps) {
  const { firebaseUser, isVerified, getIdToken } = useAuth();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [isTranscribingMic, setIsTranscribingMic] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pluginsContainerRef = useRef<HTMLDivElement | null>(null);
  const dictationRecorderRef = useRef<MediaRecorder | null>(null);
  const dictationStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!pluginsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        pluginsContainerRef.current &&
        !pluginsContainerRef.current.contains(e.target as Node)
      ) {
        setPluginsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pluginsOpen]);

  const handlePhotoFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, 5 - attachments.length);
    if (remaining === 0) {
      onAttachmentError('Maximum 5 attachments allowed per request.');
      return;
    }
    try {
      const files = Array.from(fileList).slice(0, remaining);
      const items = await Promise.all(files.map((f) => compressImageFile(f, 'photo')));
      onAddAttachments(items);
    } catch (err) {
      onAttachmentError(err instanceof Error ? err.message : 'Unable to attach photo.');
    }
  };

  const handleDocumentFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, 5 - attachments.length);
    if (remaining === 0) {
      onAttachmentError('Maximum 5 attachments allowed per request.');
      return;
    }
    try {
      const files = Array.from(fileList).slice(0, remaining);
      const items = await Promise.all(files.map((f) => readDocumentFile(f)));
      onAddAttachments(items);
    } catch (err) {
      onAttachmentError(err instanceof Error ? err.message : 'Unable to attach file.');
    }
  };

  const stopMediaDictation = () => {
    try {
      if (dictationRecorderRef.current && dictationRecorderRef.current.state !== 'inactive') {
        dictationRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    dictationRecorderRef.current = null;
    if (dictationStreamRef.current) {
      dictationStreamRef.current.getTracks().forEach((t) => t.stop());
      dictationStreamRef.current = null;
    }
    setIsDictating(false);
  };

  const startMediaRecorderDictation = async (existingStream?: MediaStream) => {
    if (!onDictatePrompt) return;
    if (!firebaseUser || !isVerified) {
      existingStream?.getTracks().forEach((t) => t.stop());
      onStartVoiceChat?.();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      existingStream?.getTracks().forEach((t) => t.stop());
      onAttachmentError('Live recording is not supported in this browser. Please use Voice Chat or upload an audio clip.');
      return;
    }

    let stream = existingStream;
    if (!stream) {
      const access = await ensureMicrophoneAccess(true);
      if (!access.ok || !access.stream) {
        onAttachmentError(access.error || describeMicrophoneError(new Error('Microphone permission denied.')));
        return;
      }
      stream = access.stream;
    }

    dictationStreamRef.current = stream;
    const preferredMime = pickSupportedAudioMimeType();
    const recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    const chosenMime = normalizeRecordedAudioMimeType(recorder.mimeType || preferredMime || 'audio/webm');

    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) chunks.push(evt.data);
    };

    recorder.onstop = async () => {
      stream?.getTracks().forEach((t) => t.stop());
      dictationStreamRef.current = null;
      dictationRecorderRef.current = null;
      setIsDictating(false);

      const blob = new Blob(chunks, { type: chosenMime });
      if (blob.size < 400) return;
      setIsTranscribingMic(true);
      try {
        const audioBase64 = await blobToBase64Audio(blob);
        const token = await getIdToken();
        const resp = await fetch('/api/ai/transcribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            audioBase64,
            mimeType: chosenMime,
            languageHint: navigator.language || 'Any Language (Auto)',
            mode: 'verbatim',
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as { transcript?: string; error?: string };
        if (!resp.ok || !data.transcript) {
          throw new Error(data.error || 'Could not transcribe recording.');
        }
        onDictatePrompt(data.transcript);
      } catch (err) {
        onAttachmentError(err instanceof Error ? err.message : 'Unable to transcribe recorded speech.');
      } finally {
        setIsTranscribingMic(false);
      }
    };

    dictationRecorderRef.current = recorder;
    recorder.start(250);
    setIsDictating(true);
  };

  const handleMicDictation = async () => {
    if (!onDictatePrompt) return;
    if (dictationRecorderRef.current && dictationRecorderRef.current.state !== 'inactive') {
      stopMediaDictation();
      return;
    }

    // Acquire mic stream IMMEDIATELY inside user tap gesture so mobile/tablet OS prompts always work
    const access = await ensureMicrophoneAccess(true);
    if (!access.ok || !access.stream) {
      onAttachmentError(access.error || describeMicrophoneError(new Error('Microphone permission denied.')));
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((evt: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((evt: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    // On iOS/iPadOS Safari or browsers without Web SpeechRecognition, use MediaRecorder + Gemini 3.5 Transcribe directly
    if (!SpeechRec) {
      await startMediaRecorderDictation(access.stream);
      return;
    }

    // Release temporary stream briefly for SpeechRecognition on Android HAL, or keep for fallback
    const liveStream = access.stream;
    liveStream.getTracks().forEach((t) => t.stop());
    await new Promise((r) => setTimeout(r, 140));

    try {
      const rec = new SpeechRec();
      rec.lang = navigator.language || 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setIsDictating(true);
      rec.onresult = (evt) => {
        const text = evt.results?.[0]?.[0]?.transcript?.trim();
        if (text) onDictatePrompt(text);
      };
      rec.onerror = (evt) => {
        setIsDictating(false);
        const code = evt?.error || '';
        // Mobile Chrome often blocks Web SpeechRecognition if Google App lacks mic permission even when Chrome has Mic!
        // Seamlessly fall back to MediaRecorder + Gemini 3.5 Transcribe!
        if (
          code === 'not-allowed' ||
          code === 'service-not-allowed' ||
          code === 'audio-capture' ||
          code === 'network'
        ) {
          void startMediaRecorderDictation();
        }
      };
      rec.onend = () => setIsDictating(false);
      rec.start();
    } catch {
      setIsDictating(false);
      await startMediaRecorderDictation();
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        {/* Camera */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setCameraOpen(true)}
          title="Camera"
          aria-label="Capture photo from camera"
          className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <Camera className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span className="hidden sm:inline">Camera</span>
        </button>

        {/* Photos */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => photoInputRef.current?.click()}
          title="Photos"
          aria-label="Attach photos"
          className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span className="hidden sm:inline">Photos</span>
        </button>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handlePhotoFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Files */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          title="Files"
          aria-label="Attach documents or files"
          className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <Paperclip className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span className="hidden sm:inline">Files</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.xml,.yaml,.yml,.log,.svg"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleDocumentFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Plugins Popover */}
        <div className="relative" ref={pluginsContainerRef}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPluginsOpen((prev) => !prev)}
            title="AI Plugins"
            aria-label="Toggle AI plugins"
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 ${
              plugins.length > 0
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Plugins</span>
            {plugins.length > 0 && (
              <span className="font-mono text-[10px] font-bold">({plugins.length})</span>
            )}
          </button>

          {pluginsOpen && (
            <div className="absolute left-0 bottom-full mb-2 z-40 w-72 max-w-[85vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 space-y-1">
              <div className="px-2 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Active AI Plugins
              </div>
              {AVAILABLE_PLUGINS.map((plugin) => {
                const active = plugins.includes(plugin.id);
                return (
                  <button
                    key={plugin.id}
                    type="button"
                    onClick={() => onTogglePlugin(plugin.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg flex items-start gap-2.5 transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        active
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{plugin.label}</span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {plugin.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Think Harder */}
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleThinkHarder}
          aria-pressed={thinkHarder}
          title="Think Harder"
          aria-label="Toggle Think Harder reasoning"
          className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-50 ${
            thinkHarder
              ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Think Harder</span>
        </button>
      </div>

      <div className="flex items-center gap-1 sm:gap-1.5">
        {onDictatePrompt && (
          <button
            type="button"
            disabled={disabled || isTranscribingMic}
            onClick={() => void handleMicDictation()}
            title={isDictating ? 'Stop recording & transcribe' : 'Dictate prompt with microphone'}
            aria-label="Dictate prompt with microphone"
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 ${
              isDictating
                ? 'border-red-500 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isTranscribingMic ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {isTranscribingMic ? 'Transcribing...' : isDictating ? 'Tap to Send' : 'Dictate'}
            </span>
          </button>
        )}

        {onStartVoiceChat && (
          <button
            type="button"
            onClick={onStartVoiceChat}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            <span className="sm:hidden">Voice</span>
            <span className="hidden sm:inline">Start a Voice Chat</span>
          </button>
        )}
      </div>

      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(att) => onAddAttachments([att])}
      />
    </div>
  );
}
