import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { ConfirmDialogState } from '../types';

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!dialog) {
      setSubmitting(false);
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' && !submitting) {
        e.preventDefault();
        handleConfirm();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog, submitting]);

  if (!dialog) return null;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await dialog.onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const isDanger = dialog.tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="confirm-dialog-title" className="text-base font-semibold text-[var(--text-primary)]">
            {dialog.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close dialog"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer p-1 -m-1 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          {dialog.description}
        </p>

        {dialog.details && dialog.details.length > 0 && (
          <ul className="mt-4 space-y-1.5 py-3 px-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] max-h-40 overflow-y-auto">
            {dialog.details.map((line, idx) => (
              <li key={idx} className="truncate">
                {line}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-muted)] font-mono hidden sm:inline">
            Enter to confirm · Esc to cancel
          </span>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {dialog.cancelLabel ?? 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70 ${
                isDanger
                  ? 'bg-[var(--danger)] text-white hover:opacity-90'
                  : 'bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{dialog.confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
