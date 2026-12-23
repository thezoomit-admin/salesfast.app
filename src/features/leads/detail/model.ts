import type { LeadDetail, LeadNote, LeadStatus, LeadTemperature } from '@/types/api';
import { normalizeLeadTemperature } from '@/features/leads/leadPriority';

import type { FollowUpDisplayStatus, FollowUpKind, FollowUpOutcome, FollowUpRow } from './api';

export type StageRating = 'HIGH' | 'MEDIUM' | 'LOW';

export type LifecycleStageDef = {
  name: string;
  reasons: string[];
  tone?: 'negative' | 'warning';
};

export type LifecycleGroupDef = {
  key: 'new' | 'contacted' | 'qualified' | 'negotiation' | 'converted';
  label: string;
  stages: LifecycleStageDef[];
};

export const LIFECYCLE_GROUPS: LifecycleGroupDef[] = [
  {
    key: 'new',
    label: 'New',
    stages: [
      { name: 'New', reasons: [] },
      { name: 'Intake', reasons: [] },
    ],
  },
  {
    key: 'contacted',
    label: 'Contacted',
    stages: [
      { name: 'Not Reachable', reasons: [], tone: 'warning' },
      { name: 'Contacted', reasons: [] },
      { name: 'Invalid', reasons: [], tone: 'negative' },
    ],
  },
  {
    key: 'qualified',
    label: 'Qualified',
    stages: [
      { name: 'Not Qualified', reasons: [], tone: 'negative' },
      { name: 'Qualified', reasons: [] },
    ],
  },
  {
    key: 'negotiation',
    label: 'Negotiation',
    stages: [{ name: 'Negotiation', reasons: ['Price discussion', 'Proposal sent', 'Final stage'] }],
  },
  {
    key: 'converted',
    label: 'Converted',
    stages: [
      { name: 'Converted', reasons: ['Budget fit', 'Location', 'Unit size', 'Payment plan', 'Ready to book'] },
    ],
  },
];

export const LOST_STAGE: LifecycleStageDef = { name: 'Lost', reasons: [], tone: 'negative' };

export const stageNameKey = (name?: string | null) => String(name ?? '').trim().toLowerCase();

const norm = (s?: string | null) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_\-/]+/g, ' ')
    .replace(/\s+/g, ' ');

type StageKey =
  | 'DRAFT'
  | 'NEW'
  | 'INTAKE'
  | 'NOT_REACHABLE'
  | 'CONTACTED'
  | 'INVALID'
  | 'NOT_QUALIFIED'
  | 'QUALIFIED'
  | 'NEGOTIATION'
  | 'CONVERTED'
  | 'LOST';

const NAME_TO_KEY: Record<string, StageKey> = {
  draft: 'DRAFT',
  new: 'NEW',
  intake: 'INTAKE',
  'not reachable': 'NOT_REACHABLE',
  unreachable: 'NOT_REACHABLE',
  contacted: 'CONTACTED',
  invalid: 'INVALID',
  'not qualified': 'NOT_QUALIFIED',
  unqualified: 'NOT_QUALIFIED',
  qualified: 'QUALIFIED',
  negotiation: 'NEGOTIATION',
  converted: 'CONVERTED',
  lost: 'LOST',
  assign: 'NEW',
  assigned: 'NEW',
  'new contacted': 'NEW',
  'cold calling': 'CONTACTED',
  'site visit': 'QUALIFIED',
  visited: 'QUALIFIED',
  'project visit': 'QUALIFIED',
  'office visit': 'QUALIFIED',
  won: 'CONVERTED',
  booked: 'CONVERTED',
  booking: 'CONVERTED',
  sold: 'CONVERTED',
};

const SPEC = new Set([
  'draft',
  'new',
  'intake',
  'not reachable',
  'contacted',
  'invalid',
  'not qualified',
  'qualified',
  'negotiation',
  'converted',
  'lost',
]);

const GROUP_INDEX: Record<string, number> = {
  NEW: 0,
  CONTACTED: 1,
  QUALIFIED: 2,
  NEGOTIATION: 3,
  CONVERTED: 4,
  LOST: -1,
  DRAFT: 0,
};

