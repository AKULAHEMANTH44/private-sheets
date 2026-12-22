import { Attendee, ConnectedSheet } from '../types';

export const SANDBOX_SPREADSHEET_ID = 'local-sandbox-roster';

export function buildSandboxData(): { sheet: ConnectedSheet; attendees: Attendee[] } {
  const now = Date.now();
  const minAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();

  const sheet: ConnectedSheet = {
    spreadsheetId: SANDBOX_SPREADSHEET_ID,
    title: 'Design Systems Summit (Sandbox)',
    sheetName: 'Attendees',
    tabs: [{ sheetId: 0, title: 'Attendees', rowCount: 100, columnCount: 7 }],
    headers: ['Full Name', 'Email', 'Company', 'Ticket Type', 'Checked In', 'Check-In Timestamp', 'Notes'],
    mapping: { name: 0, email: 1, company: 2, ticketType: 3, checkedIn: 4, timestamp: 5, notes: 6 },
    lastSyncedAt: new Date(now).toISOString(),
  };

  const rows: Array<Omit<Attendee, 'id' | 'rowNumber' | 'rawRow'>> = [
    { name: 'Nadia Benali', email: 'nadia@nordicgrid.io', company: 'Nordic Grid', ticketType: 'VIP', checkedIn: true, timestamp: minAgo(52), notes: 'Keynote green room access' },
    { name: 'Marcus Chen', email: 'm.chen@atelierlabs.co', company: 'Atelier Labs', ticketType: 'Speaker', checkedIn: true, timestamp: minAgo(44), notes: 'HDMI adapter requested' },
    { name: 'Priya Nair', email: 'priya@harborpay.com', company: 'HarborPay', ticketType: 'VIP', checkedIn: false, timestamp: '', notes: 'Escort to Table 2 on arrival' },
    { name: 'Tomasz Kowalski', email: 'tomasz@kinetik.dev', company: 'Kinetik', ticketType: 'General', checkedIn: true, timestamp: minAgo(31), notes: '' },
    { name: 'Hannah Lindholm', email: 'hannah@fieldwork.se', company: 'Fieldwork Studio', ticketType: 'General', checkedIn: true, timestamp: minAgo(18), notes: 'Vegetarian lunch' },
    { name: 'Devon Brooks', email: 'devon@signalworks.org', company: 'SignalWorks', ticketType: 'Speaker', checkedIn: false, timestamp: '', notes: 'Workshop lead · Room B' },
    { name: 'Camila Duarte', email: 'camila@solstice.design', company: 'Solstice Design', ticketType: 'VIP', checkedIn: true, timestamp: minAgo(9), notes: '' },
    { name: 'Kenji Takahashi', email: 'kenji@kuroda.jp', company: 'Kuroda Robotics', ticketType: 'General', checkedIn: false, timestamp: '', notes: '' },
    { name: 'Amina Okafor', email: 'amina@meridiancloud.io', company: 'Meridian Cloud', ticketType: 'Staff', checkedIn: true, timestamp: minAgo(68), notes: 'AV booth coordinator' },
    { name: 'Liam Gallagher', email: 'liam@northbeam.co', company: 'Northbeam', ticketType: 'General', checkedIn: false, timestamp: '', notes: 'Needs printed lanyard' },
    { name: 'Mei-Ling Zhou', email: 'meiling@cobalt.ai', company: 'Cobalt Systems', ticketType: 'VIP', checkedIn: false, timestamp: '', notes: 'Arriving with +1 guest' },
    { name: 'Omar Farooq', email: 'omar@verbena.media', company: 'Verbena Media', ticketType: 'Press', checkedIn: true, timestamp: minAgo(4), notes: 'Photo pass issued' },
  ];

  const attendees: Attendee[] = rows.map((r, idx) => ({
    id: `sandbox-row-${idx + 2}`,
    rowNumber: idx + 2,
    ...r,
    rawRow: [r.name, r.email, r.company, r.ticketType, r.checkedIn ? 'Yes' : '', r.timestamp, r.notes],
  }));

  return { sheet, attendees };
}

export function encodeBadgePayload(attendee: Attendee, spreadsheetId: string): string {
  return JSON.stringify({
    gatebook: 1,
    sheet: spreadsheetId.slice(0, 24),
    row: attendee.rowNumber,
    name: attendee.name,
    email: attendee.email,
  });
}

export function matchScannedCode(raw: string, attendees: Attendee[]): Attendee | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Structured Gatebook QR JSON
  try {
    const parsed = JSON.parse(trimmed) as { gatebook?: number; row?: number; email?: string; name?: string };
    if (parsed && parsed.gatebook === 1) {
      if (typeof parsed.row === 'number') {
        const byRow = attendees.find((a) => a.rowNumber === parsed.row);
        if (byRow && (!parsed.name || byRow.name.toLowerCase() === parsed.name.toLowerCase())) {
          return byRow;
        }
      }
      if (parsed.email) {
        const byEmail = attendees.find((a) => a.email.toLowerCase() === parsed.email!.toLowerCase());
        if (byEmail) return byEmail;
      }
      if (parsed.name) {
        const byName = attendees.find((a) => a.name.toLowerCase() === parsed.name!.toLowerCase());
        if (byName) return byName;
      }
    }
  } catch {
    // not JSON, fall through
  }

  // 2. Short code format GB:12
  const shortMatch = trimmed.match(/^GB:(\d+)$/i);
  if (shortMatch) {
    const byRow = attendees.find((a) => a.rowNumber === Number(shortMatch[1]));
    if (byRow) return byRow;
  }

  // 3. Exact email or exact name
  const lower = trimmed.toLowerCase();
  const exact =
    attendees.find((a) => a.email && a.email.toLowerCase() === lower) ??
    attendees.find((a) => a.name.toLowerCase() === lower);
  if (exact) return exact;

  // 4. Unique partial name/email match
  const partials = attendees.filter(
    (a) =>
      a.name.toLowerCase().includes(lower) ||
      (a.email && a.email.toLowerCase().includes(lower))
  );
  return partials.length === 1 ? partials[0] : null;
}
