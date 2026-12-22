import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Columns3,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Maximize2,
  Minimize2,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  ActivityEntry,
  Attendee,
  ColumnMapping,
  ConfirmDialogState,
  ConnectedSheet,
  QueuedAction,
  SavedSheetRef,
  UserPreferences,
  WidgetId,
} from './types';
import { clearAccessToken, googleSignIn, initAuth, logout } from './lib/auth';
import {
  appendAttendeeRow,
  appendAttendeeRowsBatch,
  createEventSpreadsheet,
  deleteAttendeeRow,
  exportAnalyticsReportCsv,
  exportRosterCsv,
  fetchSpreadsheetRoster,
  resetAllCheckIns,
  SheetsApiError,
  updateAttendeeCheckIn,
  updateAttendeeDetails,
  updateAttendeeNotes,
} from './lib/sheets';
import {
  clearSandboxSnapshot,
  isSandboxActive,
  loadActiveSheetRef,
  loadOfflineQueue,
  loadPreferences,
  loadRecentSheets,
  loadRosterSnapshot,
  loadSandboxSnapshot,
  recordRecentSheet,
  removeRecentSheet,
  saveOfflineQueue,
  savePreferences,
  saveRosterSnapshot,
  saveSandboxSnapshot,
  setSandboxActive,
} from './lib/storage';
import { isVipOrSpeaker, playAlertChime, playCheckInChime } from './lib/audio';
import { SyncEventMessage, useRealtimeSync } from './hooks/useRealtimeSync';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ConfirmDialog } from './components/ConfirmDialog';
import { SheetConnectModal } from './components/SheetConnectModal';
import { AttendeeDetailsPatch, AttendeeDrawer, formatDisplayTime } from './components/AttendeeDrawer';
import { CustomizeModal } from './components/CustomizeModal';
import { ColumnMappingModal } from './components/ColumnMappingModal';
import { QrScannerModal } from './components/QrScannerModal';
import { BadgePrintModal } from './components/BadgePrintModal';
import { CsvImportModal, ImportEntry } from './components/CsvImportModal';
import { AnalyticsView } from './components/AnalyticsView';
import { SelfCheckInKiosk } from './components/SelfCheckInKiosk';
import { ActivityFeedDrawer } from './components/ActivityFeedDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { buildSandboxData } from './lib/sandbox';
import {
  AiAssistWidget,
  ArrivalPaceWidget,
  AttendanceOverviewWidget,
  computeAttendanceStats,
  RecentArrivalsWidget,
  TicketBreakdownWidget,
  WalkInWidget,
} from './components/WidgetsPanel';

type StatusFilter = 'all' | 'waiting' | 'checkedin';
type WorkspaceView = 'roster' | 'analytics';
type SortField = 'row' | 'name' | 'ticket' | 'status' | 'arrival';
type SortDir = 'asc' | 'desc';

function applyCustomAccent(hex: string | null) {
  const root = document.documentElement;
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-hover');
    root.style.removeProperty('--accent-text');
    root.style.removeProperty('--accent-soft');
    return;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const textHex = lum > 0.42 ? '#0f172a' : '#ffffff';
  const darken = (c: number) => Math.max(0, Math.round(c * 0.84));
  root.style.setProperty('--accent', hex);
  root.style.setProperty('--accent-hover', `rgb(${darken(r)}, ${darken(g)}, ${darken(b)})`);
  root.style.setProperty('--accent-text', textHex);
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
}

interface ToastNotice {
  id: number;
  message: string;
  tone: 'neutral' | 'accent' | 'warning';
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Local rehearsal sandbox mode (opt-in only via Try local sandbox button; persisted across refreshes)
  const [sandboxMode, setSandboxMode] = useState<boolean>(() => isSandboxActive());

  // Preferences & UI state
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [activeView, setActiveView] = useState<WorkspaceView>('roster');
  const [kioskFocus, setKioskFocus] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [badgeTargets, setBadgeTargets] = useState<Attendee[]>([]);
  const [selectedAttendeeId, setSelectedAttendeeId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Locked self-check-in kiosk mode state
  const [selfCheckInSetupOpen, setSelfCheckInSetupOpen] = useState(false);
  const [selfCheckInOpen, setSelfCheckInOpen] = useState(false);
  const [selfCheckInPin, setSelfCheckInPin] = useState('');
  const [pinDraft, setPinDraft] = useState('');

  // Team activity feed state
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityEntries, setActivityEntries] = useState<ActivityEntry[]>([]);
  const [unreadActivity, setUnreadActivity] = useState(0);

  // Sheet & roster state
  const [recentSheets, setRecentSheets] = useState<SavedSheetRef[]>(() => loadRecentSheets());
  const [sheet, setSheet] = useState<ConnectedSheet | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [usingCachedSnapshot, setUsingCachedSnapshot] = useState(false);
  const [flashedIds, setFlashedIds] = useState<Set<string>>(new Set());

  // Offline queue & connectivity
  const isOnline = useOnlineStatus();
  const [offlineQueue, setOfflineQueue] = useState<QueuedAction[]>(() => loadOfflineQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);

