export type InboxComposer = {
  state: string;
  message: string;
  actions?: string[];
};

export type InboxAccount = {
  id: string;
  name?: string | null;
  channel: string;
  displayPhone?: string | null;
  canSend?: boolean;
};

export type InboxMeta = {
  me?: { id: string; name?: string; canDelete?: boolean };
  /** False when the Chat module is off: WhatsApp only, no new chat / templates / assignee. */
  chatEnabled?: boolean;
  accounts?: InboxAccount[];
};

export type InboxConversation = {
  id: string;
  channel: string;
  accountId: string;
  customerName?: string | null;
  customerAvatar?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  leadId?: number | null;
  assignedAgentId?: string | null;
  status?: string | null;
  aiMode?: string | null;
  aiPausedBy?: string | null;
  aiDraft?: string | null;
  lastMsgAt?: string | null;
  lastPreview?: string | null;
  unreadCount?: number | null;
  archivedAt?: string | null;
  windowOpen?: boolean;
  closingSoon?: boolean;
  composer?: InboxComposer | null;
  suggestion?: { id?: number; kind?: string; name?: string | null } | null;
  account?: { id: string; name?: string | null; channel?: string } | null;
  lead?: {
    id: number;
    buyerPersona?: { fullName?: string | null; phone?: string | null } | null;
    leadStatus?: { name?: string | null } | null;
    leadSource?: { name?: string | null } | null;
  } | null;
  sender?: { canSend: boolean; displayPhone?: string | null; reason?: string | null } | null;
};

export type InboxAttachment = {
  kind?: string;
  name?: string;
  mime?: string;
  url?: string | null;
  bytes?: number;
  size?: number;
  state?: string;
  voice?: boolean;
  durationMs?: number | null;
};

export type InboxReplyRef = {
  id: string;
  direction?: string | null;
  body?: string | null;
  senderName?: string | null;
  kind?: string | null;
  deleted?: boolean;
};

export type InboxMessage = {
  id: string;
  conversationId: string;
  direction: string;
  senderKind?: string | null;
  senderUserId?: string | null;
  senderName?: string | null;
  type?: string | null;
  body?: string | null;
  attachments?: InboxAttachment[] | null;
  status?: string | null;
  error?: string | null;
  createdAt: string;
  templateName?: string | null;
  mediaState?: string | null;
  starred?: boolean;
  externalMsgId?: string | null;
  replyToId?: string | null;
  replyToExternal?: string | null;
  replyTo?: InboxReplyRef | null;
  deliveredAt?: string | null;
  readAt?: string | null;
};

export type InboxPage = {
  items: InboxConversation[];
  total?: number;
  nextCursor?: string | null;
};

export type InboxMessagesPage = {
  items: InboxMessage[];
  composer?: InboxComposer | null;
};

export type QuickReply = {
  id: string;
  title: string;
  shortcut?: string | null;
  message: string;
};

export type WaTemplate = {
  id: string;
  name: string;
  language?: string | null;
  body: string;
  status?: string | null;
};

export type QuickFilter = 'all' | 'unread' | 'open' | 'unlinked';

export const QUICK_FILTERS: [QuickFilter, string][] = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['open', '24h open'],
  ['unlinked', 'No lead'],
];

export function conversationName(c: Pick<InboxConversation, 'customerName' | 'customerPhone'>) {
  return c.customerName?.trim() || c.customerPhone?.trim() || 'Unknown';
}

type PermUser = {
  role?: string | null;
  designation?: { key?: string | null; permissions?: unknown } | null;
} | null | undefined;

