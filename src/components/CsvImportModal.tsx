import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileUp, Upload, X } from 'lucide-react';
import { Attendee } from '../types';

export interface ImportEntry {
  name: string;
  email: string;
  company: string;
  ticketType: string;
  checkedIn: boolean;
  timestamp: string;
  notes: string;
}

interface ParsedRow {
  lineNumber: number;
  entry: ImportEntry;
  duplicateReason: string | null;
}

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  existingAttendees: Attendee[];
  onImport: (entries: ImportEntry[]) => void;
}

function detectDelimiter(sample: string): ',' | '\t' {
  const firstLine = sample.split(/\r?\n/, 1)[0] ?? '';
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return tabs > commas ? '\t' : ',';
}

function parseDelimitedText(input: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = '';
      continue;
    }

    if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    cell += ch;
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function detectColumns(headers: string[]) {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const find = (patterns: RegExp[], exclude: number[] = []) => {
    for (const p of patterns) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && p.test(h));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const name = find([/^(full\s*)?name$/, /attendee/, /guest/, /participant/, /visitor/, /first/]);
  const used = name >= 0 ? [name] : [];

  const email = find([/e-?mail/, /mail/], used);
  if (email >= 0) used.push(email);

  const company = find([/company/, /org(anization)?/, /affiliation/, /team/, /studio/], used);
  if (company >= 0) used.push(company);

  const ticketType = find([/ticket/, /tier/, /pass/, /badge/, /role/, /category/, /type/], used);
  if (ticketType >= 0) used.push(ticketType);

  const checkedIn = find([/checked[\s_-]*in/, /status/, /arrived/, /present/], used);
  if (checkedIn >= 0) used.push(checkedIn);

  const timestamp = find([/timestamp/, /check[\s_-]*in\s*time/, /arrival/, /time/], used);
  if (timestamp >= 0) used.push(timestamp);

  const notes = find([/notes?/, /comment/, /diet/, /access/, /remarks?/], used);

  const hasHeader = name >= 0 || email >= 0 || company >= 0 || ticketType >= 0;

  return {
    hasHeader,
    name: hasHeader ? (name >= 0 ? name : 0) : 0,
    email: hasHeader ? email : 1,
    company: hasHeader ? company : 2,
    ticketType: hasHeader ? ticketType : 3,
    checkedIn: hasHeader ? checkedIn : -1,
    timestamp: hasHeader ? timestamp : -1,
    notes: hasHeader ? notes : 4,
  };
}

