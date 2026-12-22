import React, { useState } from 'react';
import { ArrowRight, CheckSquare, FileSpreadsheet, Radio, WifiOff } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onTrySandbox: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

const HERO_IMAGE = '/src/assets/images/kiosk_lobby_hero_1797916641932.jpg';

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  onTrySandbox,
  isSigningIn,
  notice,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="w-full px-6 md:px-10 h-16 flex items-center justify-between gap-8 border-b border-[var(--border-subtle)]">
        <span className="text-base font-semibold tracking-tight whitespace-nowrap shrink-0">
          Private Sheets
        </span>
        <div className="flex items-center gap-4 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isSigningIn ? 'Connecting…' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <section className="lg:col-span-6 flex flex-col justify-center px-6 py-12 md:px-12 lg:px-16 xl:px-20 max-w-2xl lg:max-w-none animate-fade-up">
          <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide mb-4">
            Event check-in kiosk · Google Sheets
          </p>
          <h1
            className="text-4xl md:text-5xl font-semibold tracking-tight leading-[1.08] text-[var(--text-primary)]"
            style={{ textWrap: 'balance' }}
          >
            Run front-desk check-in straight from your Google Sheet
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[var(--text-secondary)] max-w-[54ch]">
            Connect any existing attendee spreadsheet or create a new check-in roster in seconds. Search guests instantly, stamp arrival timestamps with one click, track live counts across kiosks, and keep moving even when Wi-Fi drops.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="gsi-material-button"
              onClick={onSignIn}
              disabled={isSigningIn}
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Signing in…' : 'Sign in with Google'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onTrySandbox}
              disabled={isSigningIn}
              className="h-[44px] px-5 rounded-lg border border-[var(--border-strong)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Try local sandbox
            </button>
          </div>
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            No API keys required · Practice locally or connect live Google Sheets anytime
          </p>

          {notice && (
            <p
              role="alert"
              className="mt-4 text-sm text-[var(--warning)] max-w-[54ch]"
            >
              {notice}
            </p>
          )}

          <div className="mt-12 pt-8 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Live Sheets sync</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Reads your attendee roster and writes confirmed arrival timestamps directly back to your spreadsheet.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                <CheckSquare className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Instant search & check-in</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Filter thousands of guests as you type, jump with keyboard shortcuts, and track tier arrival rates.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                <Radio className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Multi-device live rooms</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Every check-in updates connected desks immediately with active device presence per spreadsheet.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                <WifiOff className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Offline caching</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Keeps the last loaded roster searchable offline and queues updates until your connection returns.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 relative min-h-[300px] lg:min-h-full overflow-hidden border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE}
              alt="Modern dark concrete event check-in atrium desk with warm recessed lighting"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#0b0d10] via-[#12161d] to-[#19202a] flex items-center justify-center">
              <FileSpreadsheet className="w-16 h-16 text-[var(--border-strong)]" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/15" />
          <div className="absolute bottom-0 inset-x-0 p-6 md:p-10">
            <p className="text-xs text-slate-300 tracking-wide">
              How access works
            </p>
            <div className="mt-2 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <p className="text-sm text-slate-100 max-w-md leading-relaxed">
                Private Sheets requests Google Sheets permission only so you can read and update the spreadsheets you choose. No credentials are saved in browser storage.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-white hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Connect Sheets</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
