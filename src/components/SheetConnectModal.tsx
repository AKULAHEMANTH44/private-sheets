import React, { useState } from 'react';
import { FilePlus2, Link2, Loader2, Trash2, X } from 'lucide-react';
import { SavedSheetRef } from '../types';
import { extractSpreadsheetId } from '../lib/sheets';

interface SheetConnectModalProps {
  open: boolean;
  onClose: () => void;
  recentSheets: SavedSheetRef[];
  onConnect: (spreadsheetId: string, preferredSheetName?: string) => Promise<void>;
  onCreate: (title: string) => Promise<void>;
  onRemoveRecent: (spreadsheetId: string) => void;
  canClose: boolean;
}

export const SheetConnectModal: React.FC<SheetConnectModalProps> = ({
  open,
  onClose,
  recentSheets,
  onConnect,
  onCreate,
  onRemoveRecent,
  canClose,
}) => {
  const [mode, setMode] = useState<'connect' | 'create'>('connect');
  const [sheetInput, setSheetInput] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setError('Paste a full Google Sheets URL or valid spreadsheet ID.');
      return;
    }
    setBusy(true);
    try {
      await onConnect(id);
      setSheetInput('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open that spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const title = newTitle.trim() || 'Event Check-In Roster';
    setBusy(true);
    try {
      await onCreate(title);
      setNewTitle('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenRecent = async (ref: SavedSheetRef) => {
    setError(null);
    setBusy(true);
    try {
      await onConnect(ref.spreadsheetId, ref.sheetName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open that spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-sheet-title"
      onClick={() => {
        if (canClose && !busy) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="connect-sheet-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Connect Google Sheet
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Link an existing attendee roster or start a fresh check-in spreadsheet.
            </p>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer p-1 -m-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="mt-5 inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setMode('connect');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'connect'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Open existing sheet
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'create'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Create new sheet
          </button>
        </div>

        {mode === 'connect' ? (
          <form onSubmit={handleConnectSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="sheet-url-input"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Google Sheet URL or Spreadsheet ID
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="sheet-url-input"
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  autoFocus
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                />
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Tabs and columns (Name, Email, Company, Ticket Type, Checked In, Timestamp, Notes) are detected automatically.
              </p>
            </div>

            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

            <div className="flex items-center justify-end gap-2.5">
              {canClose && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Load roster</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="new-sheet-title"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Event roster name
              </label>
              <div className="relative">
                <FilePlus2 className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-sheet-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Annual Product Summit 2026"
                  autoFocus
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                />
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Creates a new Google Sheet in your account with formatted header columns ready for walk-ins or pasting guests.
              </p>
            </div>

            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

            <div className="flex items-center justify-end gap-2.5">
              {canClose && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Create sheet</span>
              </button>
            </div>
          </form>
        )}

        {recentSheets.length > 0 && (
          <div className="mt-6 pt-5 border-t border-[var(--border-subtle)]">
            <h3 className="text-xs font-medium text-[var(--text-muted)] mb-2.5">
              Recent spreadsheets
            </h3>
            <ul className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg overflow-hidden">
              {recentSheets.map((item) => (
                <li
                  key={item.spreadsheetId}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenRecent(item)}
                    disabled={busy}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {item.sheetName} · Last opened {new Date(item.lastOpenedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.title} from recents`}
                    onClick={() => onRemoveRecent(item.spreadsheetId)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
