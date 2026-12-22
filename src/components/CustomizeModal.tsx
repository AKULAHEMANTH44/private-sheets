import React from 'react';
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, RotateCcw, Volume2, X } from 'lucide-react';
import { RowDensity, ThemeId, UserPreferences, WidgetId } from '../types';
import { DEFAULT_PREFS, DEFAULT_WIDGET_ORDER } from '../lib/storage';
import { playCheckInChime } from '../lib/audio';

const ACCENT_SWATCHES = [
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Sky', hex: '#38bdf8' },
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Rose', hex: '#f43f5e' },
  { label: 'Amber', hex: '#f59e0b' },
];

interface CustomizeModalProps {
  open: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onChange: (next: UserPreferences) => void;
}

const THEMES: Array<{
  id: ThemeId;
  label: string;
  description: string;
  canvas: string;
  accent: string;
}> = [
  { id: 'obsidian', label: 'Obsidian', description: 'Minimalist dark emerald', canvas: '#0b0d10', accent: '#10b981' },
  { id: 'slate', label: 'Graphite Slate', description: 'Cool blue-steel desk', canvas: '#0f141c', accent: '#38bdf8' },
  { id: 'forest', label: 'Midnight Forest', description: 'Deep botanical dark', canvas: '#0a100e', accent: '#34d399' },
  { id: 'charcoal', label: 'Warm Charcoal', description: 'Amber architectural dark', canvas: '#11100f', accent: '#f59e0b' },
  { id: 'daylight', label: 'Daylight Paper', description: 'High-contrast light desk', canvas: '#f8fafc', accent: '#059669' },
];

const WIDGET_LABELS: Record<WidgetId, { title: string; subtitle: string }> = {
  overview: { title: 'Attendance overview', subtitle: 'Total, checked-in, remaining, arrival rate' },
  pace: { title: 'Arrival pace', subtitle: 'Check-ins grouped into 30-minute intervals' },
  tiers: { title: 'Ticket breakdown', subtitle: 'Filterable check-in progress by pass type' },
  recent: { title: 'Recent arrivals', subtitle: 'Chronological feed of latest check-ins' },
  walkin: { title: 'Quick walk-in', subtitle: 'Inline guest registration form' },
  ai: { title: 'Roster assistant', subtitle: 'Optional backend-powered event Q&A' },
};

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  open,
  onClose,
  prefs,
  onChange,
}) => {
  if (!open) return null;

  const setTheme = (theme: ThemeId) => onChange({ ...prefs, theme });
  const setDensity = (density: RowDensity) => onChange({ ...prefs, density });

  const toggleWidget = (id: WidgetId) => {
    const hidden = prefs.hiddenWidgets.includes(id)
      ? prefs.hiddenWidgets.filter((w) => w !== id)
      : [...prefs.hiddenWidgets, id];
    onChange({ ...prefs, hiddenWidgets: hidden });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const list = [...prefs.widgetOrder];
    const idx = list.indexOf(id);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    onChange({ ...prefs, widgetOrder: list });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 id="customize-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Themes & widgets
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Personalize this kiosk device. Preferences save locally on this browser.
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

        <div className="py-5 space-y-6">
          {/* Theme selector */}
          <div>
            <h3 className="text-xs font-medium text-[var(--text-secondary)] mb-3">
              Color theme
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEMES.map((t) => {
                const active = prefs.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`flex items-center gap-3 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--bg-surface-hover)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-md border border-white/10 shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: t.canvas }}
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: t.accent }}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {t.label}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {t.description}
                      </p>
                    </div>
                    {active && <Check className="w-4 h-4 text-[var(--accent)] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Custom accent color picker */}
            <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Custom accent color
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Overrides button, progress, and highlight accents with contrast-safe text.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ACCENT_SWATCHES.map((swatch) => {
                  const selected = prefs.customAccent?.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.label}
                      aria-label={`Use ${swatch.label} accent`}
                      onClick={() => onChange({ ...prefs, customAccent: swatch.hex })}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 flex items-center justify-center ${
                        selected ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-elevated)] ring-[var(--text-primary)]' : 'border border-white/15'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
                <label
                  title="Pick custom hex color"
                  className="w-7 h-7 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] overflow-hidden cursor-pointer flex items-center justify-center"
                >
                  <input
                    type="color"
                    aria-label="Pick custom accent color"
                    value={prefs.customAccent ?? '#10b981'}
                    onChange={(e) => onChange({ ...prefs, customAccent: e.target.value })}
                    className="w-9 h-9 border-0 bg-transparent p-0 cursor-pointer"
                  />
                </label>
                {prefs.customAccent && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...prefs, customAccent: null })}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap cursor-pointer pl-1"
                  >
                    Default
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Kiosk identity + density */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--border-subtle)]">
            <div>
              <label
                htmlFor="device-label-input"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-2"
              >
                Kiosk station label
              </label>
              <input
                id="device-label-input"
                type="text"
                maxLength={32}
                value={prefs.deviceLabel}
                onChange={(e) => onChange({ ...prefs, deviceLabel: e.target.value })}
                placeholder="Front Desk"
                className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                Roster row density
              </p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                {(['comfortable', 'compact'] as RowDensity[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDensity(d)}
                    className={`h-7 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                      prefs.density === d
                        ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <label className="sm:col-span-2 flex items-center justify-between gap-4 pt-2 cursor-pointer select-none">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Fast-lane check-in
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Skip the confirmation dialog on routine forward check-ins and show an Undo toast. Undo, delete, and reset always confirm.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.fastLaneMode}
                onChange={(e) => onChange({ ...prefs, fastLaneMode: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)] shrink-0 cursor-pointer"
              />
            </label>
            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]/70">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) => onChange({ ...prefs, soundEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)] shrink-0 cursor-pointer"
                />
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Audio chimes
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Play a soft arrival chime on check-in and a warm triad alert for VIP or Speaker guests.
                  </p>
                </div>
              </label>
              <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                <button
                  type="button"
                  onClick={() => playCheckInChime(false)}
                  className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium rounded-md border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>Standard</span>
                </button>
                <button
                  type="button"
                  onClick={() => playCheckInChime(true)}
                  className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium rounded-md border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>VIP</span>
                </button>
              </div>
            </div>
          </div>

          {/* Widget order & visibility */}
          <div className="pt-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Dashboard widgets
              </h3>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...prefs,
                    widgetOrder: DEFAULT_WIDGET_ORDER,
                    hiddenWidgets: [],
                  })
                }
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset layout</span>
              </button>
            </div>

            <ul className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg overflow-hidden">
              {prefs.widgetOrder.map((id, idx) => {
                const isHidden = prefs.hiddenWidgets.includes(id);
                const info = WIDGET_LABELS[id];
                return (
                  <li
                    key={id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[var(--bg-canvas)]"
                  >
                    <div className={`min-w-0 ${isHidden ? 'opacity-45' : ''}`}>
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {info.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {info.subtitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveWidget(id, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${info.title} up`}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWidget(id, 1)}
                        disabled={idx === prefs.widgetOrder.length - 1}
                        aria-label={`Move ${info.title} down`}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWidget(id)}
                        aria-label={isHidden ? `Show ${info.title}` : `Hide ${info.title}`}
                        className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_PREFS)}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Restore defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
