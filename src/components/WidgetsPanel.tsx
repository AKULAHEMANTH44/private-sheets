import React, { useMemo, useState } from 'react';
import { Check, Copy, Loader2, Send, UserPlus } from 'lucide-react';
import { Attendee, ConnectedSheet } from '../types';
import { formatDisplayTime } from './AttendeeDrawer';

export interface AttendanceStats {
  total: number;
  checkedIn: number;
  remaining: number;
  rate: number;
  last15Min: number;
  tiers: Array<{ tier: string; total: number; checkedIn: number; pct: number }>;
  recent: Attendee[];
  paceBuckets: Array<{ label: string; count: number }>;
}

export function computeAttendanceStats(attendees: Attendee[]): AttendanceStats {
  const total = attendees.length;
  const checked = attendees.filter((a) => a.checkedIn);
  const checkedIn = checked.length;
  const remaining = Math.max(0, total - checkedIn);
  const rate = total > 0 ? Math.round((checkedIn / total) * 100) : 0;

  const now = Date.now();
  const fifteenMinAgo = now - 15 * 60 * 1000;

  let last15Min = 0;
  const bucketMap = new Map<string, number>();

  for (const a of checked) {
    if (!a.timestamp) continue;
    const d = new Date(a.timestamp);
    if (Number.isNaN(d.getTime())) continue;
    if (d.getTime() >= fifteenMinAgo) last15Min += 1;
    const mins = d.getMinutes() < 30 ? '00' : '30';
    const hh = String(d.getHours()).padStart(2, '0');
    const key = `${hh}:${mins}`;
    bucketMap.set(key, (bucketMap.get(key) ?? 0) + 1);
  }

  const paceBuckets = Array.from(bucketMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-10)
    .map(([label, count]) => ({ label, count }));

  const tierMap = new Map<string, { total: number; checkedIn: number }>();
  for (const a of attendees) {
    const key = a.ticketType || 'General';
    const cur = tierMap.get(key) ?? { total: 0, checkedIn: 0 };
    cur.total += 1;
    if (a.checkedIn) cur.checkedIn += 1;
    tierMap.set(key, cur);
  }

  const tiers = Array.from(tierMap.entries())
    .map(([tier, val]) => ({
      tier,
      total: val.total,
      checkedIn: val.checkedIn,
      pct: val.total > 0 ? Math.round((val.checkedIn / val.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const recent = [...checked]
    .sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      if (Number.isNaN(ta) && Number.isNaN(tb)) return b.rowNumber - a.rowNumber;
      if (Number.isNaN(ta)) return 1;
      if (Number.isNaN(tb)) return -1;
      return tb - ta;
    })
    .slice(0, 6);

  return { total, checkedIn, remaining, rate, last15Min, tiers, recent, paceBuckets };
}

export const AttendanceOverviewWidget: React.FC<{ stats: AttendanceStats }> = ({ stats }) => {
  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <p className="text-xs text-[var(--text-muted)]">Registered</p>
          <p className="mt-1.5 text-2xl md:text-3xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
            {stats.total.toLocaleString()}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--text-muted)]">Checked in</p>
          <p className="mt-1.5 text-2xl md:text-3xl font-semibold font-mono tabular-nums text-[var(--accent)]">
            {stats.checkedIn.toLocaleString()}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--text-muted)]">Remaining</p>
          <p className="mt-1.5 text-2xl md:text-3xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
            {stats.remaining.toLocaleString()}
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs text-[var(--text-muted)]">Arrival rate</p>
            <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              {stats.last15Min} in 15m
            </span>
          </div>
          <p className="mt-1.5 text-2xl md:text-3xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
            {stats.rate}%
          </p>
        </div>
      </div>

      <div className="mt-5 h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-300 ease-out"
          style={{ width: `${stats.rate}%` }}
        />
      </div>
    </section>
  );
};