function isTruthy(val: string | undefined): boolean {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return v === 'yes' || v === 'true' || v === '1' || v === 'checked in' || v === 'arrived' || v === 'y';
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  open,
  onClose,
  existingAttendees,
  onImport,
}) => {
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [fileError, setFileError] = useState<string | null>(null);

  const parsed = useMemo<{
    rows: ParsedRow[];
    duplicates: number;
    ready: ImportEntry[];
    hasHeader: boolean;
  }>(() => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      return { rows: [], duplicates: 0, ready: [], hasHeader: true };
    }

    const delimiter = detectDelimiter(trimmed);
    const matrix = parseDelimitedText(trimmed, delimiter);
    if (matrix.length === 0) {
      return { rows: [], duplicates: 0, ready: [], hasHeader: true };
    }

    const cols = detectColumns(matrix[0]);
    const dataRows = cols.hasHeader ? matrix.slice(1) : matrix;

    const existingEmails = new Set(
      existingAttendees.map((a) => a.email.trim().toLowerCase()).filter(Boolean)
    );
    const existingNames = new Set(
      existingAttendees.map((a) => a.name.trim().toLowerCase()).filter(Boolean)
    );

    const seenBatchEmails = new Set<string>();
    const seenBatchNames = new Set<string>();

    const rows: ParsedRow[] = [];
    let duplicates = 0;

    dataRows.forEach((cells, idx) => {
      const name = (cols.name >= 0 ? cells[cols.name] : '')?.trim() ?? '';
      const email = (cols.email >= 0 ? cells[cols.email] : '')?.trim() ?? '';
      const company = (cols.company >= 0 ? cells[cols.company] : '')?.trim() ?? '';
      const ticketType = (cols.ticketType >= 0 ? cells[cols.ticketType] : '')?.trim() || 'General';
      const checkedRaw = cols.checkedIn >= 0 ? cells[cols.checkedIn] : '';
      const tsRaw = (cols.timestamp >= 0 ? cells[cols.timestamp] : '')?.trim() ?? '';
      const notes = (cols.notes >= 0 ? cells[cols.notes] : '')?.trim() ?? '';

      if (!name && !email) return;

      const resolvedName = name || email;
      const checkedIn = isTruthy(checkedRaw) || (cols.checkedIn < 0 && Boolean(tsRaw));
      const normEmail = email.toLowerCase();
      const normName = resolvedName.toLowerCase();

      let duplicateReason: string | null = null;
      if (normEmail && existingEmails.has(normEmail)) {
        duplicateReason = 'Email already in roster';
      } else if (existingNames.has(normName)) {
        duplicateReason = 'Name already in roster';
      } else if (normEmail && seenBatchEmails.has(normEmail)) {
        duplicateReason = 'Duplicate email in CSV';
      } else if (seenBatchNames.has(normName)) {
        duplicateReason = 'Duplicate name in CSV';
      }

      if (duplicateReason) duplicates += 1;
      if (normEmail) seenBatchEmails.add(normEmail);
      seenBatchNames.add(normName);

      rows.push({
        lineNumber: idx + (cols.hasHeader ? 2 : 1),
        entry: {
          name: resolvedName,
          email,
          company,
          ticketType,
          checkedIn,
          timestamp: checkedIn ? tsRaw || new Date().toISOString() : '',
          notes,
        },
        duplicateReason,
      });
    });

    const ready = rows
      .filter((r) => !skipDuplicates || !r.duplicateReason)
      .map((r) => r.entry);

    return { rows, duplicates, ready, hasHeader: cols.hasHeader };
  }, [rawText, existingAttendees, skipDuplicates]);

  if (!open) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    if (file.size > 4 * 1024 * 1024) {
      setFileError('File is too large (max 4 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setFileName(file.name);
      }
    };
    reader.onerror = () => setFileError('Unable to read the selected file.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = () => {
    if (parsed.ready.length === 0) return;
    const batch = parsed.ready;
    setRawText('');
    setFileName(null);
    onClose();
    onImport(batch);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 id="csv-import-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Import attendees from CSV
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Upload a CSV file or paste spreadsheet rows. Columns and duplicate guests are detected automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Upload + paste controls */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0">
              <FileUp className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{fileName ? `Replace: ${fileName}` : 'Choose CSV / TSV file'}</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                onChange={handleFile}
                className="hidden"
              />
            </label>

            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setFileName(null);
                  setFileError(null);
                }}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Clear input
              </button>
            )}
          </div>

          {fileError && <p className="text-xs text-[var(--danger)]">{fileError}</p>}

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              if (!e.target.value) setFileName(null);
            }}
            placeholder={`Full Name,Email,Company,Ticket Type,Notes\nAda Lovelace,ada@analytical.org,Engine Lab,VIP,Keynote guest\nAlan Turing,alan@bletchley.uk,Bletchley,Speaker,AV check at 08:30`}
            className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] resize-y"
          />
        </div>

        {/* Summary & Duplicate Toggle */}
        {parsed.rows.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[var(--border-subtle)] text-xs">
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                <span className="text-[var(--text-secondary)]">
                  Parsed <strong className="text-[var(--text-primary)]">{parsed.rows.length}</strong>
                </span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="text-[var(--accent)]">
                  Ready <strong>{parsed.ready.length}</strong>
                </span>
                {parsed.duplicates > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="inline-flex items-center gap-1 text-[var(--warning)]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{parsed.duplicates} duplicate{parsed.duplicates === 1 ? '' : 's'}</span>
                    </span>
                  </>
                )}
                {!parsed.hasHeader && (
                  <>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="text-[var(--text-muted)]">No header detected (positional mapping)</span>
                  </>
                )}
              </div>

              {parsed.duplicates > 0 && (
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[var(--accent)] cursor-pointer"
                  />
                  <span>Skip duplicate entries</span>
                </label>
              )}
            </div>

            {/* Preview table */}
            <div className="max-h-60 overflow-y-auto border border-[var(--border-subtle)] rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pl-3 pr-2">Guest</th>
                    <th className="py-2 px-2 hidden sm:table-cell">Ticket</th>
                    <th className="py-2 pl-2 pr-3 text-right">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {parsed.rows.slice(0, 60).map((row) => {
                    const skipped = Boolean(row.duplicateReason && skipDuplicates);
                    return (
                      <tr key={`${row.lineNumber}-${row.entry.name}`} className={skipped ? 'opacity-45' : ''}>
                        <td className="py-2 pl-3 pr-2 min-w-0">
                          <p className="font-medium text-[var(--text-primary)] truncate max-w-[260px]">
                            {row.entry.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate max-w-[260px]">
                            {[row.entry.company, row.entry.email].filter(Boolean).join(' · ') || `Line ${row.lineNumber}`}
                          </p>
                        </td>
                        <td className="py-2 px-2 hidden sm:table-cell text-[var(--text-secondary)] whitespace-nowrap">
                          {row.entry.ticketType}
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                          {row.duplicateReason ? (
                            <span className="text-[var(--warning)] font-medium">
                              {skipDuplicates ? 'Skipped · ' : ''}
                              {row.duplicateReason}
                            </span>
                          ) : (
                            <span className="text-[var(--accent)]">New</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {parsed.rows.length > 60 && (
                <p className="px-3 py-2 text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] font-mono tabular-nums">
                  Showing first 60 of {parsed.rows.length} rows
                </p>
              )}
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={parsed.ready.length === 0}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              Import {parsed.ready.length} {parsed.ready.length === 1 ? 'guest' : 'guests'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