export function stageKeyOf(stage?: Pick<LeadStatus, 'name' | 'code' | 'isWonStage' | 'isLostStage'> | null): StageKey | null {
  if (!stage) return null;
  if (stage.isWonStage) return 'CONVERTED';
  if (stage.isLostStage) return 'LOST';
  const name = norm(stage.name);
  if (SPEC.has(name)) return NAME_TO_KEY[name]!;
  return NAME_TO_KEY[norm(stage.code)] ?? NAME_TO_KEY[name] ?? null;
}

export function lifecycleIndexOf(status?: LeadStatus | null, name?: string | null) {
  const key = stageKeyOf(status ? { ...status, name: name ?? status.name } : name ? { name } : null);
  if (!key) return 0;
  return GROUP_INDEX[key] ?? 0;
}

export function isWon(status?: LeadStatus | null) {
  return stageKeyOf(status) === 'CONVERTED';
}

export function isLost(status?: LeadStatus | null) {
  return stageKeyOf(status) === 'LOST';
}

export function splitStageReasons(value?: string | null) {
  return String(value ?? '')
    .split('+')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function withSettingsReasons(stage: LifecycleStageDef, statuses: readonly LeadStatus[]): LifecycleStageDef {
  const key = stageNameKey(stage.name);
  const row = statuses.find((s) => stageNameKey(s.name) === key);
  return row ? { ...stage, reasons: row.stageOptions ?? [] } : stage;
}

export function splitBilingualName(name?: string | null) {
  const raw = String(name ?? '').trim();
  if (!raw) return { en: '', bn: '' };
  const m = raw.match(/^(.+?)\s*[（(]([^）)]+)[）)]\s*$/u);
  if (m) return { en: m[1]!.trim(), bn: m[2]!.trim() };
  return { en: raw, bn: '' };
}

export function temperatureOf(lead: Pick<LeadDetail, 'priority' | 'temperature' | 'stageRating'>): LeadTemperature | null {
  return normalizeLeadTemperature(lead.temperature ?? lead.priority ?? lead.stageRating);
}

export function ratingOf(temp: LeadTemperature | null): StageRating | null {
  if (temp === 'HOT') return 'HIGH';
  if (temp === 'WARM') return 'MEDIUM';
  if (temp === 'COLD') return 'LOW';
  return null;
}

export const FOLLOWUP_KINDS: Array<{ key: FollowUpKind; label: string; color: string; bg: string }> = [
  { key: 'CALL', label: 'Call', color: '#2563EB', bg: '#EFF6FF' },
  { key: 'SMS', label: 'Sms', color: '#0891B2', bg: '#ECFEFF' },
  { key: 'MEETING', label: 'Meeting', color: '#7C3AED', bg: '#F5F3FF' },
  { key: 'PROJECT_VISIT', label: 'Project Visit', color: '#EA580C', bg: '#FFF7ED' },
  { key: 'OFFICE_VISIT', label: 'Office Visit', color: '#059669', bg: '#ECFDF5' },
];

export const kindMeta = (kind?: string | null) =>
  FOLLOWUP_KINDS.find((k) => k.key === kind) ?? FOLLOWUP_KINDS[0]!;

export type OutcomeMeta = { key: FollowUpOutcome; label: string; color: string; bg: string };
const GREEN = { color: '#059669', bg: '#ECFDF5' };
const GRAY = { color: '#6B7280', bg: '#F3F4F6' };
const AMBER = { color: '#D97706', bg: '#FFFBEB' };
const BLUE = { color: '#2563EB', bg: '#EFF6FF' };
const RED = { color: '#DC2626', bg: '#FEF2F2' };

const CALL_OUTCOMES: OutcomeMeta[] = [
  { key: 'REACHED', label: 'Connected', ...GREEN },
  { key: 'NO_ANSWER', label: 'No answer', ...GRAY },
  { key: 'BUSY', label: 'Busy', ...AMBER },
  { key: 'SWITCHED_OFF', label: 'Switched off', ...GRAY },
  { key: 'WRONG_NUMBER', label: 'Wrong number', ...RED },
  { key: 'CALL_BACK_LATER', label: 'Call back later', ...BLUE },
  { key: 'NOT_INTERESTED', label: 'Not interested', ...RED },
];
const SMS_OUTCOMES: OutcomeMeta[] = [
  { key: 'SENT', label: 'Sent', ...BLUE },
  { key: 'REACHED', label: 'Replied', ...GREEN },
];
const VISIT_OUTCOMES: OutcomeMeta[] = [
  { key: 'REACHED', label: 'Done', ...GREEN },
  { key: 'LEAD_DIDNT_SHOW', label: "Lead didn't show", ...AMBER },
  { key: 'NOT_INTERESTED', label: 'Not interested', ...RED },
];