/** Same rule as the backend inbox gate. Missing ACL on the mobile user → allow; the server enforces. */
export function canViewInbox(user: PermUser) {
  if (!user) return true;
  if (String(user.role ?? '').toUpperCase() === 'SUPER_ADMIN') return true;
  if (user.designation?.key === 'administration') return true;
  const permissions = user.designation?.permissions as
    | { module?: string; actions?: unknown }[]
    | { modules?: { module?: string; actions?: unknown }[]; fullAccess?: boolean }
    | null
    | undefined;
  if (permissions == null) return true;
  if (!Array.isArray(permissions) && permissions.fullAccess) return true;
  const rows = Array.isArray(permissions) ? permissions : Array.isArray(permissions.modules) ? permissions.modules : null;
  if (!rows || rows.length === 0) return true;
  return rows.some((p) => {
    const module = String(p?.module ?? '').toLowerCase();
    const actions = Array.isArray(p?.actions) ? p.actions.map((a) => String(a).toLowerCase()) : [];
    if (module === 'chat.messages' || module === 'crm' || module === 'chat.templates') return actions.includes('view');
    return false;
  });
}

/** Omni Chat extras. An older server that does not send the flag keeps today's behaviour. */
export function chatModuleOn(meta?: InboxMeta | null) {
  return meta?.chatEnabled !== false;
}

export function canQuote(m: Pick<InboxMessage, 'externalMsgId' | 'status'>) {
  return !!m.externalMsgId && m.status !== 'deleted' && m.status !== 'queued';
}

export function applyQuickFilter<
  T extends { unreadCount?: number | null; windowOpen?: boolean; leadId?: number | null },
>(items: T[], filter: QuickFilter): T[] {
  if (filter === 'unread') return items.filter((c) => (c.unreadCount ?? 0) > 0);
  if (filter === 'open') return items.filter((c) => c.windowOpen);
  if (filter === 'unlinked') return items.filter((c) => !c.leadId);
  return items;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function clockTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const hour = h % 12 || 12;
  return `${hour}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** WhatsApp-style list time: today clock, Yesterday, weekday, else dd/mm/yy. */
export function listTime(iso?: string | null, now = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (diff <= 0) return clockTime(iso);
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return WEEKDAYS[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return WEEKDAYS[d.getDay()];
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export type ThreadItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; message: InboxMessage };

/** Chronological messages with a day separator before each new day. */
export function withDaySeparators(messages: InboxMessage[], now = new Date()): ThreadItem[] {
  const out: ThreadItem[] = [];
  let last = '';
  for (const message of messages) {
    if (message.type === 'reaction') continue;
    const d = new Date(message.createdAt);
    const day = Number.isNaN(d.getTime()) ? '' : String(startOfDay(d));
    if (day && day !== last) {
      out.push({ kind: 'day', key: `day-${day}`, label: dayLabel(message.createdAt, now) });
      last = day;
    }
    out.push({ kind: 'msg', key: message.id, message });
  }
  return out;
}

export function messageAttachments(m: InboxMessage): InboxAttachment[] {
  return Array.isArray(m.attachments) ? m.attachments : [];
}

export function isOutgoing(m: InboxMessage) {
  return String(m.direction).toLowerCase() === 'out';
}

export function deliveryTick(m: InboxMessage): 'time-outline' | 'checkmark' | 'checkmark-done' | 'alert-circle' | null {
  if (!isOutgoing(m)) return null;
  const s = String(m.status ?? '').toLowerCase();
  if (s === 'queued' || s === 'sending' || s === 'pending') return 'time-outline';
  if (s === 'sent') return 'checkmark';
  if (s === 'delivered' || s === 'read') return 'checkmark-done';
  if (s === 'failed' || s === 'not_sent') return 'alert-circle';
  return null;
}

export function templateVars(body: string) {
  const found = new Set<string>();
  for (const match of body.matchAll(/\{\{\s*([\w]+)\s*\}\}/g)) found.add(match[1]);
  return [...found];
}

export function fillTemplate(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([\w]+)\s*\}\}/g, (all, key: string) => vars[key]?.trim() || all);
}

export function channelLabel(channel?: string | null) {
  const c = String(channel ?? '').toLowerCase();
  if (c === 'whatsapp') return 'WhatsApp';
  if (c === 'messenger') return 'Messenger';
  if (c === 'webchat') return 'Web chat';
  if (c === 'email') return 'Email';
  return channel || 'Chat';
}

export function splitName(name?: string | null) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}
