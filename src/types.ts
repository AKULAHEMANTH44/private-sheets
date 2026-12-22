export type ThemeId = 'obsidian' | 'slate' | 'forest' | 'charcoal' | 'daylight';

export type WidgetId =
  | 'overview'
  | 'pace'
  | 'tiers'
  | 'recent'
  | 'walkin'
  | 'ai';

export type RowDensity = 'comfortable' | 'compact';

export interface ColumnMapping {
  name: number;
  email: number;
  company: number;
  ticketType: number;
  checkedIn: number;
  timestamp: number;
  notes: number;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface ConnectedSheet {
  spreadsheetId: string;
  title: string;
  sheetName: string;
  tabs: SheetTabInfo[];
  headers: string[];
  mapping: ColumnMapping;
  lastSyncedAt: string;
}

export interface Attendee {
  id: string;
  rowNumber: number; // 1-based spreadsheet row number (>= 2 for data rows)
  name: string;
  email: string;
  company: string;
  ticketType: string;
  checkedIn: boolean;
  timestamp: string; // ISO or original sheet string
  notes: string;
  rawRow: string[];
}

export interface QueuedAction {
  id: string;
  type: 'checkin' | 'undo' | 'add' | 'update_notes' | 'delete';
  spreadsheetId: string;
  sheetName: string;
  rowNumber?: number;
  attendeeName: string;
  timestamp?: string;
  notes?: string;
  newAttendee?: {
    name: string;
    email: string;
    company: string;
    ticketType: string;
    checkedIn: boolean;
    timestamp: string;
    notes: string;
  };
  createdAt: string;
}

export interface CachedRosterSnapshot {
  sheet: ConnectedSheet;
  attendees: Attendee[];
  cachedAt: string;
}

export interface SavedSheetRef {
  spreadsheetId: string;
  title: string;
  sheetName: string;
  lastOpenedAt: string;
}

export interface PresenceDevice {
  clientId: string;
  label: string;
}

export interface UserPreferences {
  theme: ThemeId;
  density: RowDensity;
  widgetOrder: WidgetId[];
  hiddenWidgets: WidgetId[];
  deviceLabel: string;
  fastLaneMode: boolean;
  soundEnabled: boolean;
  customAccent: string | null;
}

export type BadgePreset = 'sheet' | 'lanyard' | 'thermal';

export interface ActivityEntry {
  id: string;
  timestamp: string;
  desk: string;
  action: 'checkin' | 'undo' | 'add' | 'edit' | 'delete' | 'import' | 'reset';
  attendeeName: string;
  detail?: string;
  isPriority?: boolean;
  isRemote?: boolean;
}

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'accent' | 'danger';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}