export const outcomesFor = (kind?: string | null) =>
  kind === 'SMS' ? SMS_OUTCOMES : kind === 'CALL' || !kind ? CALL_OUTCOMES : VISIT_OUTCOMES;

export const outcomeMeta = (o?: string | null, kind?: string | null) => {
  if (!o) return null;
  return (
    outcomesFor(kind).find((x) => x.key === o) ??
    [...CALL_OUTCOMES, ...SMS_OUTCOMES, ...VISIT_OUTCOMES].find((x) => x.key === o) ??
    null
  );
};

export const NEXT_REQUIRED_OUTCOMES: FollowUpOutcome[] = [
  'NO_ANSWER',
  'BUSY',
  'SWITCHED_OFF',
  'CALL_BACK_LATER',
  'LEAD_DIDNT_SHOW',
];
export const LOST_OUTCOMES: FollowUpOutcome[] = ['NOT_INTERESTED', 'WRONG_NUMBER'];

export const REMINDER_OPTIONS = [
  { value: 5, label: '5 min before' },
  { value: 10, label: '10 min before' },
  { value: 15, label: '15 min before' },
  { value: 20, label: '20 min before' },
  { value: 30, label: '30 min before' },
  { value: 45, label: '45 min before' },
  { value: 60, label: '1 hour before' },
  { value: 120, label: '2 hours before' },
  { value: 180, label: '3 hours before' },
  { value: 240, label: '4 hours before' },
  { value: 360, label: '6 hours before' },
  { value: 720, label: '12 hours before' },
  { value: 1440, label: '24 hours before' },
];

export function reminderLabel(minutes?: number | null) {
  if (minutes == null) return 'No reminder';
  const preset = REMINDER_OPTIONS.find((o) => o.value === minutes);
  if (preset) return preset.label;
  if (minutes % 1440 === 0) return `${minutes / 1440} day(s) before`;
  if (minutes % 60 === 0) return `${minutes / 60} hour(s) before`;
  return `${minutes} min before`;
}

export const FOLLOWUP_STATUS: Record<FollowUpDisplayStatus, { label: string; color: string; bg: string }> = {
  IN_SCHEDULE: { label: 'In Schedule', color: '#2563EB', bg: '#EFF6FF' },
  DUE_NOW: { label: 'Due Now', color: '#D97706', bg: '#FFFBEB' },
  MISSED: { label: 'Missed', color: '#DC2626', bg: '#FEF2F2' },
  ONGOING: { label: 'Ongoing', color: '#7C3AED', bg: '#F5F3FF' },
  COMPLETED: { label: 'Completed', color: '#059669', bg: '#ECFDF5' },
  CANCELLED: { label: 'Cancelled', color: '#6B7280', bg: '#F3F4F6' },
  UNAVAILABLE: { label: 'Unavailable', color: '#9A3412', bg: '#FFF7ED' },
};

export const isOpenFollowup = (s?: FollowUpDisplayStatus | null) =>
  s === 'IN_SCHEDULE' || s === 'DUE_NOW' || s === 'MISSED' || s === 'ONGOING';

export const ACTIVITY_TYPES = [
  { key: 'phone_call', label: 'Phone Call', match: /^(call|phone)/i },
  { key: 'sms', label: 'SMS', match: /^sms$/i },
  { key: 'whatsapp', label: 'WhatsApp', match: /whats\s*app/i },
  { key: 'messenger', label: 'Messenger', match: /messenger/i },
  { key: 'email', label: 'Email', match: /^email/i },
  { key: 'meeting', label: 'Meeting', match: /^meeting/i },
  { key: 'project_visit', label: 'Project Visit', match: /project\s*visit/i },
  { key: 'office_visit', label: 'Office Visit', match: /office\s*visit/i },
  { key: 'in_person', label: 'In person', match: /^in[\s-]?person/i },
] as const;

export type ActivityTypeKey = (typeof ACTIVITY_TYPES)[number]['key'];
export type BookedFollowUpKind = 'CALL' | 'SMS' | 'MEETING' | 'SITE_VISIT' | 'OFFICE_VISIT';

