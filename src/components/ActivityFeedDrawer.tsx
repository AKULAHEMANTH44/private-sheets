import React, { useMemo, useState } from 'react';
import { Monitor, Trash2, X } from 'lucide-react';
import { ActivityEntry, PresenceDevice } from '../types';
import { formatDisplayTime } from './AttendeeDrawer';

interface ActivityFeedDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: ActivityEntry[];
  devices: PresenceDevice[];
  deviceLabel: string;
  syncStatus: string;
  onClear: () => void;
}

type FeedFilter = 'all' | 'local' | 'remote' | 'priority';

const ACTION_LABEL: Record<ActivityEntry['action'], string> = {
  checkin: 'checked in',
  undo: 'undid check-in for',
  add: 'added walk-in',
  edit: 'updated details for',
  delete: 'removed',
  import: 'imported CSV rows',
  reset: 'reset check-ins',
};

export const ActivityFeedDrawer: React.FC<ActivityFeedDrawerProps> = ({
  open,
  onClose,
  entries,
  devices,
  deviceLabel,
  syncStatus,
  onClear,
}) => {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (filter === 'local' && e.isRemote) return false;
      if (filter === 'remote' && !e.isRemote) return false;
      if (filter === 'priority' && !e.isPriority) return false;
      return true;
    });
  }, [entries, filter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-[1px] no-print"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-[var(--bg-elevated)] border-l border-[var(--border-strong)] p-6 flex flex-col animate-fade-up"
        onClick={(e) => e.stopPropagation()}
        aria-label="Team activity feed"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Team activity feed
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
              {syncStatus === 'live'
                ? `${Math.max(devices.length, 1)} connected ${Math.max(devices.length, 1) === 1 ? 'desk' : 'desks'} live`
                : 'Local session history'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity feed"
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Connected desks summary */}
        <div className="py-3.5 border-b border-[var(--border-subtle)]">
          <p className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
            Active stations
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-secondary)]">
            {devices.length > 0 ? (
              devices.map((d) => (
                <span key={d.clientId} className="inline-flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{d.label}</span>
                </span>
              ))
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>{deviceLabel} (this device)</span>
              </span>
            )}
          </div>
        </div>

        {/* Filter tabs */}
        <div className="py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'local', label: 'This desk' },
                { id: 'remote', label: 'Other desks' },
                { id: 'priority', label: 'Priority' },
              ] as Array<{ id: FeedFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Chronological log */}
        <div className="flex-1 overflow-y-auto py-3">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-xs text-[var(--text-muted)]">
              No desk activity recorded in this view yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {filtered.map((entry) => (
                <li key={entry.id} className="py-3 space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {entry.desk}
                      {entry.isRemote ? '' : ' (you)'}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {formatDisplayTime(entry.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {ACTION_LABEL[entry.action]}{' '}
                    {entry.attendeeName && (
                      <strong className="text-[var(--text-primary)] font-medium">
                        {entry.attendeeName}
                      </strong>
                    )}
                    {entry.isPriority && (
                      <span className="text-[var(--warning)] font-medium"> · Priority</span>
                    )}
                  </p>
                  {entry.detail && (
                    <p className="text-[11px] text-[var(--text-muted)] truncate">{entry.detail}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {entries.length > 0 && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {entries.length} event{entries.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear feed</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
