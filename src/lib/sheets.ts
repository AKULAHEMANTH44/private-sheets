import { Attendee, ColumnMapping, ConnectedSheet, SheetTabInfo } from '../types';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,120}$/.test(trimmed)) return trimmed;
  return null;
}

export function colIndexToLetter(index: number): string {
  let num = index + 1;
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

function escapeSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function inferColumnMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => h.trim().toLowerCase());
  const findCol = (patterns: RegExp[], exclude: number[] = []): number => {
    for (const pattern of patterns) {
      const idx = normalized.findIndex((h, i) => !exclude.includes(i) && pattern.test(h));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const name = findCol([/^(full\s*)?name$/, /attendee/, /guest/, /participant/, /visitor/, /first/]);
  const used = name !== -1 ? [name] : [];

  const email = findCol([/e-?mail/, /mail/], used);
  if (email !== -1) used.push(email);

  const company = findCol([/company/, /org(anization)?/, /affiliation/, /team/, /studio/], used);
  if (company !== -1) used.push(company);

  const ticketType = findCol([/ticket/, /tier/, /pass/, /badge/, /role/, /category/, /type/], used);
  if (ticketType !== -1) used.push(ticketType);

  const checkedIn = findCol([/checked[\s_-]*in/, /check[\s_-]*in\s*status/, /status/, /arrived/, /present/, /attendance/], used);
  if (checkedIn !== -1) used.push(checkedIn);

  const timestamp = findCol([/timestamp/, /check[\s_-]*in\s*time/, /arrival(\s*time)?/, /time(\s*in)?/, /date/], used);
  if (timestamp !== -1) used.push(timestamp);

  const notes = findCol([/notes?/, /comment/, /diet/, /access/, /remarks?/], used);

  return {
    name: name !== -1 ? name : headers.length > 0 ? 0 : -1,
    email,
    company,
    ticketType,
    checkedIn,
    timestamp,
    notes,
  };
}

function isTruthyCheckIn(val: string | undefined): boolean {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return v === 'yes' || v === 'true' || v === '1' || v === 'checked in' || v === 'arrived' || v === 'present' || v === 'y' || v === '✓';
}

export function mapRowsToAttendees(rows: string[][], mapping: ColumnMapping): Attendee[] {
  const attendees: Attendee[] = [];
  for (let i = 1; i < rows.length; i++) {
    const raw = rows[i] || [];
    const nameVal = mapping.name >= 0 ? (raw[mapping.name] ?? '').trim() : '';
    const emailVal = mapping.email >= 0 ? (raw[mapping.email] ?? '').trim() : '';
    // Skip completely blank trailing rows
    if (!nameVal && !emailVal && raw.every((c) => !String(c ?? '').trim())) {
      continue;
    }
    const rowNumber = i + 1;
    const checkedRaw = mapping.checkedIn >= 0 ? raw[mapping.checkedIn] : '';
    const tsRaw = mapping.timestamp >= 0 ? (raw[mapping.timestamp] ?? '').trim() : '';
    attendees.push({
      id: `row-${rowNumber}`,
      rowNumber,
      name: nameVal || emailVal || `Guest #${rowNumber - 1}`,
      email: emailVal,
      company: mapping.company >= 0 ? (raw[mapping.company] ?? '').trim() : '',
      ticketType: mapping.ticketType >= 0 ? (raw[mapping.ticketType] ?? '').trim() || 'General' : 'General',
      checkedIn: isTruthyCheckIn(checkedRaw) || (mapping.checkedIn < 0 && Boolean(tsRaw)),
      timestamp: tsRaw,
      notes: mapping.notes >= 0 ? (raw[mapping.notes] ?? '').trim() : '',
      rawRow: raw,
    });
  }
  return attendees;
}

async function apiRequest<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Google Sheets request failed (${res.status}).`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new SheetsApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

interface SpreadsheetMetadataResponse {
  spreadsheetId: string;
  properties: { title: string };
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
      gridProperties?: { rowCount?: number; columnCount?: number };
    };
  }>;
}

interface ValuesResponse {
  range: string;
  values?: string[][];
}

export async function fetchSpreadsheetRoster(
  spreadsheetId: string,
  token: string,
  preferredSheetName?: string,
  customMapping?: ColumnMapping
): Promise<{ sheet: ConnectedSheet; attendees: Attendee[] }> {
  const meta = await apiRequest<SpreadsheetMetadataResponse>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties`,
    token
  );

  const tabs: SheetTabInfo[] = (meta.sheets ?? []).map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rowCount: s.properties.gridProperties?.rowCount ?? 1000,
    columnCount: s.properties.gridProperties?.columnCount ?? 26,
  }));

  if (tabs.length === 0) {
    throw new SheetsApiError('This spreadsheet does not contain any sheet tabs.', 400);
  }

  const chosenTab =
    (preferredSheetName && tabs.find((t) => t.title === preferredSheetName)) || tabs[0];

  const valuesResp = await apiRequest<ValuesResponse>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      `${escapeSheetName(chosenTab.title)}!A1:Z2500`
    )}`,
    token
  );

  const rows = valuesResp.values ?? [];
  const headers = (rows[0] ?? []).map((h) => String(h ?? ''));
  const mapping = customMapping ?? inferColumnMapping(headers);
  const attendees = mapRowsToAttendees(rows, mapping);

  const sheet: ConnectedSheet = {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties.title || 'Untitled Event Roster',
    sheetName: chosenTab.title,
    tabs,
    headers,
    mapping,
    lastSyncedAt: new Date().toISOString(),
  };

  return { sheet, attendees };
}

export async function createEventSpreadsheet(
  eventTitle: string,
  token: string
): Promise<{ sheet: ConnectedSheet; attendees: Attendee[] }> {
  const title = eventTitle.trim() || 'Event Check-In Roster';
  const defaultHeaders = [
    'Full Name',
    'Email',
    'Company',
    'Ticket Type',
    'Checked In',
    'Check-In Timestamp',
    'Notes',
  ];

  const created = await apiRequest<SpreadsheetMetadataResponse>(SHEETS_API, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'Attendees',
            gridProperties: { rowCount: 1000, columnCount: 10, frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const tab = created.sheets[0].properties;

  await apiRequest(
    `${SHEETS_API}/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(
      `${escapeSheetName(tab.title)}!A1:G1`
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [defaultHeaders] }),
    }
  );

  // Format header row boldly for a crisp Google Sheets experience
  try {
    await apiRequest(`${SHEETS_API}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: { sheetId: tab.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 7 },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.08, green: 0.1, blue: 0.14 },
                  textFormat: { foregroundColor: { red: 0.95, green: 0.97, blue: 0.99 }, bold: true },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
        ],
      }),
    });
  } catch {
    // non-fatal formatting failure
  }

  return {
    sheet: {
      spreadsheetId: created.spreadsheetId,
      title,
      sheetName: tab.title,
      tabs: [
        {
          sheetId: tab.sheetId,
          title: tab.title,
          rowCount: tab.gridProperties?.rowCount ?? 1000,
          columnCount: tab.gridProperties?.columnCount ?? 10,
        },
      ],
      headers: defaultHeaders,
      mapping: { name: 0, email: 1, company: 2, ticketType: 3, checkedIn: 4, timestamp: 5, notes: 6 },
      lastSyncedAt: new Date().toISOString(),
    },
    attendees: [],
  };
}

// Ensures Checked In, Check-In Timestamp, and Notes columns exist if an imported sheet omits them.
export async function ensureTrackingColumns(
  sheet: ConnectedSheet,
  token: string
): Promise<ConnectedSheet> {
  const nextHeaders = [...sheet.headers];
  const nextMapping = { ...sheet.mapping };
  const updates: Array<{ range: string; values: string[][] }> = [];

  const ensureCol = (key: 'checkedIn' | 'timestamp' | 'notes', label: string) => {
    if (nextMapping[key] >= 0) return;
    const idx = nextHeaders.length;
    nextHeaders.push(label);
    nextMapping[key] = idx;
    const col = colIndexToLetter(idx);
    updates.push({
      range: `${escapeSheetName(sheet.sheetName)}!${col}1`,
      values: [[label]],
    });
  };

  ensureCol('checkedIn', 'Checked In');
  ensureCol('timestamp', 'Check-In Timestamp');
  ensureCol('notes', 'Notes');

  if (updates.length > 0) {
    await apiRequest(
      `${SHEETS_API}/${encodeURIComponent(sheet.spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: updates,
        }),
      }
    );
  }

  return {
    ...sheet,
    headers: nextHeaders,
    mapping: nextMapping,
  };
}

