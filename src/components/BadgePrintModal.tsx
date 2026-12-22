import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X } from 'lucide-react';
import { Attendee, BadgePreset, ConnectedSheet } from '../types';
import { encodeBadgePayload } from '../lib/sandbox';
import { isVipOrSpeaker } from '../lib/audio';
import { formatDisplayTime } from './AttendeeDrawer';

interface BadgePrintModalProps {
  open: boolean;
  onClose: () => void;
  sheet: ConnectedSheet | null;
  attendees: Attendee[]; // 1 attendee for single badge, multiple for batch print
}

const PRESETS: Array<{ id: BadgePreset; label: string; detail: string }> = [
  { id: 'sheet', label: 'Standard sheet', detail: '2-up landscape cards' },
  { id: 'lanyard', label: 'Lanyard 3×4"', detail: 'Portrait with slot mark' },
  { id: 'thermal', label: 'Thermal 4×6"', detail: '1 label per page' },
];

export const BadgePrintModal: React.FC<BadgePrintModalProps> = ({
  open,
  onClose,
  sheet,
  attendees,
}) => {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [preset, setPreset] = useState<BadgePreset>('sheet');
  const [subtitle, setSubtitle] = useState('');
  const [showEmail, setShowEmail] = useState(false);

  useEffect(() => {
    if (!open || !sheet || attendees.length === 0) return;
    let active = true;
    const generate = async () => {
      const next: Record<string, string> = {};
      for (const a of attendees.slice(0, 60)) {
        try {
          next[a.id] = await QRCode.toDataURL(encodeBadgePayload(a, sheet.spreadsheetId), {
            width: 320,
            margin: 1,
            color: { dark: '#0f172a', light: '#ffffff' },
          });
        } catch {
          // ignore single badge generation failure
        }
      }
      if (active) setQrMap(next);
    };
    generate();
    return () => {
      active = false;
    };
  }, [open, sheet, attendees]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !sheet || attendees.length === 0) return null;

  const isSingle = attendees.length === 1;
  const eventLabel = sheet.title.replace(/\s*\(Sandbox\)$/i, '');

  const gridClass =
    preset === 'thermal'
      ? 'flex flex-col items-center gap-6 print-badge-grid print-badge-grid--thermal'
      : preset === 'lanyard'
        ? `grid ${isSingle ? 'grid-cols-1 max-w-xs mx-auto' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'} gap-4 print-badge-grid print-badge-grid--lanyard`
        : `${isSingle ? '' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'} print-badge-grid print-badge-grid--sheet`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 print-badge-overlay"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`w-full ${isSingle && preset === 'sheet' ? 'max-w-md' : 'max-w-4xl'} max-h-[90vh] overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in print-badge-surface`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)] no-print">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {isSingle ? 'Printable attendee badge' : `Print ${Math.min(attendees.length, 60)} attendee badges`}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Choose a print stock preset. Each badge encodes a unique QR code that scans straight into Private Sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preset & field controls */}
        <div className="py-4 border-b border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-md text-left transition-colors cursor-pointer whitespace-nowrap ${
                  preset === p.id
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="text-xs font-medium">{p.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Optional subtitle (e.g. Main Hall)"
              maxLength={40}
              className="h-8 w-52 px-2.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={showEmail}
                onChange={(e) => setShowEmail(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--accent)] cursor-pointer"
              />
              <span>Show email</span>
            </label>
          </div>
        </div>

        <div className={`py-5 ${gridClass}`}>
          {attendees.slice(0, 60).map((a) => {
            const isPriority = isVipOrSpeaker(a.ticketType);
            const tierColor = isPriority ? 'bg-amber-600 text-white' : 'bg-emerald-700 text-white';

            if (preset === 'lanyard') {
              return (
                <article
                  key={a.id}
                  className="rounded-xl border border-slate-300 bg-white text-slate-900 overflow-hidden flex flex-col justify-between min-h-[360px] print-badge-card print-badge-card--lanyard"
                >
                  {/* Top lanyard punch slot + tier header */}
                  <div>
                    <div className="pt-3 pb-2 flex justify-center bg-white">
                      <div className="w-12 h-2.5 rounded-full border border-dashed border-slate-300 bg-slate-50" />
                    </div>
                    <div className={`px-4 py-2 flex items-center justify-between text-[11px] font-semibold tracking-wide uppercase ${tierColor}`}>
                      <span>{a.ticketType}</span>
                      <span className="font-mono opacity-85">GB:{a.rowNumber}</span>
                    </div>
                  </div>

                  <div className="px-5 py-4 text-center flex-1 flex flex-col justify-center">
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      {subtitle ? `${eventLabel} · ${subtitle}` : eventLabel}
                    </p>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 leading-tight break-words">
                      {a.name}
                    </h3>
                    {a.company && (
                      <p className="mt-1 text-sm text-slate-600 truncate">{a.company}</p>
                    )}
                    {showEmail && a.email && (
                      <p className="mt-1 text-[11px] text-slate-500 truncate">{a.email}</p>
                    )}
                  </div>

                  <div className="px-5 pb-5 flex flex-col items-center gap-2">
                    {qrMap[a.id] ? (
                      <img
                        src={qrMap[a.id]}
                        alt={`QR code for ${a.name}`}
                        className="w-28 h-28 rounded border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="w-28 h-28 rounded border border-slate-200 bg-slate-100 animate-skeleton" />
                    )}
                    <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {a.checkedIn ? `Checked in · ${formatDisplayTime(a.timestamp)}` : 'Scan at check-in desk'}
                    </p>
                  </div>
                </article>
              );
            }

            if (preset === 'thermal') {
              return (
                <article
                  key={a.id}
                  className="w-full max-w-[384px] rounded-xl border-2 border-slate-900 bg-white text-slate-900 overflow-hidden flex flex-col justify-between min-h-[520px] print-badge-card print-badge-card--thermal"
                >
                  <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-widest truncate">
                      {a.ticketType}
                    </span>
                    <span className="text-xs font-mono opacity-80 shrink-0 tabular-nums">
                      GB:{a.rowNumber}
                    </span>
                  </div>

                  <div className="px-6 py-6 flex-1 flex flex-col items-center justify-between text-center gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {eventLabel}
                        {subtitle ? ` · ${subtitle}` : ''}
                      </p>
                      <h3 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 leading-tight break-words">
                        {a.name}
                      </h3>
                      {a.company && (
                        <p className="mt-2 text-base font-medium text-slate-700">
                          {a.company}
                        </p>
                      )}
                      {showEmail && a.email && (
                        <p className="mt-1 text-xs text-slate-500 break-all">{a.email}</p>
                      )}
                    </div>

                    <div className="flex flex-col items-center gap-2 pt-2">
                      {qrMap[a.id] ? (
                        <img
                          src={qrMap[a.id]}
                          alt={`QR code for ${a.name}`}
                          className="w-44 h-44 rounded border border-slate-300 bg-white"
                        />
                      ) : (
                        <div className="w-44 h-44 rounded border border-slate-300 bg-slate-100 animate-skeleton" />
                      )}
                      <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {a.checkedIn ? `Checked in · ${formatDisplayTime(a.timestamp)}` : '4×6" thermal label'}
                      </p>
                    </div>
                  </div>
                </article>
              );
            }

            // Standard 2-up landscape sheet card
            return (
              <article
                key={a.id}
                className="rounded-xl border border-slate-200 bg-white text-slate-900 overflow-hidden print-badge-card"
              >
                <div className={`h-1.5 w-full ${isPriority ? 'bg-amber-600' : 'bg-emerald-700'}`} />
                <div className="p-6 flex flex-col justify-between gap-5">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500 truncate">
                        {eventLabel}
                        {subtitle ? ` · ${subtitle}` : ''}
                      </p>
                      <p className={`text-xs font-semibold mt-0.5 ${isPriority ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {a.ticketType}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                      GB:{a.rowNumber}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xl font-bold tracking-tight text-slate-900 leading-tight break-words">
                        {a.name}
                      </h3>
                      {a.company && (
                        <p className="mt-1 text-sm text-slate-600 truncate">
                          {a.company}
                        </p>
                      )}
                      {showEmail && a.email && (
                        <p className="mt-0.5 text-[11px] text-slate-500 truncate">{a.email}</p>
                      )}
                      <p className="mt-3 text-[11px] font-mono text-slate-500 tabular-nums">
                        {a.checkedIn ? `Checked in · ${formatDisplayTime(a.timestamp)}` : 'Not checked in'}
                      </p>
                    </div>

                    {qrMap[a.id] ? (
                      <img
                        src={qrMap[a.id]}
                        alt={`QR code for ${a.name}`}
                        className="w-24 h-24 shrink-0 rounded border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="w-24 h-24 shrink-0 rounded border border-slate-200 bg-slate-100 animate-skeleton" />
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isSingle ? 'Print badge' : 'Print all badges'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
