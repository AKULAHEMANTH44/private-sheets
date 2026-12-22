import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Check, Lock, Search, X } from 'lucide-react';
import { Attendee, ConnectedSheet } from '../types';
import { matchScannedCode } from '../lib/sandbox';
import { isVipOrSpeaker } from '../lib/audio';
import { formatDisplayTime } from './AttendeeDrawer';

interface SelfCheckInKioskProps {
  open: boolean;
  sheet: ConnectedSheet | null;
  attendees: Attendee[];
  exitPin: string; // Optional 4-digit PIN (empty string means simple confirm exit)
  onCheckIn: (attendee: Attendee) => Promise<void> | void;
  onAlert?: () => void;
  onUnlockExit: () => void;
}

export const SelfCheckInKiosk: React.FC<SelfCheckInKioskProps> = ({
  open,
  sheet,
  attendees,
  exitPin,
  onCheckIn,
  onAlert,
  onUnlockExit,
}) => {
  const [query, setQuery] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [welcome, setWelcome] = useState<{
    attendee: Attendee;
    alreadyCheckedIn: boolean;
    time: string;
  } | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodedRef = useRef('');
  const resetTimerRef = useRef<number | null>(null);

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

  const triggerCheckIn = useCallback(
    async (attendee: Attendee) => {
      setScanNotice(null);
      if (attendee.checkedIn) {
        setWelcome({
          attendee,
          alreadyCheckedIn: true,
          time: formatDisplayTime(attendee.timestamp),
        });
      } else {
        await onCheckIn(attendee);
        setWelcome({
          attendee,
          alreadyCheckedIn: false,
          time: formatDisplayTime(new Date().toISOString()),
        });
      }
      setQuery('');
      setScannerActive(false);
      stopCamera();
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        setWelcome(null);
        lastDecodedRef.current = '';
        inputRef.current?.focus();
      }, 4200);
    },
    [onCheckIn, stopCamera]
  );

  // Camera QR loop when toggled on
  useEffect(() => {
    if (!open || !scannerActive || welcome) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError(null);

    const start = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('No camera available on this device. Please search by name instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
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
                const found = matchScannedCode(code.data, attendees);
                if (found) {
                  triggerCheckIn(found);
                  return;
                } else {
                  setScanNotice('We could not find a registration for that badge. Please check with the front desk.');
                  onAlert?.();
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setCameraError('Camera access was denied. You can check in by typing your name below.');
        }
      }
    };

    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, scannerActive, welcome, attendees, stopCamera, triggerCheckIn, onAlert]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setScannerActive(false);
      setWelcome(null);
      setScanNotice(null);
      setUnlockOpen(false);
      setPinAttempt('');
      setPinError(null);
      lastDecodedRef.current = '';
      stopCamera();
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      return;
    }
    window.setTimeout(() => inputRef.current?.focus(), 80);
  }, [open, stopCamera]);

  // Privacy-safe matching: require >= 2 characters, cap to 5 minimal results (no emails or notes shown)
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return attendees
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.email && a.email.toLowerCase() === q) ||
          (a.company && a.company.toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [attendees, query]);

  if (!open || !sheet) return null;

  const eventName = sheet.title.replace(/\s*\(Sandbox\)$/i, '');

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (exitPin && pinAttempt.trim() !== exitPin) {
      setPinError('Incorrect PIN. Please ask an event staff member.');
      return;
    }
    setPinAttempt('');
    setPinError(null);
    setUnlockOpen(false);
    onUnlockExit();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between p-6 md:p-10 overflow-y-auto">
      {/* Subtle locked header */}
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide uppercase">
            Self check-in
          </p>
          <p className="text-sm font-semibold text-[var(--text-primary)]">{eventName}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPinAttempt('');
            setPinError(null);
            setUnlockOpen(true);
          }}
          className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Staff exit</span>
        </button>
      </header>

      {/* Main welcome / search / scan area */}
      <main className="w-full max-w-2xl mx-auto my-auto py-8">
        {welcome ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent)]/60 p-10 md:p-14 text-center space-y-4 animate-modal-in">
            <div className="w-16 h-16 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
              <Check className="w-8 h-8" />
            </div>
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--accent)]">
              {welcome.alreadyCheckedIn
                ? 'Already checked in'
                : isVipOrSpeaker(welcome.attendee.ticketType)
                  ? `Priority ${welcome.attendee.ticketType} arrival`
                  : welcome.attendee.ticketType}
            </p>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              {welcome.alreadyCheckedIn
                ? `Welcome back, ${welcome.attendee.name}`
                : `Welcome, ${welcome.attendee.name}`}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {welcome.alreadyCheckedIn
                ? `Your arrival was recorded at ${welcome.time}.`
                : isVipOrSpeaker(welcome.attendee.ticketType)
                  ? `Checked in at ${welcome.time}. Our team will greet you shortly.`
                  : `You are checked in at ${welcome.time}. Enjoy the event.`}
            </p>
            <div className="pt-4">
              <button
                type="button"
                onClick={() => {
                  if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
                  setWelcome(null);
                  lastDecodedRef.current = '';
                  inputRef.current?.focus();
                }}
                className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                Next guest
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-8 text-center">
            <div className="space-y-2.5">
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-[var(--text-primary)]">
                Welcome. Check in here.
              </h1>
              <p className="text-base text-[var(--text-secondary)] max-w-lg mx-auto">
                Enter your full name or company below, or scan the QR code on your event badge.
              </p>
            </div>

            {!scannerActive ? (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="w-5 h-5 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={inputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Type your name to find your registration…"
                    className="w-full h-14 pl-12 pr-12 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>

                {/* Minimal privacy-safe match list */}
                {query.trim().length >= 2 && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden text-left animate-fade-up">
                    {matches.length === 0 ? (
                      <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
                        No registration found for “{query}”. Please check with a staff member at the desk.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--border-subtle)]">
                        {matches.map((a) => (
                          <li key={a.id}>
                            <button
                              type="button"
                              onClick={() => triggerCheckIn(a)}
                              className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer text-left"
                            >
                              <div className="min-w-0">
                                <p className="text-base font-semibold text-[var(--text-primary)] truncate">
                                  {a.name}
                                </p>
                                <p className="text-xs text-[var(--text-secondary)] truncate">
                                  {[a.company, a.ticketType].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                              <span
                                className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                                  a.checkedIn
                                    ? 'border border-[var(--border-strong)] text-[var(--text-secondary)]'
                                    : 'bg-[var(--accent)] text-[var(--accent-text)]'
                                }`}
                              >
                                {a.checkedIn ? 'Checked in' : 'Check in'}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScanNotice(null);
                      lastDecodedRef.current = '';
                      setScannerActive(true);
                    }}
                    className="h-11 px-5 inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[var(--accent)]" />
                    <span>Scan QR badge instead</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative aspect-[4/3] max-w-md mx-auto rounded-2xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${cameraError ? 'hidden' : 'block'}`}
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  {!cameraError && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-48 h-48 rounded-2xl border-2 border-[var(--accent)] shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                    </div>
                  )}
                  {cameraError && (
                    <p className="px-6 text-sm text-[var(--text-secondary)]">{cameraError}</p>
                  )}
                </div>

                {scanNotice && (
                  <p className="text-xs text-[var(--warning)]">{scanNotice}</p>
                )}

                <button
                  type="button"
                  onClick={() => setScannerActive(false)}
                  className="h-10 px-4 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Back to name search
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="text-center text-xs text-[var(--text-muted)]">
        Need help? Please see a staff member at the reception desk.
      </footer>

      {/* Staff unlock dialog */}
      {unlockOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
          onClick={() => setUnlockOpen(false)}
        >
          <form
            onSubmit={handleUnlockSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 space-y-4 animate-modal-in"
          >
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Exit self check-in mode
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {exitPin
                  ? 'Enter the staff PIN to return to the full roster dashboard.'
                  : 'Return to the full staff check-in desk and attendee roster?'}
              </p>
            </div>

            {exitPin && (
              <div className="space-y-1.5">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoFocus
                  value={pinAttempt}
                  onChange={(e) => {
                    setPinAttempt(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="Enter staff PIN"
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm font-mono tracking-widest text-center text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                {pinError && <p className="text-xs text-[var(--danger)]">{pinError}</p>}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnlockOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                Unlock desk
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