export async function updateAttendeeCheckIn(
  sheet: ConnectedSheet,
  rowNumber: number,
  checkedIn: boolean,
  timestamp: string,
  token: string
): Promise<ConnectedSheet> {
  const readySheet = await ensureTrackingColumns(sheet, token);
  const statusCol = colIndexToLetter(readySheet.mapping.checkedIn);
  const tsCol = colIndexToLetter(readySheet.mapping.timestamp);
  const tab = escapeSheetName(readySheet.sheetName);

  await apiRequest(
    `${SHEETS_API}/${encodeURIComponent(readySheet.spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${tab}!${statusCol}${rowNumber}`,
            values: [[checkedIn ? 'Yes' : '']],
          },
          {
            range: `${tab}!${tsCol}${rowNumber}`,
            values: [[checkedIn ? timestamp : '']],
          },
        ],
      }),
    }
  );

  return { ...readySheet, lastSyncedAt: new Date().toISOString() };
}

export async function updateAttendeeNotes(
  sheet: ConnectedSheet,
  rowNumber: number,
  notes: string,
  token: string
): Promise<ConnectedSheet> {
  const readySheet = await ensureTrackingColumns(sheet, token);
  const notesCol = colIndexToLetter(readySheet.mapping.notes);
  const tab = escapeSheetName(readySheet.sheetName);

  await apiRequest(
    `${SHEETS_API}/${encodeURIComponent(readySheet.spreadsheetId)}/values/${encodeURIComponent(
      `${tab}!${notesCol}${rowNumber}`
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [[notes]] }),
    }
  );

  return { ...readySheet, lastSyncedAt: new Date().toISOString() };
}

export async function updateAttendeeDetails(
  sheet: ConnectedSheet,
  rowNumber: number,
  details: {
    name: string;
    email: string;
    company: string;
    ticketType: string;
    notes: string;
  },
  token: string
): Promise<ConnectedSheet> {
  const nextHeaders = [...sheet.headers];
  const nextMapping = { ...sheet.mapping };
  const data: Array<{ range: string; values: string[][] }> = [];
  const tab = escapeSheetName(sheet.sheetName);

  const ensureAndPush = (
    key: 'name' | 'email' | 'company' | 'ticketType' | 'notes',
    headerLabel: string,
    value: string
  ) => {
    if (nextMapping[key] < 0) {
      const idx = nextHeaders.length;
      nextHeaders.push(headerLabel);
      nextMapping[key] = idx;
      const col = colIndexToLetter(idx);
      data.push({ range: `${tab}!${col}1`, values: [[headerLabel]] });
    }
    const col = colIndexToLetter(nextMapping[key]);
    data.push({ range: `${tab}!${col}${rowNumber}`, values: [[value.trim()]] });
  };

  ensureAndPush('name', 'Full Name', details.name);
  ensureAndPush('email', 'Email', details.email);
  ensureAndPush('company', 'Company', details.company);
  ensureAndPush('ticketType', 'Ticket Type', details.ticketType || 'General');
  ensureAndPush('notes', 'Notes', details.notes);

  await apiRequest(
    `${SHEETS_API}/${encodeURIComponent(sheet.spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );

  return {
    ...sheet,
    headers: nextHeaders,
    mapping: nextMapping,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function appendAttendeeRow(
  sheet: ConnectedSheet,
  entry: {
    name: string;
    email: string;
    company: string;
    ticketType: string;
    checkedIn: boolean;
    timestamp: string;
    notes: string;
  },
  token: string
): Promise<{ sheet: ConnectedSheet; rowNumber: number; attendee: Attendee }> {
  const readySheet = await ensureTrackingColumns(sheet, token);
  const width = Math.max(
    readySheet.headers.length,
    readySheet.mapping.name + 1,
    readySheet.mapping.email + 1,
    readySheet.mapping.company + 1,
    readySheet.mapping.ticketType + 1,
    readySheet.mapping.checkedIn + 1,
    readySheet.mapping.timestamp + 1,
    readySheet.mapping.notes + 1
  );

  const row = new Array<string>(width).fill('');
  if (readySheet.mapping.name >= 0) row[readySheet.mapping.name] = entry.name.trim();
  if (readySheet.mapping.email >= 0) row[readySheet.mapping.email] = entry.email.trim();
  if (readySheet.mapping.company >= 0) row[readySheet.mapping.company] = entry.company.trim();
  if (readySheet.mapping.ticketType >= 0) row[readySheet.mapping.ticketType] = entry.ticketType.trim() || 'General';
  if (readySheet.mapping.checkedIn >= 0) row[readySheet.mapping.checkedIn] = entry.checkedIn ? 'Yes' : '';
  if (readySheet.mapping.timestamp >= 0) row[readySheet.mapping.timestamp] = entry.checkedIn ? entry.timestamp : '';
  if (readySheet.mapping.notes >= 0) row[readySheet.mapping.notes] = entry.notes.trim();

  const tab = escapeSheetName(readySheet.sheetName);
  const resp = await apiRequest<{ updates?: { updatedRange?: string } }>(
    `${SHEETS_API}/${encodeURIComponent(readySheet.spreadsheetId)}/values/${encodeURIComponent(
      `${tab}!A1:${colIndexToLetter(width - 1)}1`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );

  const match = resp.updates?.updatedRange?.match(/![A-Z]+(\d+)/);
  const rowNumber = match ? Number(match[1]) : 2;

  const attendee: Attendee = {
    id: `row-${rowNumber}`,
    rowNumber,
    name: entry.name.trim(),
    email: entry.email.trim(),
    company: entry.company.trim(),
    ticketType: entry.ticketType.trim() || 'General',
    checkedIn: entry.checkedIn,
    timestamp: entry.checkedIn ? entry.timestamp : '',
    notes: entry.notes.trim(),
    rawRow: row,
  };

  return {
    sheet: { ...readySheet, lastSyncedAt: new Date().toISOString() },
    rowNumber,
    attendee,
  };
}

export async function deleteAttendeeRow(
  sheet: ConnectedSheet,
  rowNumber: number,
  token: string
): Promise<void> {
  const tabMeta = sheet.tabs.find((t) => t.title === sheet.sheetName);
  if (!tabMeta) throw new SheetsApiError('Active sheet tab not found.', 404);

  await apiRequest(`${SHEETS_API}/${encodeURIComponent(sheet.spreadsheetId)}:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: tabMeta.sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    }),
  });
}

export async function resetAllCheckIns(
  sheet: ConnectedSheet,
  attendees: Attendee[],
  token: string
): Promise<ConnectedSheet> {
  if (attendees.length === 0) return sheet;
  const readySheet = await ensureTrackingColumns(sheet, token);
  const tab = escapeSheetName(readySheet.sheetName);
  const data: Array<{ range: string; values: string[][] }> = [];

  const maxRow = attendees.reduce((m, a) => Math.max(m, a.rowNumber), 2);
  const emptyColValues = Array.from({ length: maxRow - 1 }, () => ['']);

  if (readySheet.mapping.checkedIn >= 0) {
    const col = colIndexToLetter(readySheet.mapping.checkedIn);
    data.push({ range: `${tab}!${col}2:${col}${maxRow}`, values: emptyColValues });
  }
  if (readySheet.mapping.timestamp >= 0) {
    const col = colIndexToLetter(readySheet.mapping.timestamp);
    data.push({ range: `${tab}!${col}2:${col}${maxRow}`, values: emptyColValues });
  }

  if (data.length > 0) {
    await apiRequest(
      `${SHEETS_API}/${encodeURIComponent(readySheet.spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data,
        }),
      }
    );
  }

  return { ...readySheet, lastSyncedAt: new Date().toISOString() };
}

export function exportRosterCsv(sheet: ConnectedSheet, attendees: Attendee[]) {
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Full Name', 'Email', 'Company', 'Ticket Type', 'Checked In', 'Check-In Timestamp', 'Notes']
      .map(esc)
      .join(','),
    ...attendees.map((a) =>
      [
        a.name,
        a.email,
        a.company,
        a.ticketType,
        a.checkedIn ? 'Yes' : 'No',
        a.timestamp,
        a.notes,
      ]
        .map(esc)
        .join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = sheet.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'roster';
  link.download = `${safeName}-check-in.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function appendAttendeeRowsBatch(
  sheet: ConnectedSheet,
  entries: Array<{
    name: string;
    email: string;
    company: string;
    ticketType: string;
    checkedIn: boolean;
    timestamp: string;
    notes: string;
  }>,
  token: string
): Promise<{ sheet: ConnectedSheet; attendees: Attendee[] }> {
  if (entries.length === 0) return { sheet, attendees: [] };
  const readySheet = await ensureTrackingColumns(sheet, token);
  const width = Math.max(
    readySheet.headers.length,
    readySheet.mapping.name + 1,
    readySheet.mapping.email + 1,
    readySheet.mapping.company + 1,
    readySheet.mapping.ticketType + 1,
    readySheet.mapping.checkedIn + 1,
    readySheet.mapping.timestamp + 1,
    readySheet.mapping.notes + 1
  );

  const values = entries.map((entry) => {
    const row = new Array<string>(width).fill('');
    if (readySheet.mapping.name >= 0) row[readySheet.mapping.name] = entry.name.trim();
    if (readySheet.mapping.email >= 0) row[readySheet.mapping.email] = entry.email.trim();
    if (readySheet.mapping.company >= 0) row[readySheet.mapping.company] = entry.company.trim();
    if (readySheet.mapping.ticketType >= 0) row[readySheet.mapping.ticketType] = entry.ticketType.trim() || 'General';
    if (readySheet.mapping.checkedIn >= 0) row[readySheet.mapping.checkedIn] = entry.checkedIn ? 'Yes' : '';
    if (readySheet.mapping.timestamp >= 0) row[readySheet.mapping.timestamp] = entry.checkedIn ? entry.timestamp : '';
    if (readySheet.mapping.notes >= 0) row[readySheet.mapping.notes] = entry.notes.trim();
    return row;
  });

  const tab = escapeSheetName(readySheet.sheetName);
  const resp = await apiRequest<{ updates?: { updatedRange?: string } }>(
    `${SHEETS_API}/${encodeURIComponent(readySheet.spreadsheetId)}/values/${encodeURIComponent(
      `${tab}!A1:${colIndexToLetter(width - 1)}1`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values }),
    }
  );

  const match = resp.updates?.updatedRange?.match(/![A-Z]+(\d+)/);
  const startRow = match ? Number(match[1]) : 2;

  const attendees: Attendee[] = entries.map((entry, idx) => ({
    id: `row-${startRow + idx}`,
    rowNumber: startRow + idx,
    name: entry.name.trim(),
    email: entry.email.trim(),
    company: entry.company.trim(),
    ticketType: entry.ticketType.trim() || 'General',
    checkedIn: entry.checkedIn,
    timestamp: entry.checkedIn ? entry.timestamp : '',
    notes: entry.notes.trim(),
    rawRow: values[idx],
  }));

  return {
    sheet: { ...readySheet, lastSyncedAt: new Date().toISOString() },
    attendees,
  };
}

export function exportAnalyticsReportCsv(
  sheet: ConnectedSheet,
  summary: {
    total: number;
    checkedIn: number;
    remaining: number;
    rate: number;
    tiers: Array<{ tier: string; total: number; checkedIn: number; pct: number }>;
    paceBuckets: Array<{ label: string; count: number }>;
    duplicateCount: number;
  }
) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [
    ['Private Sheets Attendance Summary Report', sheet.title].map(esc).join(','),
    ['Generated At', new Date().toISOString()].map(esc).join(','),
    '',
    ['Metric', 'Value'].map(esc).join(','),
    ['Registered', summary.total].map(esc).join(','),
    ['Checked In', summary.checkedIn].map(esc).join(','),
    ['Remaining', summary.remaining].map(esc).join(','),
    ['Arrival Rate (%)', summary.rate].map(esc).join(','),
    ['Duplicate Entries Detected', summary.duplicateCount].map(esc).join(','),
    '',
    ['Ticket Tier', 'Checked In', 'Total', 'Arrival Rate (%)'].map(esc).join(','),
    ...summary.tiers.map((t) => [t.tier, t.checkedIn, t.total, t.pct].map(esc).join(',')),
    '',
    ['30-Min Interval', 'Check-Ins'].map(esc).join(','),
    ...summary.paceBuckets.map((b) => [b.label, b.count].map(esc).join(',')),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = sheet.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
  link.download = `${safeName}-attendance-report.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