export const FOLLOWUP_KIND_BY_ACTIVITY: Record<ActivityTypeKey, BookedFollowUpKind> = {
  phone_call: 'CALL',
  sms: 'SMS',
  whatsapp: 'CALL',
  messenger: 'CALL',
  email: 'CALL',
  meeting: 'MEETING',
  project_visit: 'SITE_VISIT',
  office_visit: 'OFFICE_VISIT',
  in_person: 'MEETING',
};

export const BOOKED_KIND_LABEL: Record<BookedFollowUpKind, string> = {
  CALL: 'Call',
  SMS: 'SMS',
  MEETING: 'Meeting',
  SITE_VISIT: 'Project visit',
  OFFICE_VISIT: 'Office visit',
};

export type ActivityFlowStep = { title: string; detail: string; lines?: string[] };

const FLOW_BLOCK_RE = /(?:^|\n\n)\[Activity Flow\]\n([\s\S]*?)(?=\n\n\[|$)/i;
const META_PREFIX = '« ';
const LOGGED_LINE_RE = /^(Logged|Logged at)\s*[:·]\s*(.+)$/i;

export function serializeActivityFlow(steps: ActivityFlowStep[]) {
  if (!steps.length) return '';
  const out: string[] = [];
  for (const s of steps) {
    out.push(`${s.title.replace(/\n/g, ' ').trim()} · ${s.detail.replace(/\n/g, ' ').trim()}`);
    for (const line of s.lines ?? []) {
      const t = line.replace(/\n/g, ' ').trim();
      if (t) out.push(`${META_PREFIX}${t}`);
    }
  }
  return `[Activity Flow]\n${out.join('\n')}`;
}

export function parseActivityFlow(note?: string | null): { steps: ActivityFlowStep[]; rest: string } {
  const text = note ?? '';
  const match = text.match(FLOW_BLOCK_RE);
  if (!match) return { steps: [], rest: text };
  const steps: ActivityFlowStep[] = [];
  for (const raw of (match[1] ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith(META_PREFIX) && steps.length) {
      const meta = line.slice(META_PREFIX.length).trim();
      if (!meta || LOGGED_LINE_RE.test(meta)) continue;
      const prev = steps[steps.length - 1]!;
      prev.lines = [...(prev.lines ?? []), meta];
      continue;
    }
    if (LOGGED_LINE_RE.test(line)) continue;
    const sep = line.indexOf(' · ');
    if (sep < 0) steps.push({ title: 'Step', detail: line });
    else steps.push({ title: line.slice(0, sep).trim(), detail: line.slice(sep + 3).trim() });
  }
  const rest = text.replace(FLOW_BLOCK_RE, '').trim();
  return { steps, rest };
}

export function activityFromNote(note: { note?: string | null; channel?: { name?: string | null } | null }): ActivityTypeKey {
  const channel = String(note.channel?.name ?? '').trim();
  const byChannel = ACTIVITY_TYPES.find((t) => t.match.test(channel));
  if (byChannel) return byChannel.key;
  const kind =
    parseActivityFlow(note.note).steps.find((s) => /next follow-up/i.test(s.title))?.detail ?? '';
  if (/^sms$/i.test(kind)) return 'sms';
  if (/project/i.test(kind)) return 'project_visit';
  if (/office/i.test(kind)) return 'office_visit';
  if (/meeting/i.test(kind)) return 'meeting';
  return 'phone_call';
}

export function channelIdFor(
  activity: ActivityTypeKey | null,
  channels: readonly { id: number; name: string }[]
) {
  if (!activity) return null;
  const spec = ACTIVITY_TYPES.find((t) => t.key === activity);
  if (!spec) return null;
  const find = (re: RegExp) => channels.find((ch) => re.test(String(ch.name ?? '').trim()));
  const c = find(spec.match) ?? (spec.key === 'in_person' ? find(/^meeting/i) : undefined);
  return c?.id ?? null;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function hm(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function asDate(value?: string | Date | null) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function clock(d: Date) {
  const h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${pad(h12)}:${pad(d.getMinutes())} ${ampm}`;
}

export function fmtStamp(value?: string | Date | null) {
  const d = asDate(value);
  if (!d) return '—';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${clock(d)}`;
}

export function fmtLongDay(value?: string | Date | null, withTime = true) {
  const d = asDate(value);
  if (!d) return '—';
  const day = `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
  return withTime ? `${day}, ${clock(d)}` : day;
}

export function fmtShort(value?: string | Date | null, dateOnly = false) {
  const d = asDate(value);
  if (!d) return '—';
  const day = `${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
  return dateOnly ? day : `${day}, ${clock(d)}`;
}

export function fmtDayLong(value?: string | Date | null, dateOnly = false) {
  const d = asDate(value);
  if (!d) return '—';
  const day = `${DAYS[d.getDay()]}, ${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return dateOnly ? day : `${day} · ${clock(d)}`;
}

export function fmtCalendar(value?: string | null) {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return fmtLongDay(value, false);
  const month = Number(m[2]) - 1;
  return `${Number(m[3])} ${MONTHS_LONG[month]} ${m[1]}`;
}

export function relativeAgo(value?: string | null, now = Date.now()) {
  const d = asDate(value);
  if (!d) return '';
  const mins = Math.max(0, Math.round((now - d.getTime()) / 60_000));
  if (mins < 1) return 'just now';
  if (mins === 1) return '1 minute ago';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours === 1) return '1 hour ago';
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export function countdownLabel(dueAt: string, now = Date.now()) {
  const due = asDate(dueAt);
  if (!due) return '';
  const diff = due.getTime() - now;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60_000);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  let text: string;
  if (mins < 60) text = unit(Math.max(mins, 0), 'min');
  else if (mins < 60 * 24) text = unit(Math.round(mins / 60), 'hour');
  else if (mins < 60 * 24 * 14) text = unit(Math.round(mins / (60 * 24)), 'day');
  else if (mins < 60 * 24 * 60) text = unit(Math.round(mins / (60 * 24 * 7)), 'week');
  else text = unit(Math.round(mins / (60 * 24 * 30)), 'month');
  if (diff >= 0) {
    const sameDay = ymd(due) === ymd(new Date(now));
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (!sameDay && ymd(due) === ymd(tomorrow) && mins >= 60 * 12) return 'Tomorrow';
    return `in ${text}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (ymd(due) === ymd(yesterday) && mins >= 60 * 12) return 'Yesterday';
  return `${text} ago`;
}

export function countdownParts(dueAt: string, now = Date.now()) {
  const due = asDate(dueAt)?.getTime() ?? now;
  const left = Math.max(0, due - now);
  const total = Math.floor(left / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [days, hours, minutes, seconds].map((n) => pad(n));
}

export function quickPicks(base?: Date | null) {
  const now = new Date();
  const round5 = (d: Date) => {
    const c = new Date(d);
    c.setSeconds(0, 0);
    const add = (5 - (c.getMinutes() % 5)) % 5;
    c.setMinutes(c.getMinutes() + add);
    return c;
  };
  const time = base ?? round5(now);
  const at = (days: number) => {
    const c = new Date(now);
    c.setDate(c.getDate() + days);
    c.setHours(time.getHours(), time.getMinutes(), 0, 0);
    return c;
  };
  return [
    { key: '1h', label: 'In 1 hour', value: round5(new Date(now.getTime() + 3_600_000)) },
    { key: 'tomorrow', label: 'Tomorrow, same time', value: at(1) },
    { key: '2d', label: 'In 2 days', value: at(2) },
    { key: 'week', label: 'Next week', value: at(7) },
  ];
}

const CALL_SYNC_MARKER_RE = /\[call-sync:[^\]]+\]/i;
const FLOW_DONE_RE = /^\[Next (?:Flow|Follow-?up) · Completed\]\s*/i;
const FLOW_SET_RE = /^\[Next (?:Flow|Follow-?up)\]\s*/i;
const FOLLOWUP_RE = /^\[Follow-?up\]\s*/i;

export function isCallHistoryNote(n: { note?: string | null }) {
  const text = (n.note || '').trim();
  return CALL_SYNC_MARKER_RE.test(text) || /^\[call\]/i.test(text);
}

export function isSystemFlowNote(note?: string | null) {
  const t = (note ?? '').trim();
  return FLOW_DONE_RE.test(t) || FLOW_SET_RE.test(t) || FOLLOWUP_RE.test(t);
}

export function isSystemActor(name?: string | null) {
  const n = String(name ?? '').trim();
  return !n || /^system$/i.test(n);
}

export function isSourceNote(text?: string | null) {
  return /\$Campaign|Campaign Name|Ad-Set|Ad Set|google_sheet|lead source|\$Ad/i.test(String(text ?? ''));
}

const MD_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g;

export function splitNoteLinks(text: string) {
  const links: Array<{ label: string; url: string; audio: boolean }> = [];
  const plain = text
    .replace(MD_LINK, (_m, label: string, url: string) => {
      links.push({
        label,
        url,
        audio: /\.(m4a|mp3|wav|ogg|aac|webm)(\?|$)/i.test(url) || /voice/i.test(label),
      });
      return '';
    })
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return { plain, links };
}

export function plainNote(raw?: string | null) {
  const text = String(raw ?? '').trim();
  const { rest } = parseActivityFlow(text);
  return splitNoteLinks(rest).plain;
}

export type HistoryItem = {
  key: string;
  title: string;
  by?: string | null;
  date: string;
  type: string;
  body: string | null;
  noteId?: number;
};

const RATING_LABEL: Record<string, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };

function stageWithPick(h: { toStatusName?: string | null; stageOption?: string | null; stageRating?: string | null }) {
  return [h.toStatusName, h.stageOption, h.stageRating ? RATING_LABEL[h.stageRating] ?? h.stageRating : null]
    .filter(Boolean)
    .join(' · ');
}

function historyDisplayTitle(title: string, body?: string | null) {
  const t = String(title ?? '');
  if (/reasons edited$/i.test(t) && /(?:^|[\n·])\s*Note:\s*\S/i.test(String(body ?? '')) && !/(?:^|[\n·])\s*Reasons:\s*(?!—)\S/i.test(String(body ?? ''))) {
    return t.replace(/reasons edited$/i, 'Note Edited');
  }
  return t;
}

export function historyFullText(body?: string | null) {
  return String(body ?? '')
    .replace(/(?:^|[\n·])\s*Reasons:\s*—\s*/gi, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function noteTitle(n: LeadNote) {
  const text = String(n.note ?? '');
  const marks = `${n.isPrivate ? ' · Private' : ''}${n.editedAt ? ' · Edited' : ''}`;
  if (FLOW_DONE_RE.test(text.trim())) return { type: 'followupDone', title: `Next Follow-up${marks}`, body: plainNote(text.replace(FLOW_DONE_RE, '')) };
  if (FLOW_SET_RE.test(text.trim()) || FOLLOWUP_RE.test(text.trim())) {
    return {
      type: 'followup',
      title: `Next Follow-up${marks}`,
      body: plainNote(text.replace(FLOW_SET_RE, '').replace(FOLLOWUP_RE, '')),
    };
  }
  if (/^\[Email\]\s*/i.test(text)) return { type: 'email', title: `Email Sent${marks}`, body: plainNote(text.replace(/^\[Email\]\s*/i, '')) };
  const call = text.match(/^\[(Call|Meeting)\]\s*/i);
  if (call) return { type: 'call', title: `${call[1]} Logged${marks}`, body: plainNote(text.replace(call[0], '')) };
  if (/^\[Lost Reason\]\s*/i.test(text)) return { type: 'lostReason', title: `Lost Reason Added${marks}`, body: plainNote(text.replace(/^\[Lost Reason\]\s*/i, '')) };
  if (/^\[Presentation\]\s*/i.test(text)) {
    return { type: 'presentation', title: `Presentation Scheduled${marks}`, body: plainNote(text.replace(/^\[Presentation\]\s*/i, '')) };
  }
  const meeting = text.match(/^\[Meeting · (SCHEDULED|DONE|CANCELLED|RESCHEDULED)\]\s*/i);
  if (meeting) {
    const rest = text.replace(meeting[0], '');
    return { type: 'meeting', title: `${rest.split('\n')[0]?.trim() || 'Meeting'}${marks}`, body: rest.includes('\n') ? rest.slice(rest.indexOf('\n') + 1).trim() : '' };
  }
  return { type: 'note', title: `Note Added${marks}`, body: plainNote(text) };
}

export function buildActivityHistory(lead: LeadDetail): HistoryItem[] {
  const statusHistory = lead.statusHistory ?? [];
  const statusDocUrls = new Set<string>();
  const statusEvents: HistoryItem[] = statusHistory.map((h) => {
    const rawAtt = Array.isArray(h.attachments) ? h.attachments : [];
    for (const a of rawAtt as Array<{ url?: string; kind?: string }>) {
      if (a && typeof a.url === 'string' && a.kind !== 'activity') statusDocUrls.add(a.url);
    }
    const from = h.fromStatusName;
    const to = stageWithPick(h);
    const parts = [historyFullText(h.note), from && to ? `${from} → ${to}` : to || null].filter(Boolean);
    return {
      key: `status-${h.id}`,
      type: 'status',
      title: 'Status Changed',
      date: h.changedAt,
      by: h.changedByName,
      body: parts.join('\n') || null,
    };
  });

  const noteEvents: HistoryItem[] = (lead.notes ?? [])
    .filter((n) => !/^\[Status Change\]/i.test(n.note ?? ''))
    .filter((n) => !isCallHistoryNote(n))
    .filter((n) => {
      if (!isSystemFlowNote(n.note)) return true;
      const t = asDate(n.createdAt)?.getTime() ?? 0;
      return !statusEvents.some((s) => Math.abs((asDate(s.date)?.getTime() ?? 0) - t) <= 3 * 60_000);
    })
    .map((n) => {
      const c = noteTitle(n);
      const flow = parseActivityFlow(n.note).steps.map((s) =>
        [s.title, s.detail, ...(s.lines ?? [])].filter(Boolean).join(' · ')
      );
      const parts = [
        c.body,
        ...flow,
        n.followupDate ? `Follow-up: ${fmtCalendar(n.followupDate)}` : null,
      ].filter(Boolean);
      return {
        key: `note-${n.id}`,
        type: c.type,
        title: c.title,
        date: n.createdAt,
        by: n.addedByName,
        body: parts.join('\n') || null,
        noteId: n.id,
      };
    });

  const timeline = (lead.timeline ?? []).map((r) => ({
    key: `timeline-${r.id}`,
    type: r.kind === 'DOCUMENT' ? 'document' : r.kind === 'FOLLOW_UP_DONE' ? 'followupDone' : r.kind === 'EMAIL' ? 'email' : r.kind === 'SMS' ? 'message' : 'change',
    title: historyDisplayTitle(r.title, r.detail),
    date: r.at,
    by: r.byName ?? null,
    body: historyFullText(r.detail) || null,
  }));

  const loggedDocs = timeline
    .filter((e) => e.type === 'document' && e.title === 'Document Added')
    .map((e) => ({ name: e.body ?? '', at: asDate(e.date)?.getTime() ?? 0 }));

  const documentEvents: HistoryItem[] = (lead.documents ?? [])
    .filter((d) => !d?.url || !statusDocUrls.has(String(d.url)))
    .filter(
      (d) =>
        !loggedDocs.some(
          (l) => l.name === d.name && Math.abs(l.at - (asDate(d.createdAt)?.getTime() ?? 0)) < 120_000
        )
    )
    .map((d) => ({
      key: `document-${d.id}`,
      type: 'document',
      title: 'Document Added',
      date: d.createdAt ?? '',
      by: d.addedByName ?? null,
      body: d.name,
    }));

  const contactEvents: HistoryItem[] = (lead.contactChanges ?? []).map((c) => {
    const changes = c.changes ?? [];
    const label = (f: string) => (f === 'phone' ? 'Phone' : f === 'whatsapp' ? 'WhatsApp' : f);
    const fields = changes.map((x) => label(x.field));
    const lines = changes.map((x) => `${label(x.field)}: ${x.from} → ${x.to ?? 'removed'}`);
    if (c.reason) lines.push(`Reason: ${c.reason}`);
    return {
      key: `contact-${c.id}`,
      type: 'contact',
      title: `${fields.join(' & ') || 'Number'} Number Changed`,
      date: c.changedAt,
      by: c.changedByName ?? null,
      body: lines.join('\n'),
    };
  });

  const fuLabel: Record<string, string> = {
    CALL: 'Call',
    SMS: 'Sms',
    MEETING: 'Meeting',
    PROJECT_VISIT: 'Project Visit',
    OFFICE_VISIT: 'Office Visit',
  };
  const followEvents: HistoryItem[] = (lead.followUpChanges ?? []).map((c) => {
    const kind = (c.kind && fuLabel[c.kind]) || 'Follow-up';
    const lines: string[] = [];
    let title: string;
    if (c.action === 'RESCHEDULE') {
      title = `${kind} Follow-up Rescheduled`;
      lines.push(`Rescheduled from ${fmtShort(c.fromDueAt, c.fromDateOnly)} to ${fmtShort(c.toDueAt, c.toDateOnly)}`);
    } else if (c.action === 'CANCEL') {
      title = `${kind} Follow-up Cancelled`;
      lines.push(`Was due ${fmtShort(c.dueAt, c.dueIsDateOnly)}`);
    } else {
      title = `${kind} Follow-up Deleted`;
      lines.push(`Was due ${fmtShort(c.dueAt, c.dueIsDateOnly)}`);
    }
    if (c.reason) lines.push(`Reason: ${c.reason}`);
    return { key: `fuchange-${c.id}`, type: 'followup', title, date: c.at, by: c.byName ?? null, body: lines.join('\n') };
  });

  return [...statusEvents, ...noteEvents, ...documentEvents, ...contactEvents, ...followEvents, ...timeline]
    .filter((e) => !!e.date)
    .sort((a, b) => (asDate(b.date)?.getTime() ?? 0) - (asDate(a.date)?.getTime() ?? 0));
}

export function lastActivityAt(lead: LeadDetail, followUps: FollowUpRow[] = []) {
  const stamps: number[] = [];
  for (const n of lead.notes ?? []) {
    if (isSystemFlowNote(n.note)) continue;
    const t = asDate(n.createdAt)?.getTime();
    if (t) stamps.push(t);
  }
  for (const h of lead.statusHistory ?? []) {
    if (isSystemActor(h.changedByName)) continue;
    const t = asDate(h.changedAt)?.getTime();
    if (t) stamps.push(t);
  }
  for (const f of followUps) {
    if (f.doneAt) {
      const t = asDate(f.doneAt)?.getTime();
      if (t) stamps.push(t);
    }
  }
  for (const r of lead.timeline ?? []) {
    if (r.kind !== 'EMAIL' && r.kind !== 'SMS' && r.kind !== 'FOLLOW_UP_DONE') continue;
    const t = asDate(r.at)?.getTime();
    if (t) stamps.push(t);
  }
  const last = asDate(lead.lastContactDate)?.getTime();
  if (last) stamps.push(last);
  if (!stamps.length) return lead.createdAt ?? null;
  return new Date(Math.max(...stamps)).toISOString();
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export function noteDeleteMode(
  n: { addedBy?: string | null; createdAt?: string | null },
  me: string | null,
  canViewAll: boolean,
  canEdit: boolean,
  now = Date.now()
): 'self' | 'moderation' | null {
  if (!canEdit) return null;
  const own = !!me && !!n.addedBy && String(n.addedBy) === me;
  if (own && n.createdAt && now - new Date(n.createdAt).getTime() <= DAY_MS) return 'self';
  if (canViewAll) return 'moderation';
  return null;
}

export function followupDeleteMode(
  f: Pick<FollowUpRow, 'createdById' | 'createdAt'>,
  me: string | null,
  canManageAll: boolean,
  now = Date.now()
): 'own' | 'moderation' | null {
  const own = !!me && !!f.createdById && String(f.createdById) === me;
  if (own && now - new Date(f.createdAt).getTime() <= DAY_MS) return 'own';
  return canManageAll ? 'moderation' : null;
}

export function numberKey(v?: string | null) {
  const digits = String(v ?? '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function savedNumberChanged(
  before: { phone: string; whatsapp: string },
  next: { phone: string; whatsapp: string }
) {
  return (['phone', 'whatsapp'] as const).some(
    (k) => !!before[k].trim() && numberKey(before[k]) !== numberKey(next[k])
  );
}

export function scheduledTitle(kind: FollowUpKind) {
  switch (kind) {
    case 'SMS':
      return 'Scheduled an SMS';
    case 'MEETING':
      return 'Scheduled a Meeting';
    case 'PROJECT_VISIT':
      return 'Scheduled a Project Visit';
    case 'OFFICE_VISIT':
      return 'Scheduled an Office Visit';
    default:
      return 'Scheduled a Phone Call';
  }
}

export function initials(name?: string | null) {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function fullAddress(p?: {
  street?: string | null;
  area?: string | null;
  city?: string | null;
  postalCode?: string | null;
  country?: string | null;
  address?: string | null;
} | null) {
  if (!p) return '';
  const joined = [p.street, p.area, p.city, p.postalCode, p.country]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(', ');
  return joined || String(p.address ?? '').trim();
}

export function isLegacyColdCalling(name?: string | null) {
  return /cold\s*call/i.test(String(name ?? ''));
}
