import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ColumnMapping, ConnectedSheet } from '../types';
import { colIndexToLetter } from '../lib/sheets';

interface ColumnMappingModalProps {
  open: boolean;
  sheet: ConnectedSheet | null;
  onClose: () => void;
  onApply: (mapping: ColumnMapping) => void;
}

const FIELDS: Array<{ key: keyof ColumnMapping; label: string; required?: boolean }> = [
  { key: 'name', label: 'Full Name', required: true },
  { key: 'email', label: 'Email' },
  { key: 'company', label: 'Company / Organization' },
  { key: 'ticketType', label: 'Ticket Type / Tier' },
  { key: 'checkedIn', label: 'Checked In Status' },
  { key: 'timestamp', label: 'Check-In Timestamp' },
  { key: 'notes', label: 'Notes' },
];

export const ColumnMappingModal: React.FC<ColumnMappingModalProps> = ({
  open,
  sheet,
  onClose,
  onApply,
}) => {
  const [draft, setDraft] = useState<ColumnMapping>({
    name: 0,
    email: -1,
    company: -1,
    ticketType: -1,
    checkedIn: -1,
    timestamp: -1,
    notes: -1,
  });

  useEffect(() => {
    if (sheet) setDraft(sheet.mapping);
  }, [sheet, open]);

  if (!open || !sheet) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Map sheet columns
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {sheet.title} · Tab “{sheet.sheetName}”
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 -m-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-4 space-y-3">
          {FIELDS.map((field) => (
            <div key={field.key} className="grid grid-cols-5 items-center gap-3">
              <label className="col-span-2 text-xs font-medium text-[var(--text-secondary)]">
                {field.label}
                {field.required && <span className="text-[var(--accent)] ml-0.5">*</span>}
              </label>
              <select
                value={draft[field.key]}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, [field.key]: Number(e.target.value) }))
                }
                className="col-span-3 h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {!field.required && <option value={-1}>Not mapped (auto-add if needed)</option>}
                {sheet.headers.map((header, idx) => (
                  <option key={idx} value={idx}>
                    {colIndexToLetter(idx)}: {header || `Column ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            Apply mapping
          </button>
        </div>
      </div>
    </div>
  );
};