export const ArrivalPaceWidget: React.FC<{ stats: AttendanceStats }> = ({ stats }) => {
  const maxCount = useMemo(
    () => Math.max(1, ...stats.paceBuckets.map((b) => b.count)),
    [stats.paceBuckets]
  );

  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Arrival pace</h3>
        <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
          30-min intervals
        </span>
      </div>

      {stats.paceBuckets.length === 0 ? (
        <p className="mt-6 text-xs text-[var(--text-muted)] leading-relaxed">
          Check-in volume by half-hour window will appear here as guests arrive.
        </p>
      ) : (
        <div className="mt-5 flex items-end gap-2 h-28">
          {stats.paceBuckets.map((bucket) => {
            const pct = Math.max(12, Math.round((bucket.count / maxCount) * 100));
            return (
              <div key={bucket.label} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                  {bucket.count}
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className="w-full rounded-t bg-[var(--accent)]/85 transition-all duration-300"
                    style={{ height: `${pct}%` }}
                    title={`${bucket.label}: ${bucket.count} check-in(s)`}
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)] truncate">
                  {bucket.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const TicketBreakdownWidget: React.FC<{
  stats: AttendanceStats;
  onSelectTier: (tier: string) => void;
}> = ({ stats, onSelectTier }) => {
  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Ticket breakdown</h3>
        <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
          {stats.tiers.length} {stats.tiers.length === 1 ? 'tier' : 'tiers'}
        </span>
      </div>

      {stats.tiers.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          No ticket categories loaded yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {stats.tiers.slice(0, 6).map((item) => (
            <button
              key={item.tier}
              type="button"
              onClick={() => onSelectTier(item.tier)}
              className="w-full text-left group cursor-pointer"
            >
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                  {item.tier}
                </span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                  {item.checkedIn}/{item.total} · {item.pct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

export const RecentArrivalsWidget: React.FC<{
  stats: AttendanceStats;
  onSelectAttendee: (attendee: Attendee) => void;
}> = ({ stats, onSelectAttendee }) => {
  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Recent arrivals</h3>
        <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
          Latest {stats.recent.length}
        </span>
      </div>

      {stats.recent.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Confirmed check-ins will appear here in chronological order.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
          {stats.recent.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onSelectAttendee(a)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {a.name}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {a.company ? `${a.company} · ` : ''}
                    {a.ticketType}
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                  {formatDisplayTime(a.timestamp)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const WalkInWidget: React.FC<{
  onAddWalkIn: (entry: {
    name: string;
    email: string;
    company: string;
    ticketType: string;
    checkedIn: boolean;
    notes: string;
  }) => void;
  disabled?: boolean;
}> = ({ onAddWalkIn, disabled }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [ticketType, setTicketType] = useState('General');
  const [checkInNow, setCheckInNow] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || disabled) return;
    onAddWalkIn({
      name: name.trim(),
      email: email.trim(),
      company: company.trim(),
      ticketType: ticketType.trim() || 'General',
      checkedIn: checkInNow,
      notes: '',
    });
    setName('');
    setEmail('');
    setCompany('');
  };

  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Quick walk-in</h3>
        <UserPlus className="w-4 h-4 text-[var(--text-muted)]" />
      </div>

      <form onSubmit={handleSubmit} className="mt-3.5 space-y-2.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name"
          required
          className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company"
            className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={ticketType}
            onChange={(e) => setTicketType(e.target.value)}
            placeholder="Ticket tier"
            className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional)"
          className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />
        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pt-0.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checkInNow}
            onChange={(e) => setCheckInNow(e.target.checked)}
            className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
          />
          <span>Stamp arrival timestamp immediately</span>
        </label>
        <button
          type="submit"
          disabled={!name.trim() || disabled}
          className="w-full h-9 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45 cursor-pointer"
        >
          Add guest to sheet
        </button>
      </form>
    </section>
  );
};

type AiMode = 'brief' | 'draft' | 'qa';

const AI_PRESETS: Record<AiMode, string[]> = {
  brief: ['Live door briefing', 'Pending VIP & speaker list'],
  draft: ['Welcome note for arrivals', 'Reminder for waiting guests'],
  qa: ['Summarize check-in status', 'Who has not arrived yet?'],
};

export const AiAssistWidget: React.FC<{
  sheet: ConnectedSheet | null;
  attendees: Attendee[];
  stats: AttendanceStats;
  aiAvailable: boolean | null;
}> = ({ sheet, attendees, stats, aiAvailable }) => {
  const [aiMode, setAiMode] = useState<AiMode>('brief');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const ask = async (promptText: string, modeOverride?: AiMode) => {
    const trimmed = promptText.trim();
    const activeMode = modeOverride ?? aiMode;
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const resp = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeMode,
          question: trimmed,
          context: {
            sheetTitle: sheet?.title ?? 'Event Roster',
            total: stats.total,
            checkedIn: stats.checkedIn,
            remaining: stats.remaining,
            ticketBreakdown: stats.tiers,
            attendees: attendees.slice(0, 120).map((a) => ({
              name: a.name,
              company: a.company,
              ticketType: a.ticketType,
              checkedIn: a.checkedIn,
              timestamp: a.timestamp,
              notes: a.notes,
            })),
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error || 'Could not generate a response from backend AI mode.');
        return;
      }
      setAnswer(data.answer ?? '');
    } catch {
      setError('Could not reach the backend AI endpoint while offline.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  return (
    <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 animate-fade-up">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Roster assistant</h3>
        <span className="text-[11px] text-[var(--text-muted)]">Python · No API key</span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
        {(
          [
            { id: 'brief', label: 'Brief' },
            { id: 'draft', label: 'Drafts' },
            { id: 'qa', label: 'Ask' },
          ] as Array<{ id: AiMode; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setAiMode(tab.id);
              setError(null);
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              aiMode === tab.id
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <p className="mt-2.5 text-xs text-[var(--text-secondary)]">
        {aiAvailable === false
          ? 'Could not reach the Python backend. Check-in still works locally.'
          : aiMode === 'brief'
            ? 'Instant Python-powered operations brief covering arrival rate and waiting VIPs.'
            : aiMode === 'draft'
              ? 'Generate copy-ready welcome notes, SMS reminders, or PA announcements with no API key.'
              : 'Ask questions about the current attendee roster using the local Python backend.'}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {AI_PRESETS[aiMode].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              setQuestion(preset);
              ask(preset, aiMode);
            }}
            disabled={loading || attendees.length === 0}
            className="px-2.5 py-1 text-[11px] rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 cursor-pointer"
          >
            {preset}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question, aiMode);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            aiMode === 'draft'
              ? 'Describe the message to draft…'
              : aiMode === 'brief'
                ? 'Focus area (e.g. VIP desk)…'
                : 'Ask about this roster…'
          }
          className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Generate response"
          className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        </button>
      </form>

      {error && (
        <p className="mt-3 text-xs leading-relaxed text-[var(--warning)]">{error}</p>
      )}
      {answer && !error && (
        <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <div className="text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap max-h-56 overflow-y-auto">
            {answer}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-[var(--accent)]" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy text'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
