import {
  CachedRosterSnapshot,
  QueuedAction,
  SavedSheetRef,
  UserPreferences,
  WidgetId,
} from '../types';

const KEYS = {
  prefs: 'gatebook:prefs:v1',
  recentSheets: 'gatebook:recent-sheets:v1',
  activeSheet: 'gatebook:active-sheet:v1',
  queue: 'gatebook:offline-queue:v1',
  snapshotPrefix: 'gatebook:snapshot:v1:',
  sandboxData: 'gatebook:sandbox-data:v1',
  sandboxActive: 'gatebook:sandbox-active:v1',
} as const;

export const DEFAULT_WIDGET_ORDER: WidgetId[] = [
  'overview',
  'pace',
  'tiers',
  'recent',
  'walkin',
  'ai',
];

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'obsidian',
  density: 'comfortable',
  widgetOrder: DEFAULT_WIDGET_ORDER,
  hiddenWidgets: [],
  deviceLabel: 'Front Desk',
  fastLaneMode: false,
  soundEnabled: true,
  customAccent: null,
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function loadPreferences(): UserPreferences {
  const saved = safeRead<Partial<UserPreferences>>(KEYS.prefs, {});
  const order = Array.isArray(saved.widgetOrder)
    ? Array.from(new Set([...saved.widgetOrder.filter((w): w is WidgetId => DEFAULT_WIDGET_ORDER.includes(w)), ...DEFAULT_WIDGET_ORDER]))
    : DEFAULT_WIDGET_ORDER;
  return {
    theme: saved.theme ?? DEFAULT_PREFS.theme,
    density: saved.density ?? DEFAULT_PREFS.density,
    widgetOrder: order,
    hiddenWidgets: Array.isArray(saved.hiddenWidgets) ? saved.hiddenWidgets : [],
    deviceLabel: typeof saved.deviceLabel === 'string' && saved.deviceLabel.trim() ? saved.deviceLabel.trim().slice(0, 32) : DEFAULT_PREFS.deviceLabel,
    fastLaneMode: Boolean(saved.fastLaneMode),
    soundEnabled: saved.soundEnabled !== undefined ? Boolean(saved.soundEnabled) : true,
    customAccent: typeof saved.customAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(saved.customAccent) ? saved.customAccent : null,
  };
}

export function savePreferences(prefs: UserPreferences) {
  safeWrite(KEYS.prefs, prefs);
}

export function loadRecentSheets(): SavedSheetRef[] {
  return safeRead<SavedSheetRef[]>(KEYS.recentSheets, []);
}

export function recordRecentSheet(ref: SavedSheetRef): SavedSheetRef[] {
  const list = loadRecentSheets().filter((item) => item.spreadsheetId !== ref.spreadsheetId);
  const next = [ref, ...list].slice(0, 6);
  safeWrite(KEYS.recentSheets, next);
  safeWrite(KEYS.activeSheet, ref);
  return next;
}

export function removeRecentSheet(spreadsheetId: string): SavedSheetRef[] {
  const next = loadRecentSheets().filter((item) => item.spreadsheetId !== spreadsheetId);
  safeWrite(KEYS.recentSheets, next);
  return next;
}

export function loadActiveSheetRef(): SavedSheetRef | null {
  return safeRead<SavedSheetRef | null>(KEYS.activeSheet, null);
}

export function clearActiveSheetRef() {
  try {
    localStorage.removeItem(KEYS.activeSheet);
  } catch {
    // ignore
  }
}

export function saveRosterSnapshot(snapshot: CachedRosterSnapshot) {
  safeWrite(`${KEYS.snapshotPrefix}${snapshot.sheet.spreadsheetId}`, snapshot);
}

export function loadRosterSnapshot(spreadsheetId: string): CachedRosterSnapshot | null {
  return safeRead<CachedRosterSnapshot | null>(`${KEYS.snapshotPrefix}${spreadsheetId}`, null);
}

export function loadOfflineQueue(): QueuedAction[] {
  return safeRead<QueuedAction[]>(KEYS.queue, []);
}

export function saveOfflineQueue(queue: QueuedAction[]) {
  safeWrite(KEYS.queue, queue);
}

export function saveSandboxSnapshot(snapshot: CachedRosterSnapshot) {
  safeWrite(KEYS.sandboxData, snapshot);
}

export function loadSandboxSnapshot(): CachedRosterSnapshot | null {
  return safeRead<CachedRosterSnapshot | null>(KEYS.sandboxData, null);
}

export function clearSandboxSnapshot() {
  try {
    localStorage.removeItem(KEYS.sandboxData);
  } catch {
    // ignore
  }
}

export function setSandboxActive(active: boolean) {
  try {
    if (active) {
      localStorage.setItem(KEYS.sandboxActive, '1');
    } else {
      localStorage.removeItem(KEYS.sandboxActive);
    }
  } catch {
    // ignore
  }
}

export function isSandboxActive(): boolean {
  try {
    return localStorage.getItem(KEYS.sandboxActive) === '1';
  } catch {
    return false;
  }
}
