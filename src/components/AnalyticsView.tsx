import React, { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { Attendee, ConnectedSheet } from '../types';
import { isVipOrSpeaker } from '../lib/audio';
import { AttendanceStats } from './WidgetsPanel';

interface AnalyticsViewProps {
  sheet: ConnectedSheet;
  attendees: Attendee[];
  stats: AttendanceStats;
  onExportReport: (duplicateCount: number) => void;
  onSelectTier: (tier: string) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  sheet,
  attendees,
  stats,
  onExportReport,
  onSelectTier,
}) => {
  const derived = useMemo(() => {
    const priorityGuests = attendees.filter((a) => isVipOrSpeaker(a.ticketType));
    const priorityChecked = priorityGuests.filter((a) => a.checkedIn).length;
    const priorityRate =
      priorityGuests.length > 0 ? Math.round((priorityChecked / priorityGuests.length) * 100) : 0;

    // Peak 30m bucket
    const peakBucket = stats.paceBuckets.reduce<{ label: string; count: number } | null>(
      (best, cur) => (!best || cur.count > best.count ? cur : best),
      null
    );

    // Cumulative arrival curve points from valid check-in timestamps
    const timestamps = attendees
      .filter((a) => a.checkedIn && a.timestamp)
      .map((a) => new Date(a.timestamp).getTime())
      .filter((ms) => !Number.isNaN(ms))
      .sort((a, b) => a - b);

    const curvePoints: Array<{ label: string; total: number }> = [];
    if (timestamps.length > 0) {
      const bucketCounts = new Map<string, number>();
      for (const ms of timestamps) {
        const d = new Date(ms);
        const mins = d.getMinutes() < 30 ? '00' : '30';
        const hh = String(d.getHours()).padStart(2, '0');
        const key = `${hh}:${mins}`;
        bucketCounts.set(key, (bucketCounts.get(key) ?? 0) + 1);
      }
      let running = 0;
      for (const [label, count] of Array.from(bucketCounts.entries()).sort((a, b) =>
        a[0].localeCompare(b[0])
      )) {
        running += count;
        curvePoints.push({ label, total: running });
      }
    }

    // Organizations / companies breakdown
    const orgMap = new Map<string, { total: number; checkedIn: number }>();
    for (const a of attendees) {
      const org = a.company.trim();
      if (!org) continue;
      const cur = orgMap.get(org) ?? { total: 0, checkedIn: 0 };
      cur.total += 1;
      if (a.checkedIn) cur.checkedIn += 1;
      orgMap.set(org, cur);
    }
    const topOrgs = Array.from(orgMap.entries())
      .map(([name, val]) => ({
        name,
        total: val.total,
        checkedIn: val.checkedIn,
        pct: Math.round((val.checkedIn / val.total) * 100),
      }))
      .sort((a, b) => b.total - a.total || b.checkedIn - a.checkedIn)
      .slice(0, 8);

    // Data quality audit
    const emailSeen = new Set<string>();
    const nameSeen = new Set<string>();
    let duplicateCount = 0;
    let missingEmailCount = 0;
    let notesCount = 0;

    for (const a of attendees) {
      const email = a.email.trim().toLowerCase();
      const name = a.name.trim().toLowerCase();
      if (!email) {
        missingEmailCount += 1;
      } else if (emailSeen.has(email)) {
        duplicateCount += 1;
      } else {
        emailSeen.add(email);
      }
      if (name && nameSeen.has(name) && (!email || emailSeen.has(email))) {
        if (!email) duplicateCount += 1;
      }
      if (name) nameSeen.add(name);
      if (a.notes.trim()) notesCount += 1;
    }

    return {
      priorityTotal: priorityGuests.length,
      priorityChecked,
      priorityRate,
      peakBucket,
      curvePoints,
      topOrgs,
      duplicateCount,
      missingEmailCount,
      notesCount,
    };
  }, [attendees, stats.paceBuckets]);

  const maxPace = Math.max(1, ...stats.paceBuckets.map((b) => b.count));

  // SVG polyline geometry for cumulative arrivals
  const svgW = 560;
  const svgH = 180;
  const padX = 28;
  const padY = 20;
  const maxCurve = Math.max(1, stats.checkedIn, ...derived.curvePoints.map((p) => p.total));
  const chartPoints = derived.curvePoints.map((p, idx) => {
    const x =
      derived.curvePoints.length === 1
        ? svgW / 2
        : padX + (idx / (derived.curvePoints.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - (p.total / maxCurve) * (svgH - padY * 2);
    return { x, y, label: p.label, total: p.total };
  });

  const linePath = chartPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    chartPoints.length > 1
      ? `${linePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(svgH - padY).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(svgH - padY).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-6 animate-fade-up print-report-surface">
      {/* Analytics header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Attendance analytics
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Live conversion, arrival pacing, and roster quality for {sheet.title}.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={() => onExportReport(derived.duplicateCount)}
            disabled={attendees.length === 0}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export report</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print report</span>
          </button>
        </div>
      </div>

      {/* 6-metric KPI band */}
      <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
          <div>
            <p className="text-xs text-[var(--text-muted)]">Registered</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {stats.total.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Checked in</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--accent)]">
              {stats.checkedIn.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Remaining</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {stats.remaining.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Arrival rate</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {stats.rate}%
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">VIP & speaker</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {derived.priorityTotal > 0 ? `${derived.priorityRate}%` : '—'}
            </p>
            {derived.priorityTotal > 0 && (
              <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                {derived.priorityChecked} / {derived.priorityTotal}
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Peak 30m</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {derived.peakBucket ? derived.peakBucket.count : '—'}
            </p>
            {derived.peakBucket && (
              <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                at {derived.peakBucket.label}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cumulative arrival curve */}
        <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">
              Cumulative arrivals
            </h3>
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              {stats.checkedIn} total
            </span>
          </div>

          {chartPoints.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-[var(--text-muted)]">
              Check-in timestamps will plot here as guests arrive.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-44" role="img" aria-label="Cumulative arrival curve">
                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = svgH - padY - frac * (svgH - padY * 2);
                  return (
                    <line
                      key={frac}
                      x1={padX}
                      x2={svgW - padX}
                      y1={y}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeDasharray="3 4"
                    />
                  );
                })}
                {areaPath && (
                  <path d={areaPath} fill="var(--accent-soft)" />
                )}
                {chartPoints.length > 1 && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {chartPoints.map((p) => (
                  <g key={p.label}>
                    <circle cx={p.x} cy={p.y} r="3.5" fill="var(--accent)" />
                    <text
                      x={p.x}
                      y={svgH - 4}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--text-muted)"
                      className="font-mono"
                    >
                      {p.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>

        {/* Half-hour arrival comparison */}
        <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">
              30-minute arrival velocity
            </h3>
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              {stats.paceBuckets.length} {stats.paceBuckets.length === 1 ? 'interval' : 'intervals'}
            </span>
          </div>

          {stats.paceBuckets.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-[var(--text-muted)]">
              No timestamped check-ins recorded yet.
            </div>
          ) : (
            <div className="h-44 flex items-end gap-2 pt-4">
              {stats.paceBuckets.map((b) => {
                const hPct = Math.max(8, Math.round((b.count / maxPace) * 100));
                return (
                  <div key={b.label} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1.5">
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                      {b.count}
                    </span>
                    <div
                      className="w-full max-w-[36px] rounded-t-md bg-[var(--accent)] transition-all duration-300"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                      {b.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Tier conversion table + organizations + data quality */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-baseline justify-between">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">
              Ticket tier conversion
            </h3>
            <span className="text-xs text-[var(--text-muted)] no-print">
              Select a tier to filter roster
            </span>
          </div>
          {stats.tiers.length === 0 ? (
            <p className="p-5 text-xs text-[var(--text-muted)]">No guests loaded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 pl-5 pr-3">Tier</th>
                    <th className="py-2.5 px-3 text-right">Checked in</th>
                    <th className="py-2.5 px-3 text-right">Waiting</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {stats.tiers.map((t) => (
                    <tr
                      key={t.tier}
                      onClick={() => onSelectTier(t.tier)}
                      className="hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                    >
                      <td className="py-3 pl-5 pr-3 font-medium text-[var(--text-primary)]">
                        {t.tier}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--accent)]">
                        {t.checkedIn}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {t.total - t.checkedIn}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        {t.total}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {t.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="lg:col-span-5 space-y-6">
          {/* Top organizations */}
          <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5">
            <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
              Top organizations
            </h3>
            {derived.topOrgs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Add company names in your roster to view organization turnout.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] text-xs">
                {derived.topOrgs.map((org) => (
                  <li key={org.name} className="py-2 flex items-center justify-between gap-3">
                    <span className="text-[var(--text-primary)] truncate">{org.name}</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                      {org.checkedIn}/{org.total} · {org.pct}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Roster data quality */}
          <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5">
            <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
              Roster quality audit
            </h3>
            <dl className="divide-y divide-[var(--border-subtle)] text-xs">
              <div className="py-2 flex items-center justify-between">
                <dt className="text-[var(--text-secondary)]">Potential duplicates</dt>
                <dd
                  className={`font-mono tabular-nums font-medium ${
                    derived.duplicateCount > 0 ? 'text-[var(--warning)]' : 'text-[var(--accent)]'
                  }`}
                >
                  {derived.duplicateCount}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-[var(--text-secondary)]">Missing email addresses</dt>
                <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                  {derived.missingEmailCount}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-[var(--text-secondary)]">Guests with desk notes</dt>
                <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                  {derived.notesCount}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
};
