import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Check, ImageUp, Keyboard, X } from 'lucide-react';
import { Attendee } from '../types';
import { matchScannedCode } from '../lib/sandbox';
import { formatDisplayTime } from './AttendeeDrawer';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  attendees: Attendee[];
  onCheckIn: (attendee: Attendee) => void;
  onOpenBadge: (attendee: Attendee) => void;
  onAlert?: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  attendees,
  onCheckIn,
  onOpenBadge,
  onAlert,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraState, setCameraState] = useState<'idle' | 'active' | 'denied' | 'unavailable'>('idle');
  const [manualInput, setManualInput] = useState('');
  const [matched, setMatched] = useState<Attendee | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const lastDecodedRef = useRef<string>('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecoded = useCallback(
    (payload: string) => {
      const cleaned = payload.trim();
      if (!cleaned) return;
      const found = matchScannedCode(cleaned, attendees);
      if (found) {
        setMatched(found);
        setScanNotice(null);
      } else {
        setMatched(null);
        setScanNotice('No matching attendee found for that badge code.');
        onAlert?.();
      }
    },
    [attendees, onAlert]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setMatched(null);
      setScanNotice(null);
      setManualInput('');
      lastDecodedRef.current = '';
      setCameraState('idle');
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    let cancelled = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('unavailable');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('active');

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data && code.data !== lastDecodedRef.current) {
                lastDecodedRef.current = code.data;
                handleDecoded(code.data);
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err: unknown) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        setCameraState(name === 'NotAllowedError' ? 'denied' : 'unavailable');
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      stopCamera();
    };
  }, [open, stopCamera, handleDecoded, onClose]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (decoded?.data) {
          handleDecoded(decoded.data);
        } else {
          setMatched(null);
          setScanNotice('Could not detect a QR code in that image.');
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="qr-scanner-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Scan attendee badge
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Point a webcam at a Private Sheets QR badge, upload a photo, or use a handheld scanner.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera viewport */}
        <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-44 h-44 rounded-2xl border-2 border-[var(--accent)]/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {cameraState !== 'active' && (
            <div className="px-6 text-center space-y-2">
              <Camera className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {cameraState === 'denied'
                  ? 'Camera access was blocked'
                  : cameraState === 'unavailable'
                    ? 'No camera detected on this device'
                    : 'Starting camera…'}
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto">
                You can upload a badge image or enter a badge code / email below.
              </p>
            </div>
          )}
        </div>

        {/* Matched guest card */}
        {matched && (
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--accent)]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-up">
            <div className="min-w-0">
              <p className="text-xs font-mono text-[var(--accent)] tabular-nums">
                Matched · Row {matched.rowNumber} · {matched.ticketType}
              </p>
              <p className="text-base font-semibold text-[var(--text-primary)] truncate">
                {matched.name}
              </p>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {matched.checkedIn
                  ? `Already checked in at ${formatDisplayTime(matched.timestamp)}`
                  : matched.company || matched.email || 'Ready to check in'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBadge(matched);
                }}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Badge
              </button>
              {!matched.checkedIn && (
                <button
                  type="button"
                  onClick={() => {
                    onCheckIn(matched);
                    lastDecodedRef.current = '';
                    setMatched(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Check in</span>
                </button>
              )}
            </div>
          </div>
        )}

        {scanNotice && !matched && (
          <p className="text-xs text-[var(--warning)]">{scanNotice}</p>
        )}

        {/* Fallback inputs */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDecoded(manualInput);
            }}
            className="flex-1 flex gap-2"
          >
            <div className="relative flex-1 min-w-0">
              <Keyboard className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Code (GB:2), email, or name…"
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="submit"
              className="px-3 h-9 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
            >
              Find
            </button>
          </form>

          <label className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0">
            <ImageUp className="w-3.5 h-3.5" />
            <span>Upload QR</span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>
        </div>
      </div>
    </div>
  );
};