  // Search, filtering, sorting & keyboard-first row highlight
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [onlyPriority, setOnlyPriority] = useState(false);
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [sortField, setSortField] = useState<SortField>('row');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Optional backend AI availability
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);

  const recordActivity = useCallback(
    (entry: Omit<ActivityEntry, 'id' | 'timestamp'>) => {
      const item: ActivityEntry = {
        ...entry,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setActivityEntries((prev) => [item, ...prev].slice(0, 80));
      if (entry.isRemote && !activityOpen) {
        setUnreadActivity((c) => Math.min(c + 1, 99));
      }
    },
    [activityOpen]
  );

  const pushToast = useCallback(
    (
      message: string,
      tone: ToastNotice['tone'] = 'neutral',
      options?: { actionLabel?: string; onAction?: () => void }
    ) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [
        ...prev.slice(-2),
        { id, message, tone, actionLabel: options?.actionLabel, onAction: options?.onAction },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, options?.onAction ? 6000 : 3600);
    },
    []
  );

  const flashRow = useCallback((id: string) => {
    setFlashedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    window.setTimeout(() => {
      setFlashedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 650);
  }, []);

  // Apply theme, custom accent color, and Tailwind v4 dark class
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', prefs.theme);
    if (prefs.theme === 'daylight') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    applyCustomAccent(prefs.customAccent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', prefs.theme === 'daylight' ? '#f8fafc' : '#0b0d10');
    }
    savePreferences(prefs);
  }, [prefs]);

  // Restore saved local sandbox data on reload when sandbox mode was active
  const sandboxRestoredRef = useRef(false);
  useEffect(() => {
    if (sandboxMode && !sandboxRestoredRef.current) {
      sandboxRestoredRef.current = true;
      const saved = loadSandboxSnapshot();
      const restored = saved ?? buildSandboxData();
      setSheet(restored.sheet);
      setAttendees(restored.attendees);
      setNeedsAuth(false);
    }
  }, [sandboxMode]);

  // Persist local sandbox edits across browser refreshes
  useEffect(() => {
    if (sandboxMode && sheet) {
      saveSandboxSnapshot({
        sheet,
        attendees,
        cachedAt: new Date().toISOString(),
      });
      setSandboxActive(true);
    }
  }, [sandboxMode, sheet, attendees]);

  // Persist offline queue
  useEffect(() => {
    saveOfflineQueue(offlineQueue);
  }, [offlineQueue]);

  // Check backend AI status transparently (no API key UI)
  useEffect(() => {
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.available === 'boolean') {
          setAiAvailable(d.available);
        }
      })
      .catch(() => {
        setAiAvailable(null);
      });
  }, []);

  // Initialize Firebase Auth
  useEffect(() => {
    return initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        if (!isSandboxActive()) {
          setNeedsAuth(true);
        }
        setIsCheckingAuth(false);
      }
    );
  }, []);

  // Disable old keyboard-only block; comprehensive keyboard-first effect lives below filteredAttendees
  useEffect(() => {
    setActiveRowIndex(-1);
  }, [searchQuery, statusFilter, tierFilter]);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice('Your Google Sheets session expired. Please sign in again to continue syncing.');
        return true;
      }
      return false;
    },
    []
  );

  const persistSnapshot = useCallback((nextSheet: ConnectedSheet, nextAttendees: Attendee[]) => {
    saveRosterSnapshot({
      sheet: nextSheet,
      attendees: nextAttendees,
      cachedAt: new Date().toISOString(),
    });
  }, []);

  const loadSheet = useCallback(
    async (
      spreadsheetId: string,
      preferredSheetName?: string,
      overrideToken?: string,
      customMapping?: ColumnMapping
    ) => {
      const activeToken = overrideToken ?? token;
      if (!activeToken) return;
      setLoadingRoster(true);
      setRosterError(null);
      setUsingCachedSnapshot(false);

      if (!navigator.onLine) {
        const cached = loadRosterSnapshot(spreadsheetId);
        if (cached) {
          setSheet(cached.sheet);
          setAttendees(cached.attendees);
          setUsingCachedSnapshot(true);
          setLoadingRoster(false);
          return;
        }
      }

      try {
        const { sheet: loadedSheet, attendees: loadedRows } = await fetchSpreadsheetRoster(
          spreadsheetId,
          activeToken,
          preferredSheetName,
          customMapping
        );
        setSheet(loadedSheet);
        setAttendees(loadedRows);
        setTierFilter('all');
        setSelectedAttendeeId(null);
        persistSnapshot(loadedSheet, loadedRows);
        const updatedRecents = recordRecentSheet({
          spreadsheetId: loadedSheet.spreadsheetId,
          title: loadedSheet.title,
          sheetName: loadedSheet.sheetName,
          lastOpenedAt: new Date().toISOString(),
        });
        setRecentSheets(updatedRecents);
      } catch (err) {
        if (handleApiError(err)) {
          setLoadingRoster(false);
          throw err;
        }
        const cached = loadRosterSnapshot(spreadsheetId);
        if (cached) {
          setSheet(cached.sheet);
          setAttendees(cached.attendees);
          setUsingCachedSnapshot(true);
          setRosterError('Showing cached offline roster because Google Sheets could not be reached.');
        } else {
          const msg = err instanceof Error ? err.message : 'Unable to load spreadsheet.';
          setRosterError(msg);
          throw err;
        }
      } finally {
        setLoadingRoster(false);
      }
    },
    [token, handleApiError, persistSnapshot]
  );

  // Auto-open last active sheet after sign-in
  const autoLoadedRef = useRef(false);
  useEffect(() => {
    if (!needsAuth && token && !autoLoadedRef.current) {
      autoLoadedRef.current = true;
      const active = loadActiveSheetRef();
      if (active) {
        loadSheet(active.spreadsheetId, active.sheetName, token).catch(() => {
          // Handled cleanly inside loadSheet
        });
      }
    }
    if (needsAuth) {
      autoLoadedRef.current = false;
    }
  }, [needsAuth, token, loadSheet]);

  const handleCreateSheet = useCallback(
    async (title: string) => {
      if (!token) return;
      const { sheet: created, attendees: rows } = await createEventSpreadsheet(title, token);
      setSheet(created);
      setAttendees(rows);
      setRosterError(null);
      setUsingCachedSnapshot(false);
      setTierFilter('all');
      persistSnapshot(created, rows);
      setRecentSheets(
        recordRecentSheet({
          spreadsheetId: created.spreadsheetId,
          title: created.title,
          sheetName: created.sheetName,
          lastOpenedAt: new Date().toISOString(),
        })
      );
      pushToast(`Created “${created.title}” in Google Sheets`, 'accent');
    },
    [token, persistSnapshot, pushToast]
  );

  // Real-time multi-device WebSocket sync
  const handleRemoteEvent = useCallback(
    (msg: SyncEventMessage) => {
      const remoteDesk = msg.senderLabel?.trim() || 'Other desk';
      if (msg.type === 'attendee:updated' && msg.attendee) {
        const updated = msg.attendee;
        setAttendees((prev) => {
          const exists = prev.some((a) => a.rowNumber === updated.rowNumber);
          const next = exists
            ? prev.map((a) => (a.rowNumber === updated.rowNumber ? updated : a))
            : [...prev, updated];
          if (sheet) persistSnapshot(sheet, next);
          return next;
        });
        flashRow(updated.id);
        recordActivity({
          desk: remoteDesk,
          action: updated.checkedIn ? 'checkin' : msg.summary ? 'edit' : 'undo',
          attendeeName: updated.name,
          detail: msg.summary || undefined,
          isPriority: isVipOrSpeaker(updated.ticketType),
          isRemote: true,
        });
        pushToast(
          updated.checkedIn
            ? `${remoteDesk} checked in ${updated.name}`
            : `${remoteDesk} updated ${updated.name}`,
          'neutral'
        );
      } else if (msg.type === 'attendee:added' && msg.attendee) {
        const added = msg.attendee;
        setAttendees((prev) => {
          if (prev.some((a) => a.rowNumber === added.rowNumber)) return prev;
          const next = [...prev, added];
          if (sheet) persistSnapshot(sheet, next);
          return next;
        });
        flashRow(added.id);
        recordActivity({
          desk: remoteDesk,
          action: 'add',
          attendeeName: added.name,
          detail: added.ticketType,
          isPriority: isVipOrSpeaker(added.ticketType),
          isRemote: true,
        });
        pushToast(`${remoteDesk} added ${added.name}`, 'neutral');
      } else if (msg.type === 'attendee:deleted' && typeof msg.rowIndex === 'number') {
        recordActivity({
          desk: remoteDesk,
          action: 'delete',
          attendeeName: msg.attendeeName || `Row ${msg.rowIndex}`,
          isRemote: true,
        });
        if (sheet && token && navigator.onLine) {
          loadSheet(sheet.spreadsheetId, sheet.sheetName, token).catch(() => {});
        }
      } else if (msg.type === 'roster:synced') {
        recordActivity({
          desk: remoteDesk,
          action: 'import',
          attendeeName: msg.attendeeName || 'Roster',
          detail: msg.summary || 'Synced latest changes',
          isRemote: true,
        });
        if (sheet && token && navigator.onLine) {
          loadSheet(sheet.spreadsheetId, sheet.sheetName, token).catch(() => {});
        }
      }
    },
    [sheet, token, persistSnapshot, flashRow, recordActivity, pushToast, loadSheet]
  );

  const { status: syncStatus, devices, deviceCount, broadcast } = useRealtimeSync({
    roomId: sandboxMode ? null : sheet?.spreadsheetId ?? null,
    deviceLabel: prefs.deviceLabel,
    onRemoteEvent: handleRemoteEvent,
  });

  // Local Sandbox entry/exit/reset
  const enterSandbox = () => {
    const saved = loadSandboxSnapshot();
    const { sheet: sbSheet, attendees: sbAttendees } = saved ?? buildSandboxData();
    sandboxRestoredRef.current = true;
    setSandboxActive(true);
    setSandboxMode(true);
    setNeedsAuth(false);
    setSheet(sbSheet);
    setAttendees(sbAttendees);
    setRosterError(null);
    setUsingCachedSnapshot(false);
    setSearchQuery('');
    setStatusFilter('all');
    setTierFilter('all');
    setActiveView('roster');
    pushToast(
      saved
        ? 'Resumed saved local sandbox roster'
        : 'Entered local sandbox mode · Changes save in this browser',
      'neutral'
    );
  };

  const exitSandbox = () => {
    setSandboxActive(false);
    setSandboxMode(false);
    sandboxRestoredRef.current = false;
    setSheet(null);
    setAttendees([]);
    setSelectedAttendeeId(null);
    setBadgeTargets([]);
    setScannerOpen(false);
    setActiveView('roster');
    if (!token) {
      setNeedsAuth(true);
    }
  };

  const requestResetSandboxData = () => {
    setConfirmDialog({
      title: 'Reset sandbox sample data?',
      description: 'Clears your saved local sandbox edits and restores the default 12 sample guests.',
      confirmLabel: 'Reset sample data',
      tone: 'danger',
      onConfirm: () => {
        clearSandboxSnapshot();
        const fresh = buildSandboxData();
        setSheet(fresh.sheet);
        setAttendees(fresh.attendees);
        setSelectedAttendeeId(null);
        setTierFilter('all');
        setStatusFilter('all');
        setSearchQuery('');
        pushToast('Restored default sandbox sample roster', 'neutral');
      },
    });
  };

  // Auth handlers
  const handleLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (!result) {
        setAuthNotice('Sign-in was closed before finishing. Click Sign in with Google to try again.');
        return;
      }
      setSandboxActive(false);
      setSandboxMode(false);
      sandboxRestoredRef.current = false;
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        setAuthNotice('Your browser blocked the sign-in pop-up. Please allow pop-ups for this site and try again.');
      } else if (code === 'auth/network-request-failed') {
        setAuthNotice('Network error during sign-in. Check your connection and try again.');
      } else {
        setAuthNotice(
          err instanceof Error
            ? err.message
            : 'Unable to complete Google sign-in. Please try again.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    if (sandboxMode) {
      exitSandbox();
      return;
    }
    await logout();
    setUser(null);
    setToken(null);
    setSheet(null);
    setAttendees([]);
    setNeedsAuth(true);
    setSelectedAttendeeId(null);
  };

  // Core check-in execution shared by confirmation dialog and fast-lane mode
  const performCheckIn = useCallback(
    async (attendee: Attendee, undoable = false) => {
      if (!sheet) return;
      const nowIso = new Date().toISOString();
      const displayTs = formatDisplayTime(nowIso);
      const updatedAttendee: Attendee = {
        ...attendee,
        checkedIn: true,
        timestamp: nowIso,
      };

      const rollbackAction = async () => {
        const reverted: Attendee = { ...attendee, checkedIn: false, timestamp: '' };
        if (sandboxMode) {
          setAttendees((prev) => prev.map((a) => (a.rowNumber === attendee.rowNumber ? reverted : a)));
          flashRow(attendee.id);
          pushToast(`Undid check-in for ${attendee.name}`, 'neutral');
          return;
        }
        if (!isOnline || !token) {
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? reverted : a));
            persistSnapshot(sheet, next);
            return next;
          });
          setOfflineQueue((prev) => [
            ...prev,
            {
              id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'undo',
              spreadsheetId: sheet.spreadsheetId,
              sheetName: sheet.sheetName,
              rowNumber: attendee.rowNumber,
              attendeeName: attendee.name,
              createdAt: new Date().toISOString(),
            },
          ]);
          flashRow(attendee.id);
          pushToast(`Queued undo for ${attendee.name}`, 'warning');
          return;
        }
        try {
          const nextSheet = await updateAttendeeCheckIn(sheet, attendee.rowNumber, false, '', token);
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? reverted : a));
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({ type: 'attendee:updated', attendee: reverted });
          flashRow(attendee.id);
          pushToast(`Undid check-in for ${attendee.name}`, 'neutral');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Could not undo check-in.', 'warning');
          }
        }
      };

      const isPriority = isVipOrSpeaker(attendee.ticketType);
      const notifyArrival = (prefix = 'Checked in', tone: ToastNotice['tone'] = 'accent') => {
        if (prefs.soundEnabled) playCheckInChime(isPriority);
        recordActivity({
          desk: prefs.deviceLabel,
          action: 'checkin',
          attendeeName: attendee.name,
          detail: attendee.ticketType,
          isPriority,
          isRemote: false,
        });
        pushToast(
          `${prefix} ${attendee.name}${isPriority ? ' · Priority' : ''} at ${displayTs}`,
          tone,
          undoable ? { actionLabel: 'Undo', onAction: rollbackAction } : undefined
        );
      };

      if (sandboxMode) {
        setAttendees((prev) => prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a)));
        flashRow(attendee.id);
        notifyArrival();
        return;
      }

      if (!isOnline || !token) {
        setAttendees((prev) => {
          const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
          persistSnapshot(sheet, next);
          return next;
        });
        setOfflineQueue((prev) => [
          ...prev,
          {
            id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'checkin',
            spreadsheetId: sheet.spreadsheetId,
            sheetName: sheet.sheetName,
            rowNumber: attendee.rowNumber,
            attendeeName: attendee.name,
            timestamp: nowIso,
            createdAt: nowIso,
          },
        ]);
        flashRow(attendee.id);
        notifyArrival('Queued check-in for', 'warning');
        return;
      }

      try {
        const nextSheet = await updateAttendeeCheckIn(sheet, attendee.rowNumber, true, nowIso, token);
        setSheet(nextSheet);
        setAttendees((prev) => {
          const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
          persistSnapshot(nextSheet, next);
          return next;
        });
        broadcast({ type: 'attendee:updated', attendee: updatedAttendee });
        flashRow(attendee.id);
        notifyArrival();
      } catch (err) {
        if (!handleApiError(err)) {
          pushToast(err instanceof Error ? err.message : 'Failed to update spreadsheet.', 'warning');
        }
      }
    },
    [sheet, sandboxMode, isOnline, token, prefs.soundEnabled, persistSnapshot, broadcast, flashRow, pushToast, handleApiError]
  );

  // Attendee mutation workflows (destructive actions always confirm; forward check-in respects Fast Lane)
  const requestCheckIn = useCallback(
    (attendee: Attendee) => {
      if (!sheet) return;
      if (prefs.fastLaneMode) {
        performCheckIn(attendee, true);
        return;
      }
      const displayTs = formatDisplayTime(new Date().toISOString());
      setConfirmDialog({
        title: `Check in ${attendee.name}?`,
        description: sandboxMode
          ? `Marks row ${attendee.rowNumber} in the local sandbox as checked in.`
          : isOnline
            ? `This will mark row ${attendee.rowNumber} in “${sheet.title}” as checked in and record the arrival timestamp.`
            : `You are offline. This check-in will be applied to the cached roster and queued to sync to “${sheet.title}” when online.`,
        details: [
          `Guest: ${attendee.name}${attendee.company ? ` (${attendee.company})` : ''}`,
          `Ticket: ${attendee.ticketType}`,
          `Timestamp: ${displayTs}`,
        ],
        confirmLabel: sandboxMode ? 'Confirm check-in' : isOnline ? 'Confirm check-in' : 'Queue check-in',
        tone: 'accent',
        onConfirm: () => performCheckIn(attendee, false),
      });
    },
    [sheet, prefs.fastLaneMode, sandboxMode, isOnline, performCheckIn]
  );

  const requestUndoCheckIn = (attendee: Attendee) => {
    if (!sheet) return;
    setConfirmDialog({
      title: `Undo check-in for ${attendee.name}?`,
      description: sandboxMode
        ? `Clears the check-in status and arrival timestamp on row ${attendee.rowNumber} in the local sandbox.`
        : `This will clear the checked-in status and arrival timestamp on row ${attendee.rowNumber} of “${sheet.title}”.`,
      confirmLabel: 'Undo check-in',
      tone: 'danger',
      onConfirm: async () => {
        const updatedAttendee: Attendee = { ...attendee, checkedIn: false, timestamp: '' };

        if (sandboxMode) {
          setAttendees((prev) => prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a)));
          flashRow(attendee.id);
          pushToast(`Cleared check-in for ${attendee.name}`, 'neutral');
          return;
        }

        if (!isOnline || !token) {
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
            persistSnapshot(sheet, next);
            return next;
          });
          setOfflineQueue((prev) => [
            ...prev,
            {
              id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'undo',
              spreadsheetId: sheet.spreadsheetId,
              sheetName: sheet.sheetName,
              rowNumber: attendee.rowNumber,
              attendeeName: attendee.name,
              createdAt: new Date().toISOString(),
            },
          ]);
          flashRow(attendee.id);
          pushToast(`Queued undo for ${attendee.name}`, 'warning');
          return;
        }

        try {
          const nextSheet = await updateAttendeeCheckIn(sheet, attendee.rowNumber, false, '', token);
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({ type: 'attendee:updated', attendee: updatedAttendee });
          flashRow(attendee.id);
          pushToast(`Cleared check-in for ${attendee.name}`, 'neutral');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to update spreadsheet.', 'warning');
          }
        }
      },
    });
  };

  const requestSaveNotes = (attendee: Attendee, notes: string) => {
    if (!sheet) return;
    setConfirmDialog({
      title: `Update notes for ${attendee.name}?`,
      description: sandboxMode
        ? `Updates the front-desk note on row ${attendee.rowNumber} in the local sandbox.`
        : `Writes the updated front-desk note to row ${attendee.rowNumber} in “${sheet.title}”.`,
      details: [notes || '(Empty note)'],
      confirmLabel: 'Save note',
      onConfirm: async () => {
        const updatedAttendee: Attendee = { ...attendee, notes };
        if (sandboxMode) {
          setAttendees((prev) => prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a)));
          pushToast(`Saved note for ${attendee.name}`, 'accent');
          return;
        }
        if (!isOnline || !token) {
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
            persistSnapshot(sheet, next);
            return next;
          });
          setOfflineQueue((prev) => [
            ...prev,
            {
              id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'update_notes',
              spreadsheetId: sheet.spreadsheetId,
              sheetName: sheet.sheetName,
              rowNumber: attendee.rowNumber,
              attendeeName: attendee.name,
              notes,
              createdAt: new Date().toISOString(),
            },
          ]);
          pushToast(`Queued note update for ${attendee.name}`, 'warning');
          return;
        }
        try {
          const nextSheet = await updateAttendeeNotes(sheet, attendee.rowNumber, notes, token);
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({ type: 'attendee:updated', attendee: updatedAttendee });
          pushToast(`Saved note for ${attendee.name}`, 'accent');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to save note.', 'warning');
          }
        }
      },
    });
  };

  const requestSaveDetails = (attendee: Attendee, patch: AttendeeDetailsPatch) => {
    if (!sheet) return;
    const changes: string[] = [];
    if (patch.name !== attendee.name) changes.push(`Name → ${patch.name}`);
    if (patch.email !== attendee.email) changes.push(`Email → ${patch.email || '(empty)'}`);
    if (patch.company !== attendee.company) changes.push(`Company → ${patch.company || '(empty)'}`);
    if (patch.ticketType !== attendee.ticketType) changes.push(`Ticket → ${patch.ticketType}`);
    if (patch.notes !== attendee.notes) changes.push('Updated front-desk note');
    const summaryText = changes.join(', ') || 'Updated guest record';

    setConfirmDialog({
      title: `Save changes for ${patch.name}?`,
      description: sandboxMode
        ? `Updates row ${attendee.rowNumber} in your saved local sandbox roster.`
        : `Updates row ${attendee.rowNumber} in “${sheet.title}” (${sheet.sheetName}).`,
      details: changes.slice(0, 5),
      confirmLabel: 'Save changes',
      tone: 'accent',
      onConfirm: async () => {
        const updatedAttendee: Attendee = {
          ...attendee,
          ...patch,
        };
        if (sandboxMode) {
          setAttendees((prev) => prev.map((a) => (a.id === attendee.id ? updatedAttendee : a)));
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'edit',
            attendeeName: updatedAttendee.name,
            detail: summaryText,
            isPriority: isVipOrSpeaker(updatedAttendee.ticketType),
            isRemote: false,
          });
          flashRow(attendee.id);
          pushToast(`Updated ${updatedAttendee.name}`, 'accent');
          return;
        }
        if (!isOnline || !token) {
          pushToast('Reconnect to edit full guest details directly in Google Sheets.', 'warning');
          return;
        }
        try {
          const nextSheet = await updateAttendeeDetails(sheet, attendee.rowNumber, patch, token);
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = prev.map((a) => (a.rowNumber === attendee.rowNumber ? updatedAttendee : a));
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({
            type: 'attendee:updated',
            attendee: updatedAttendee,
            summary: summaryText,
          });
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'edit',
            attendeeName: updatedAttendee.name,
            detail: summaryText,
            isPriority: isVipOrSpeaker(updatedAttendee.ticketType),
            isRemote: false,
          });
          flashRow(attendee.id);
          pushToast(`Updated ${updatedAttendee.name} in Google Sheets`, 'accent');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to update guest details.', 'warning');
          }
        }
      },
    });
  };

  const requestAddWalkIn = (entry: {
    name: string;
    email: string;
    company: string;
    ticketType: string;
    checkedIn: boolean;
    notes: string;
  }) => {
    if (!sheet) return;
    const nowIso = entry.checkedIn ? new Date().toISOString() : '';
    setConfirmDialog({
      title: `Add ${entry.name} to roster?`,
      description: sandboxMode
        ? `Adds a walk-in guest to the local sandbox roster.`
        : `Appends a new guest row to “${sheet.title}” (${sheet.sheetName}).`,
      details: [
        `Name: ${entry.name}`,
        `Ticket: ${entry.ticketType}`,
        entry.checkedIn ? `Check-in: ${formatDisplayTime(nowIso)}` : 'Check-in: Not yet arrived',
      ],
      confirmLabel: 'Add guest',
      tone: 'accent',
      onConfirm: async () => {
        if (sandboxMode) {
          const nextRow = attendees.reduce((m, a) => Math.max(m, a.rowNumber), 1) + 1;
          const added: Attendee = {
            id: `sandbox-row-${Date.now()}`,
            rowNumber: nextRow,
            name: entry.name,
            email: entry.email,
            company: entry.company,
            ticketType: entry.ticketType,
            checkedIn: entry.checkedIn,
            timestamp: nowIso,
            notes: entry.notes,
            rawRow: [],
          };
          setAttendees((prev) => [...prev, added]);
          flashRow(added.id);
          pushToast(`Added ${added.name} to sandbox`, 'accent');
          return;
        }
        if (!isOnline || !token) {
          const tempRow = attendees.reduce((m, a) => Math.max(m, a.rowNumber), 1) + 1;
          const tempAttendee: Attendee = {
            id: `pending-${Date.now()}`,
            rowNumber: tempRow,
            name: entry.name,
            email: entry.email,
            company: entry.company,
            ticketType: entry.ticketType,
            checkedIn: entry.checkedIn,
            timestamp: nowIso,
            notes: entry.notes,
            rawRow: [],
          };
          setAttendees((prev) => {
            const next = [...prev, tempAttendee];
            persistSnapshot(sheet, next);
            return next;
          });
          setOfflineQueue((prev) => [
            ...prev,
            {
              id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'add',
              spreadsheetId: sheet.spreadsheetId,
              sheetName: sheet.sheetName,
              attendeeName: entry.name,
              newAttendee: { ...entry, timestamp: nowIso },
              createdAt: new Date().toISOString(),
            },
          ]);
          pushToast(`Queued walk-in ${entry.name}`, 'warning');
          return;
        }
        try {
          const { sheet: nextSheet, attendee } = await appendAttendeeRow(
            sheet,
            { ...entry, timestamp: nowIso },
            token
          );
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = [...prev, attendee];
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({ type: 'attendee:added', attendee });
          flashRow(attendee.id);
          pushToast(`Added ${attendee.name} to Google Sheets`, 'accent');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to append guest row.', 'warning');
          }
        }
      },
    });
  };

  const requestImportCsv = (entries: ImportEntry[]) => {
    if (!sheet || entries.length === 0) return;
    setConfirmDialog({
      title: `Import ${entries.length} ${entries.length === 1 ? 'guest' : 'guests'}?`,
      description: sandboxMode
        ? `Appends ${entries.length} parsed attendee row(s) to your saved local sandbox roster.`
        : `Appends ${entries.length} parsed attendee row(s) to “${sheet.title}” (${sheet.sheetName}) in Google Sheets.`,
      details: entries.slice(0, 5).map((e) => `${e.name}${e.ticketType ? ` · ${e.ticketType}` : ''}`),
      confirmLabel: `Import ${entries.length} ${entries.length === 1 ? 'guest' : 'guests'}`,
      tone: 'accent',
      onConfirm: async () => {
        if (sandboxMode) {
          const startRow = attendees.reduce((m, a) => Math.max(m, a.rowNumber), 1) + 1;
          const added: Attendee[] = entries.map((e, idx) => ({
            id: `sandbox-csv-${Date.now()}-${idx}`,
            rowNumber: startRow + idx,
            name: e.name,
            email: e.email,
            company: e.company,
            ticketType: e.ticketType || 'General',
            checkedIn: e.checkedIn,
            timestamp: e.timestamp,
            notes: e.notes,
            rawRow: [],
          }));
          setAttendees((prev) => [...prev, ...added]);
          if (prefs.soundEnabled) playCheckInChime(false);
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'import',
            attendeeName: `${added.length} guest${added.length === 1 ? '' : 's'}`,
            detail: 'CSV import',
            isRemote: false,
          });
          pushToast(`Imported ${added.length} guests into local sandbox`, 'accent');
          return;
        }
        if (!isOnline || !token) {
          pushToast('Reconnect to import CSV rows directly into Google Sheets.', 'warning');
          return;
        }
        try {
          const { sheet: nextSheet, attendees: added } = await appendAttendeeRowsBatch(
            sheet,
            entries,
            token
          );
          setSheet(nextSheet);
          setAttendees((prev) => {
            const next = [...prev, ...added];
            persistSnapshot(nextSheet, next);
            return next;
          });
          broadcast({
            type: 'roster:synced',
            attendeeName: `${added.length} guest${added.length === 1 ? '' : 's'}`,
            summary: `Imported ${added.length} rows via CSV`,
          });
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'import',
            attendeeName: `${added.length} guest${added.length === 1 ? '' : 's'}`,
            detail: 'CSV import',
            isRemote: false,
          });
          if (prefs.soundEnabled) playCheckInChime(false);
          pushToast(`Imported ${added.length} guests into Google Sheets`, 'accent');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to import CSV rows.', 'warning');
          }
        }
      },
    });
  };

  const requestDeleteAttendee = (attendee: Attendee) => {
    if (!sheet) return;
    setConfirmDialog({
      title: `Delete ${attendee.name} from ${sandboxMode ? 'sandbox' : 'spreadsheet'}?`,
      description: sandboxMode
        ? `Removes ${attendee.name} from the local sandbox roster.`
        : `Permanently deletes row ${attendee.rowNumber} from “${sheet.title}” (${sheet.sheetName}). This cannot be undone.`,
      confirmLabel: 'Delete row',
      tone: 'danger',
      onConfirm: async () => {
        if (sandboxMode) {
          setAttendees((prev) => prev.filter((a) => a.id !== attendee.id));
          setSelectedAttendeeId(null);
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'delete',
            attendeeName: attendee.name,
            isRemote: false,
          });
          pushToast(`Deleted ${attendee.name}`, 'neutral');
          return;
        }
        if (!isOnline || !token) {
          pushToast('Reconnect to delete rows directly from Google Sheets.', 'warning');
          return;
        }
        try {
          await deleteAttendeeRow(sheet, attendee.rowNumber, token);
          setSelectedAttendeeId(null);
          await loadSheet(sheet.spreadsheetId, sheet.sheetName, token);
          broadcast({
            type: 'attendee:deleted',
            rowIndex: attendee.rowNumber,
            attendeeName: attendee.name,
          });
          recordActivity({
            desk: prefs.deviceLabel,
            action: 'delete',
            attendeeName: attendee.name,
            isRemote: false,
          });
          pushToast(`Deleted ${attendee.name}`, 'neutral');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to delete row.', 'warning');
          }
        }
      },
    });
  };

  const requestResetAll = () => {
    if (!sheet || attendees.length === 0) return;
    const checkedCount = attendees.filter((a) => a.checkedIn).length;
    if (checkedCount === 0) return;
    setConfirmDialog({
      title: 'Reset all check-ins?',
      description: sandboxMode
        ? `Clears check-in status for ${checkedCount} guest(s) in the local sandbox.`
        : `Clears the check-in status and arrival timestamp for ${checkedCount} checked-in guest(s) in “${sheet.title}” (${sheet.sheetName}). Attendee names and contact details remain intact.`,
      confirmLabel: `Reset ${checkedCount} check-ins`,
      tone: 'danger',
      onConfirm: async () => {
        if (sandboxMode) {
          setAttendees((prev) => prev.map((a) => ({ ...a, checkedIn: false, timestamp: '' })));
          pushToast('Reset all sandbox check-ins', 'neutral');
          return;
        }
        if (!isOnline || !token) {
          pushToast('Reconnect to reset check-ins in Google Sheets.', 'warning');
          return;
        }
        try {
          const nextSheet = await resetAllCheckIns(sheet, attendees, token);
          const cleared = attendees.map((a) => ({ ...a, checkedIn: false, timestamp: '' }));
          setSheet(nextSheet);
          setAttendees(cleared);
          persistSnapshot(nextSheet, cleared);
          broadcast({ type: 'roster:synced' });
          pushToast('Reset all arrival check-ins', 'neutral');
        } catch (err) {
          if (!handleApiError(err)) {
            pushToast(err instanceof Error ? err.message : 'Failed to reset check-ins.', 'warning');
          }
        }
      },
    });
  };

  const activeSheetQueue = useMemo(
    () => (sheet ? offlineQueue.filter((q) => q.spreadsheetId === sheet.spreadsheetId) : []),
    [offlineQueue, sheet]
  );

  const requestSyncOfflineQueue = () => {
    if (!sheet || !token || activeSheetQueue.length === 0) return;
    setConfirmDialog({
      title: `Sync ${activeSheetQueue.length} queued change(s)?`,
      description: `Writes your offline updates to “${sheet.title}” (${sheet.sheetName}) in order.`,
      details: activeSheetQueue.slice(0, 8).map((q) => `${q.type.toUpperCase()} · ${q.attendeeName}`),
      confirmLabel: 'Sync to Google Sheets',
      tone: 'accent',
      onConfirm: async () => {
        setSyncingQueue(true);
        let workingSheet = sheet;
        const remainingIds = new Set(activeSheetQueue.map((q) => q.id));
        try {
          for (const item of activeSheetQueue) {
            if (item.type === 'checkin' && item.rowNumber) {
              workingSheet = await updateAttendeeCheckIn(
                workingSheet,
                item.rowNumber,
                true,
                item.timestamp ?? new Date().toISOString(),
                token
              );
            } else if (item.type === 'undo' && item.rowNumber) {
              workingSheet = await updateAttendeeCheckIn(workingSheet, item.rowNumber, false, '', token);
            } else if (item.type === 'update_notes' && item.rowNumber) {
              workingSheet = await updateAttendeeNotes(workingSheet, item.rowNumber, item.notes ?? '', token);
            } else if (item.type === 'add' && item.newAttendee) {
              const res = await appendAttendeeRow(workingSheet, item.newAttendee, token);
              workingSheet = res.sheet;
            }
            remainingIds.delete(item.id);
          }
          setOfflineQueue((prev) => prev.filter((q) => !activeSheetQueue.some((a) => a.id === q.id && !remainingIds.has(a.id))));
          await loadSheet(workingSheet.spreadsheetId, workingSheet.sheetName, token);
          broadcast({ type: 'roster:synced' });
          pushToast('Synced offline queue to Google Sheets', 'accent');
        } catch (err) {
          if (!handleApiError(err)) {
            setOfflineQueue((prev) => prev.filter((q) => !activeSheetQueue.some((a) => a.id === q.id && !remainingIds.has(a.id))));
            pushToast('Some queued items could not sync yet.', 'warning');
          }
        } finally {
          setSyncingQueue(false);
        }
      },
    });
  };

  // Derived stats & filtered rows
  const stats = useMemo(() => computeAttendanceStats(attendees), [attendees]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'arrival' ? 'desc' : 'asc');
    }
  };

  const filteredAttendees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = attendees.filter((a) => {
      if (statusFilter === 'waiting' && a.checkedIn) return false;
      if (statusFilter === 'checkedin' && !a.checkedIn) return false;
      if (tierFilter !== 'all' && (a.ticketType || 'General') !== tierFilter) return false;
      if (onlyPriority && !isVipOrSpeaker(a.ticketType)) return false;
      if (onlyWithNotes && !a.notes.trim()) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.company.toLowerCase().includes(q) ||
        a.ticketType.toLowerCase().includes(q) ||
        a.notes.toLowerCase().includes(q)
      );
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'name':
          return a.name.localeCompare(b.name) * mult;
        case 'ticket':
          return a.ticketType.localeCompare(b.ticketType) * mult || a.name.localeCompare(b.name);
        case 'status':
          return (Number(a.checkedIn) - Number(b.checkedIn)) * mult || a.name.localeCompare(b.name);
        case 'arrival': {
          const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          const na = Number.isNaN(ta) ? 0 : ta;
          const nb = Number.isNaN(tb) ? 0 : tb;
          return (na - nb) * mult;
        }
        case 'row':
        default:
          return (a.rowNumber - b.rowNumber) * mult;
      }
    });
  }, [attendees, searchQuery, statusFilter, tierFilter, onlyPriority, onlyWithNotes, sortField, sortDir]);

  const selectedAttendee = useMemo(
    () => attendees.find((a) => a.id === selectedAttendeeId) ?? null,
    [attendees, selectedAttendeeId]
  );

  // Full keyboard-first navigation across search bar, guest rows, check-in, badges, and QR scanner
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const modalOpen =
        needsAuth ||
        connectOpen ||
        customizeOpen ||
        mappingOpen ||
        importOpen ||
        activityOpen ||
        selfCheckInSetupOpen ||
        selfCheckInOpen ||
        confirmDialog ||
        scannerOpen ||
        badgeTargets.length > 0;
      if (modalOpen) return;

      const target = e.target as HTMLElement | null;
      const isSearchFocused = target === searchInputRef.current;
      const inOtherInput =
        target &&
        !isSearchFocused &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (inOtherInput) return;

      if (e.key === '/' && !isSearchFocused) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'Escape' && isSearchFocused && searchQuery) {
        e.preventDefault();
        setSearchQuery('');
        return;
      }

      if (e.key.toLowerCase() === 'q' && !isSearchFocused && sheet) {
        e.preventDefault();
        setScannerOpen(true);
        return;
      }

      if (filteredAttendees.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveRowIndex((prev) => {
          const next = prev < filteredAttendees.length - 1 ? prev + 1 : 0;
          const el = document.querySelector(`[data-roster-idx="${next}"]`);
          el?.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveRowIndex((prev) => {
          const next = prev > 0 ? prev - 1 : filteredAttendees.length - 1;
          const el = document.querySelector(`[data-roster-idx="${next}"]`);
          el?.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }

      const activeAttendee = activeRowIndex >= 0 ? filteredAttendees[activeRowIndex] : null;
      if (!activeAttendee) return;

      if (e.key === 'Enter' && !isSearchFocused) {
        e.preventDefault();
        if (activeAttendee.checkedIn) {
          setSelectedAttendeeId(activeAttendee.id);
        } else {
          requestCheckIn(activeAttendee);
        }
      } else if (e.key === 'Enter' && isSearchFocused && activeRowIndex >= 0) {
        e.preventDefault();
        if (activeAttendee.checkedIn) {
          setSelectedAttendeeId(activeAttendee.id);
        } else {
          requestCheckIn(activeAttendee);
        }
      } else if (e.key.toLowerCase() === 'b' && !isSearchFocused) {
        e.preventDefault();
        setBadgeTargets([activeAttendee]);
      } else if (e.key.toLowerCase() === 'd' && !isSearchFocused) {
        e.preventDefault();
        setSelectedAttendeeId(activeAttendee.id);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    needsAuth,
    connectOpen,
    customizeOpen,
    mappingOpen,
    importOpen,
    activityOpen,
    selfCheckInSetupOpen,
    selfCheckInOpen,
    confirmDialog,
    scannerOpen,
    badgeTargets.length,
    searchQuery,
    sheet,
    filteredAttendees,
    activeRowIndex,
    requestCheckIn,
  ]);

  // Render side widgets in user-chosen order
  const sideWidgets = prefs.widgetOrder.filter(
    (id) => id !== 'overview' && !prefs.hiddenWidgets.includes(id)
  );
  const showOverview = !prefs.hiddenWidgets.includes('overview');

  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case 'pace':
        return <ArrivalPaceWidget key={id} stats={stats} />;
      case 'tiers':
        return (
          <TicketBreakdownWidget
            key={id}
            stats={stats}
            onSelectTier={(tier) => setTierFilter((prev) => (prev === tier ? 'all' : tier))}
          />
        );
      case 'recent':
        return (
          <RecentArrivalsWidget
            key={id}
            stats={stats}
            onSelectAttendee={(a) => setSelectedAttendeeId(a.id)}
          />
        );
      case 'walkin':
        return (
          <WalkInWidget
            key={id}
            onAddWalkIn={requestAddWalkIn}
            disabled={!sheet}
          />
        );
      case 'ai':
        return (
          <AiAssistWidget
            key={id}
            sheet={sheet}
            attendees={attendees}
            stats={stats}
            aiAvailable={aiAvailable}
          />
        );
      default:
        return null;
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Checking Google session…</p>
      </div>
    );
  }

  if (needsAuth && !sandboxMode) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        onTrySandbox={enterSandbox}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const rowPy = prefs.density === 'compact' ? 'py-2' : 'py-3';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Clean 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-15 px-4 md:px-8 flex items-center justify-between gap-8 bg-[var(--bg-canvas)]/95 backdrop-blur border-b border-[var(--border-subtle)] no-print">
        <button
          type="button"
          onClick={() => (sandboxMode ? undefined : setConnectOpen(true))}
          className="text-base font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Private Sheets
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={() => (sandboxMode ? handleLogin() : setConnectOpen(true))}
            className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sheets
          </button>
          <button
            type="button"
            onClick={() => setCustomizeOpen(true)}
            className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Themes
          </button>
          <button
            type="button"
            disabled={!sheet || attendees.length === 0}
            onClick={() => sheet && exportRosterCsv(sheet, attendees)}
            className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
          >
            Export
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {sandboxMode ? 'Exit sandbox' : 'Sign out'}
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => (sandboxMode ? handleLogin() : setConnectOpen(true))}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {sandboxMode ? 'Connect Google' : sheet ? 'Switch sheet' : 'Connect sheet'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 space-y-6 ${
          badgeTargets.length > 0 ? 'no-print' : ''
        }`}
      >
        {/* Local Sandbox Banner */}
        {sandboxMode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs no-print">
            <span className="text-[var(--text-secondary)]">
              Local sandbox mode · Saved automatically in this browser across refreshes. Connect Google Sheets to sync live event desks.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={requestResetSandboxData}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
              >
                Reset sample
              </button>
              <button
                type="button"
                onClick={exitSandbox}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
              >
                Exit sandbox
              </button>
              <button
                type="button"
                onClick={handleLogin}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in with Google
              </button>
            </div>
          </div>
        )}

        {/* Offline / Cached / Queue strip */}
        {!sandboxMode && (!isOnline || activeSheetQueue.length > 0 || usingCachedSnapshot) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs no-print">
            <div className="flex items-center gap-2.5 text-[var(--warning)]">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {!isOnline
                  ? 'Offline mode · Using cached roster snapshot.'
                  : usingCachedSnapshot
                    ? 'Showing cached offline roster.'
                    : `${activeSheetQueue.length} offline check-in change(s) ready to sync to Google Sheets.`}
              </span>
            </div>
            {isOnline && activeSheetQueue.length > 0 && (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={requestSyncOfflineQueue}
                className="px-3 py-1.5 rounded-lg bg-[var(--warning)] text-black font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {syncingQueue ? 'Syncing…' : `Sync ${activeSheetQueue.length} change(s)`}
              </button>
            )}
          </div>
        )}

        {/* Empty state when no Google Sheet is connected yet */}
        {!sheet && !loadingRoster ? (
          <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-6 py-16 text-center max-w-2xl mx-auto my-8 animate-fade-up">
            <FileSpreadsheet className="w-10 h-10 text-[var(--accent)] mx-auto" />
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Connect a Google Sheet to begin check-in
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)] max-w-md mx-auto">
              Signed in as <span className="text-[var(--text-primary)] font-medium">{user?.email ?? 'Google account'}</span>. Paste an existing attendee spreadsheet URL or create a fresh roster sheet ready for walk-ins.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Connect or create sheet
              </button>
              <button
                type="button"
                onClick={() => setCustomizeOpen(true)}
                className="px-5 py-2.5 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Customize theme
              </button>
            </div>
            {rosterError && (
              <p className="mt-4 text-xs text-[var(--danger)]">{rosterError}</p>
            )}
          </section>
        ) : (
          <>
            {/* Event title & workspace utility toolbar */}
            <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2 border-b border-[var(--border-subtle)] no-print">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span>{sheet?.sheetName ?? 'Loading tab…'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {syncStatus === 'live'
                      ? `${deviceCount} ${deviceCount === 1 ? 'device' : 'devices'} synced`
                      : syncStatus === 'reconnecting'
                        ? 'Reconnecting…'
                        : 'Local mode'}
                  </span>
                  {sheet?.lastSyncedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Synced {formatDisplayTime(sheet.lastSyncedAt)}
                      </span>
                    </>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-3 min-w-0">
                  <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-[var(--text-primary)] truncate">
                    {sheet?.title ?? 'Loading roster…'}
                  </h1>
                  {sheet && !sandboxMode && (
                    <a
                      href={`https://docs.google.com/spreadsheets/d/${sheet.spreadsheetId}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open spreadsheet in Google Sheets"
                      className="text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* View switcher: Roster / Analytics */}
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] shrink-0">
                  {(['roster', 'analytics'] as WorkspaceView[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setActiveView(v)}
                      className={`h-8 px-3 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeView === v
                          ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>

                {sheet && !sandboxMode && sheet.tabs.length > 1 && (
                  <select
                    aria-label="Select sheet tab"
                    value={sheet.sheetName}
                    onChange={(e) => loadSheet(sheet.spreadsheetId, e.target.value)}
                    className="h-9 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                  >
                    {sheet.tabs.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        Tab: {tab.title}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setPrefs((prev) => {
                      const next = !prev.fastLaneMode;
                      pushToast(
                        next
                          ? 'Fast lane ON · Forward check-ins stamp immediately with Undo toast'
                          : 'Fast lane OFF · Confirming every check-in',
                        'neutral'
                      );
                      return { ...prev, fastLaneMode: next };
                    })
                  }
                  className={`h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    prefs.fastLaneMode
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{prefs.fastLaneMode ? 'Fast lane on' : 'Fast lane'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  disabled={!sheet}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  disabled={!sheet}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Scan QR</span>
                </button>

                <button
                  type="button"
                  onClick={() => setBadgeTargets(filteredAttendees.slice(0, 60))}
                  disabled={!sheet || filteredAttendees.length === 0}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Badges</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPinDraft('');
                    setSelfCheckInSetupOpen(true);
                  }}
                  disabled={!sheet}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Self check-in</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivityOpen(true);
                    setUnreadActivity(0);
                  }}
                  className="relative h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Activity</span>
                  {unreadActivity > 0 && (
                    <span className="ml-0.5 text-[10px] font-mono tabular-nums text-[var(--accent)]">
                      ({unreadActivity})
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                  }
                  aria-label={prefs.soundEnabled ? 'Mute check-in chimes' : 'Enable check-in chimes'}
                  title={prefs.soundEnabled ? 'Chimes on' : 'Chimes muted'}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors shrink-0 cursor-pointer"
                >
                  {prefs.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>

                {!sandboxMode && (
                  <button
                    type="button"
                    onClick={() => setMappingOpen(true)}
                    disabled={!sheet}
                    className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>Columns</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCustomizeOpen(true)}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Widgets</span>
                </button>

                {activeView === 'roster' && (
                  <button
                    type="button"
                    onClick={() => setKioskFocus((v) => !v)}
                    className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {kioskFocus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    <span>{kioskFocus ? 'Show widgets' : 'Focus mode'}</span>
                  </button>
                )}

                {!sandboxMode && (
                  <button
                    type="button"
                    disabled={!sheet || loadingRoster || !isOnline}
                    onClick={() => sheet && loadSheet(sheet.spreadsheetId, sheet.sheetName)}
                    className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRoster ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                )}
              </div>
            </section>

            {activeView === 'analytics' && sheet ? (
              <AnalyticsView
                sheet={sheet}
                attendees={attendees}
                stats={stats}
                onExportReport={(duplicateCount) =>
                  exportAnalyticsReportCsv(sheet, {
                    total: stats.total,
                    checkedIn: stats.checkedIn,
                    remaining: stats.remaining,
                    rate: stats.rate,
                    tiers: stats.tiers,
                    paceBuckets: stats.paceBuckets,
                    duplicateCount,
                  })
                }
                onSelectTier={(tier) => {
                  setTierFilter(tier);
                  setActiveView('roster');
                }}
              />
            ) : (
            <>
            {/* Full-width Attendance Overview KPI Widget */}
            {showOverview && <AttendanceOverviewWidget stats={stats} />}

            {/* Main Workspace Split */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Primary Attendee Roster & Instant Search */}
              <section
                className={`${
                  kioskFocus || sideWidgets.length === 0 ? 'xl:col-span-12' : 'xl:col-span-8'
                } rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]`}
              >
                {/* Pinned Search & Filter Toolbar */}
                <div className="sticky top-15 z-20 p-4 bg-[var(--bg-surface)]/95 backdrop-blur rounded-t-xl border-b border-[var(--border-subtle)] space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search name, company, email, or ticket… (press /)"
                        className="w-full h-11 pl-10 pr-10 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          aria-label="Clear search"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] self-start sm:self-auto shrink-0">
                      {(
                        [
                          { id: 'all', label: `All (${stats.total})` },
                          { id: 'waiting', label: `Waiting (${stats.remaining})` },
                          { id: 'checkedin', label: `Arrived (${stats.checkedIn})` },
                        ] as Array<{ id: StatusFilter; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 font-mono tabular-nums cursor-pointer ${
                            statusFilter === tab.id
                              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--text-muted)]">
                      <span className="font-mono tabular-nums">
                        Showing {filteredAttendees.length} of {attendees.length}
                      </span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setOnlyPriority((v) => !v)}
                        className={`text-xs transition-colors cursor-pointer whitespace-nowrap ${
                          onlyPriority ? 'text-[var(--warning)] font-medium underline underline-offset-2' : 'hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Priority only
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setOnlyWithNotes((v) => !v)}
                        className={`text-xs transition-colors cursor-pointer whitespace-nowrap ${
                          onlyWithNotes ? 'text-[var(--accent)] font-medium underline underline-offset-2' : 'hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Has notes
                      </button>
                      {tierFilter !== 'all' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setTierFilter('all')}
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            <span>Tier: {tierFilter}</span>
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        disabled={!sheet || attendees.length === 0}
                        onClick={() => sheet && exportRosterCsv(sheet, attendees)}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] md:hidden cursor-pointer disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      {stats.checkedIn > 0 && (
                        <button
                          type="button"
                          onClick={requestResetAll}
                          className="text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                        >
                          Reset check-ins
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Roster Table */}
                {loadingRoster ? (
                  <div className="p-4 space-y-2.5">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-11 rounded-lg bg-[var(--bg-canvas)] animate-skeleton"
                      />
                    ))}
                  </div>
                ) : attendees.length === 0 ? (
                  <div className="px-6 py-16 text-center">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      This sheet has no attendees yet
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                      Import a CSV attendee list, add rows directly in Google Sheets and refresh, or register a walk-in guest.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setImportOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import CSV</span>
                      </button>
                      {sheet && !sandboxMode && (
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${sheet.spreadsheetId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
                        >
                          <span>Open in Google Sheets</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : filteredAttendees.length === 0 ? (
                  <div className="px-6 py-14 text-center">
                    <p className="text-sm text-[var(--text-primary)]">
                      No guests match “{searchQuery || tierFilter}”
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                        setTierFilter('all');
                        setOnlyPriority(false);
                        setOnlyWithNotes(false);
                      }}
                      className="mt-3 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                          {(
                            [
                              { id: 'name', label: 'Guest', className: 'py-2.5 pl-5 pr-3 text-left' },
                              { id: 'ticket', label: 'Ticket', className: 'py-2.5 px-3 hidden sm:table-cell text-left' },
                              { id: 'status', label: 'Status', className: 'py-2.5 px-3 hidden md:table-cell text-left' },
                              { id: 'arrival', label: 'Arrival time', className: 'py-2.5 px-3 hidden lg:table-cell text-right' },
                            ] as Array<{ id: SortField; label: string; className: string }>
                          ).map((col) => {
                            const active = sortField === col.id;
                            const Icon = active ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                            return (
                              <th key={col.id} className={col.className}>
                                <button
                                  type="button"
                                  onClick={() => toggleSort(col.id)}
                                  className={`inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer ${
                                    active ? 'text-[var(--text-primary)]' : ''
                                  }`}
                                >
                                  <span>{col.label}</span>
                                  <Icon className="w-3 h-3 opacity-70" />
                                </button>
                              </th>
                            );
                          })}
                          <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredAttendees.map((attendee, idx) => {
                          const isFlashed = flashedIds.has(attendee.id);
                          const isActive = idx === activeRowIndex;
                          return (
                            <tr
                              key={attendee.id}
                              data-roster-idx={idx}
                              onMouseEnter={() => setActiveRowIndex(idx)}
                              className={`transition-colors ${
                                isFlashed
                                  ? 'animate-row-flash bg-[var(--accent-soft)]'
                                  : isActive
                                    ? 'bg-[var(--bg-surface-hover)] ring-1 ring-inset ring-[var(--accent)]/40'
                                    : 'hover:bg-[var(--bg-surface-hover)]'
                              }`}
                            >
                              <td className={`${rowPy} pl-5 pr-3 min-w-0`}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedAttendeeId(attendee.id)}
                                  className="text-left block w-full max-w-[300px] cursor-pointer group"
                                >
                                  <p className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                                    {attendee.name}
                                  </p>
                                  <p className="text-xs text-[var(--text-muted)] truncate">
                                    {[attendee.company, attendee.email].filter(Boolean).join(' · ') || `Row ${attendee.rowNumber}`}
                                  </p>
                                </button>
                              </td>
                              <td className={`${rowPy} px-3 hidden sm:table-cell text-xs text-[var(--text-secondary)] whitespace-nowrap`}>
                                {attendee.ticketType}
                              </td>
                              <td className={`${rowPy} px-3 hidden md:table-cell text-xs whitespace-nowrap`}>
                                <span
                                  className={
                                    attendee.checkedIn
                                      ? 'font-medium text-[var(--accent)]'
                                      : 'text-[var(--text-muted)]'
                                  }
                                >
                                  {attendee.checkedIn ? 'Checked in' : 'Waiting'}
                                </span>
                              </td>
                              <td className={`${rowPy} px-3 hidden lg:table-cell text-right text-xs font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap`}>
                                {attendee.checkedIn ? formatDisplayTime(attendee.timestamp) : '—'}
                              </td>
                              <td className={`${rowPy} pl-3 pr-5 text-right whitespace-nowrap`}>
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setBadgeTargets([attendee])}
                                    aria-label={`Print badge for ${attendee.name}`}
                                    title="Print QR badge (B)"
                                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-colors cursor-pointer"
                                  >
                                    <QrCode className="w-3.5 h-3.5" />
                                  </button>
                                  {attendee.checkedIn ? (
                                    <button
                                      type="button"
                                      onClick={() => requestUndoCheckIn(attendee)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Undo</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => requestCheckIn(attendee)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Check in</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Customizable Side Widgets */}
              {!kioskFocus && sideWidgets.length > 0 && (
                <aside className="xl:col-span-4 space-y-5">
                  {sideWidgets.map((id) => renderWidget(id))}
                </aside>
              )}
            </div>
            </>
            )}
          </>
        )}
      </main>

      {/* Subtle footer */}
      <footer className="mt-auto px-4 md:px-8 py-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)] no-print">
        <span>Private Sheets · Google Sheets Event Check-In</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setCustomizeOpen(true)}
            className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            Theme: {prefs.theme}
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleLogout}
            className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {sandboxMode ? 'Exit sandbox' : user?.email ?? 'Sign out'}
          </button>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <SheetConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        recentSheets={recentSheets}
        onConnect={(id, tab) => loadSheet(id, tab)}
        onCreate={handleCreateSheet}
        onRemoveRecent={(id) => setRecentSheets(removeRecentSheet(id))}
        canClose={true}
      />

      <CustomizeModal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        prefs={prefs}
        onChange={setPrefs}
      />

      <ColumnMappingModal
        open={mappingOpen}
        sheet={sheet}
        onClose={() => setMappingOpen(false)}
        onApply={(mapping) => {
          if (sheet) {
            loadSheet(sheet.spreadsheetId, sheet.sheetName, undefined, mapping).catch(() => {});
          }
        }}
      />

      <AttendeeDrawer
        attendee={selectedAttendee}
        onClose={() => setSelectedAttendeeId(null)}
        onCheckIn={requestCheckIn}
        onUndo={requestUndoCheckIn}
        onSaveNotes={requestSaveNotes}
        onSaveDetails={requestSaveDetails}
        onDelete={requestDeleteAttendee}
        onPrintBadge={(a) => setBadgeTargets([a])}
      />

      <ActivityFeedDrawer
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        entries={activityEntries}
        devices={devices}
        deviceLabel={prefs.deviceLabel}
        syncStatus={syncStatus}
        onClear={() => setActivityEntries([])}
      />

      {/* Self check-in launcher modal (optional exit PIN) */}
      {selfCheckInSetupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4 no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelfCheckInSetupOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSelfCheckInPin(pinDraft.trim());
              setSelfCheckInSetupOpen(false);
              setSelfCheckInOpen(true);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 space-y-4 animate-modal-in"
          >
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Launch self check-in kiosk
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Hides the full roster, notes, and admin controls so guests can safely check themselves in by name or QR badge.
              </p>
            </div>
            <div>
              <label htmlFor="kiosk-pin-input" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Optional staff exit PIN
              </label>
              <input
                id="kiosk-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder="e.g. 2468 (leave blank for none)"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm font-mono tracking-widest text-[var(--text-primary)] placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelfCheckInSetupOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock & start</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <SelfCheckInKiosk
        open={selfCheckInOpen}
        sheet={sheet}
        attendees={attendees}
        exitPin={selfCheckInPin}
        onCheckIn={(attendee) => performCheckIn(attendee, false)}
        onAlert={() => {
          if (prefs.soundEnabled) playAlertChime();
        }}
        onUnlockExit={() => {
          setSelfCheckInOpen(false);
          setSelfCheckInPin('');
        }}
      />

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existingAttendees={attendees}
        onImport={requestImportCsv}
      />

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        attendees={attendees}
        onCheckIn={requestCheckIn}
        onOpenBadge={(a) => setBadgeTargets([a])}
        onAlert={() => {
          if (prefs.soundEnabled) playAlertChime();
        }}
      />

      <BadgePrintModal
        open={badgeTargets.length > 0}
        onClose={() => setBadgeTargets([])}
        sheet={sheet}
        attendees={badgeTargets}
      />

      <ConfirmDialog
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
      />

      {/* Toast Notifications with optional Undo action */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm no-print">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-lg animate-fade-up flex items-center justify-between gap-3"
            >
              <span
                className={
                  toast.tone === 'accent'
                    ? 'text-[var(--accent)]'
                    : toast.tone === 'warning'
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--text-secondary)]'
                }
              >
                {toast.message}
              </span>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = toast.onAction!;
                    setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    fn();
                  }}
                  className="text-xs font-semibold text-[var(--text-primary)] underline underline-offset-2 hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
