import React, { useEffect, useState } from 'react';
import { Check, Pencil, QrCode, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { Attendee } from '../types';

export interface AttendeeDetailsPatch {
  name: string;
  email: string;
  company: string;
  ticketType: string;
  notes: string;
}

interface AttendeeDrawerProps {
  attendee: Attendee | null;
  onClose: () => void;
  onCheckIn: (attendee: Attendee) => void;
  onUndo: (attendee: Attendee) => void;
  onSaveNotes: (attendee: Attendee, notes: string) => void;
  onSaveDetails: (attendee: Attendee, patch: AttendeeDetailsPatch) => void;
  onDelete: (attendee: Attendee) => void;
  onPrintBadge: (attendee: Attendee) => void;
}

export const formatDisplayTime = (raw: string): string => {
  if (!raw) return 'Not arrived';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
};

export const AttendeeDrawer: React.FC<AttendeeDrawerProps> = ({
  attendee,
  onClose,
  onCheckIn,
  onUndo,
  onSaveNotes,
  onSaveDetails,
  onDelete,
  onPrintBadge,
}) => {
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<AttendeeDetailsPatch>({
    name: '',
    email: '',
    company: '',
    ticketType: 'General',
    notes: '',
  });

  useEffect(() => {
    setNotes(attendee?.notes ?? '');
    setEditing(false);
    if (attendee) {
      setDraft({
        name: attendee.name,
        email: attendee.email,
        company: attendee.company,
        ticketType: attendee.ticketType || 'General',
        notes: attendee.notes,
      });
    }
  }, [attendee]);

  useEffect(() => {
    if (!attendee) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) {
          setEditing(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [attendee, editing, onClose]);

  if (!attendee) return null;

  const notesChanged = notes.trim() !== attendee.notes.trim();
  const detailsChanged =
    draft.name.trim() !== attendee.name.trim() ||
    draft.email.trim() !== attendee.email.trim() ||
    draft.company.trim() !== attendee.company.trim() ||
    draft.ticketType.trim() !== (attendee.ticketType || 'General').trim() ||
    draft.notes.trim() !== attendee.notes.trim();

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim() || !detailsChanged) return;
    onSaveDetails(attendee, {
      name: draft.name.trim(),
      email: draft.email.trim(),
      company: draft.company.trim(),
      ticketType: draft.ticketType.trim() || 'General',
      notes: draft.notes.trim(),
    });
    setEditing(false);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-[1px] no-print"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-[var(--bg-elevated)] border-l border-[var(--border-strong)] p-6 flex flex-col animate-fade-up overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        aria-label="Attendee details"
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <p className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
              Row {attendee.rowNumber} · {attendee.ticketType}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)] truncate">
              {attendee.name}
            </h2>
            {attendee.company && (
              <p className="mt-0.5 text-sm text-[var(--text-secondary)] truncate">
                {attendee.company}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!editing) {
                  setDraft({
                    name: attendee.name,
                    email: attendee.email,
                    company: attendee.company,
                    ticketType: attendee.ticketType || 'General',
                    notes: attendee.notes,
                  });
                }
                setEditing((v) => !v);
              }}
              aria-label={editing ? 'Cancel editing' : 'Edit guest details'}
              title={editing ? 'Cancel editing' : 'Edit guest details'}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                editing
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSaveEdit} className="py-5 space-y-4 flex-1">
            <div>
              <label htmlFor="edit-guest-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Full name
              </label>
              <input
                id="edit-guest-name"
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label htmlFor="edit-guest-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Email
              </label>
              <input
                id="edit-guest-email"
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                placeholder="guest@company.com"
                className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-guest-company" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Company
                </label>
                <input
                  id="edit-guest-company"
                  type="text"
                  value={draft.company}
                  onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                  placeholder="Organization"
                  className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label htmlFor="edit-guest-ticket" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Ticket tier
                </label>
                <input
                  id="edit-guest-ticket"
                  type="text"
                  list="ticket-tier-options"
                  value={draft.ticketType}
                  onChange={(e) => setDraft({ ...draft, ticketType: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <datalist id="ticket-tier-options">
                  <option value="General" />
                  <option value="VIP" />
                  <option value="Speaker" />
                  <option value="Sponsor" />
                  <option value="Press" />
                  <option value="Staff" />
                </datalist>
              </div>
            </div>

            <div>
              <label htmlFor="edit-guest-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Front-desk notes
              </label>
              <textarea
                id="edit-guest-notes"
                rows={4}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Badge adjustments, dietary preferences, VIP escort…"
                className="w-full rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={!draft.name.trim() || !detailsChanged}
                className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save guest changes</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="h-10 px-4 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="py-5 space-y-4 border-b border-[var(--border-subtle)]">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Status</p>
                  <p
                    className={`mt-1 font-medium ${
                      attendee.checkedIn ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {attendee.checkedIn ? 'Checked in' : 'Expected'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Arrival timestamp</p>
                  <p className="mt-1 font-mono text-xs text-[var(--text-primary)] tabular-nums">
                    {formatDisplayTime(attendee.timestamp)}
                  </p>
                </div>
              </div>

              {attendee.email && (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Email</p>
                  <p className="mt-1 text-sm text-[var(--text-primary)] break-all">{attendee.email}</p>
                </div>
              )}

              <div className="pt-1 flex gap-2">
                {attendee.checkedIn ? (
                  <button
                    type="button"
                    onClick={() => onUndo(attendee)}
                    className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Undo check-in</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCheckIn(attendee)}
                    className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Check in now</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPrintBadge(attendee)}
                  className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Badge</span>
                </button>
              </div>
            </div>

            <div className="py-5 space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="attendee-notes" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Front-desk notes
                </label>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Edit details
                </button>
              </div>
              <textarea
                id="attendee-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                placeholder="Badge adjustments, dietary preferences, VIP escort…"
                className="w-full rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors resize-none"
              />
              <button
                type="button"
                disabled={!notesChanged}
                onClick={() => onSaveNotes(attendee, notes.trim())}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save note to sheet</span>
              </button>
            </div>
          </>
        )}

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-xs text-[var(--text-muted)]">Remove row from spreadsheet</span>
          <button
            type="button"
            onClick={() => onDelete(attendee)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete guest</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
