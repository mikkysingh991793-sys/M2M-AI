import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { sanitizePublicNavigationUrl } from './types';

interface BrowserQrScannerModalProps {
  isOpen: boolean;
  initialTab?: 'scan' | 'share';
  activeUrl: string;
  activeTitle: string;
  onClose: () => void;
  onOpenUrl: (url: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement | ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
}

export function BrowserQrScannerModal({
  isOpen,
  initialTab = 'scan',
  activeUrl,
  activeTitle,
  onClose,
  onOpenUrl,
}: BrowserQrScannerModalProps) {
  const [mode, setMode] = useState<'scan' | 'share'>(initialTab);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [detectedUrl, setDetectedUrl] = useState<string>('');
  const [manualInput, setManualInput] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const shareableUrl = /^https?:\/\//i.test(activeUrl) ? activeUrl : 'https://m2mai.online/m2m-browser';

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setMode(initialTab);
    setDetectedUrl('');
    setScanError(null);
    QRCode.toDataURL(shareableUrl, { width: 240, margin: 2 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));

    return () => {
      stopCamera();
    };
  }, [isOpen, initialTab, shareableUrl]);

  if (!isOpen) return null;

  const handleDetected = (raw: string) => {
    const safe = sanitizePublicNavigationUrl(raw);
    if (safe) {
      stopCamera();
      setDetectedUrl(safe);
      setScanError(null);
    } else {
      setManualInput(raw.slice(0, 300));
      setScanError('Scanned QR code is not a standard http/https website link.');
    }
  };

  const handleStartCamera = async () => {
    setScanError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera access is not available in this browser context. Upload a QR image or paste the link below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }).BarcodeDetector;
      if (!DetectorCtor) {
        setScanError('Live QR decoding requires Chromium BarcodeDetector. Use image upload or paste URL below.');
        return;
      }

      const detector = new DetectorCtor({ formats: ['qr_code'] });
      const scanFrame = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const first = codes?.[0]?.rawValue;
          if (first) {
            handleDetected(first);
            return;
          }
        } catch {
          // Continue scanning
        }
        rafRef.current = requestAnimationFrame(() => void scanFrame());
      };
      rafRef.current = requestAnimationFrame(() => void scanFrame());
    } catch {
      setScanError('Camera permission denied or unavailable. Upload a QR image or paste a URL instead.');
      stopCamera();
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    const DetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    }).BarcodeDetector;
    if (!DetectorCtor) {
      setScanError('QR image decoding is unavailable in this browser engine. Paste the website URL manually.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new DetectorCtor({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      bitmap.close();
      const value = codes?.[0]?.rawValue;
      if (value) {
        handleDetected(value);
      } else {
        setScanError('No readable QR code found in that image.');
      }
    } catch {
      setScanError('Could not scan the uploaded image.');
    }
  };

  const handleOpenManual = () => {
    const raw = detectedUrl || manualInput;
    const safe = sanitizePublicNavigationUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!safe) {
      setScanError('Please enter a valid http/https website URL.');
      return;
    }
    onOpenUrl(safe);
    onClose();
  };

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#12192E] text-slate-100 shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 bg-[#172038]">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#16C7DF]" />
            <h3 className="text-sm font-bold">M2M QR Scanner &amp; Share</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close QR dialog"
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 flex gap-1.5">
          <button
            type="button"
            onClick={() => setMode('scan')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mode === 'scan' ? 'bg-[#8055F7] text-white' : 'bg-[#0C1222] text-slate-300 border border-white/10'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>Scan QR Code</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setMode('share');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mode === 'share' ? 'bg-[#8055F7] text-white' : 'bg-[#0C1222] text-slate-300 border border-white/10'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Share This Page</span>
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {mode === 'scan' ? (
            <>
              <div className="rounded-xl border border-white/10 bg-[#0C1222] aspect-video overflow-hidden flex items-center justify-center relative">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="text-center space-y-2 p-4 text-slate-400">
                    <Camera className="w-8 h-8 mx-auto text-[#16C7DF]" />
                    <p>Scan website QR codes directly via camera or image upload.</p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : void handleStartCamera())}
                  className="flex-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{cameraActive ? 'Stop Camera' : 'Start Camera'}</span>
                </button>
                <label className="flex-1 py-2 rounded-lg border border-white/15 bg-[#0C1222] hover:bg-white/5 font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#16C7DF]" />
                  <span>Upload Image</span>
                  <input type="file" accept="image/*" onChange={(e) => void handleImageUpload(e)} className="hidden" />
                </label>
              </div>

              {scanError && (
                <p className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 text-amber-200 text-[11px]">
                  {scanError}
                </p>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-400">
                  {detectedUrl ? 'Detected Website Link' : 'Or Paste Website URL'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={detectedUrl || manualInput}
                    onChange={(e) => {
                      setDetectedUrl('');
                      setManualInput(e.target.value);
                    }}
                    placeholder="https://example.com"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-white/15 bg-[#0C1222] text-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleOpenManual}
                    className="px-3 py-2 rounded-lg bg-[#8055F7] hover:bg-[#7044ee] text-white font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center text-center space-y-3 py-2">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${shareableUrl}`}
                  className="w-52 h-52 rounded-xl bg-white p-2 border border-white/20"
                />
              ) : (
                <div className="w-52 h-52 rounded-xl bg-[#0C1222] border border-white/10 flex items-center justify-center text-slate-400">
                  Generating QR...
                </div>
              )}
              <div className="space-y-0.5 max-w-full">
                <p className="font-bold text-slate-100 truncate">{activeTitle || 'M2M Browser Page'}</p>
                <p className="text-[11px] font-mono text-slate-400 truncate max-w-[340px]">{shareableUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyShareUrl()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/15 bg-[#0C1222] hover:bg-white/10 text-xs font-semibold"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Link Copied' : 'Copy Website Link'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
