/**
 * Mobile Omni Inbox: HTTP 200 can still return a stored row that was not sent.
 * Success UI must follow the stored provider status, never the HTTP code alone.
 */
export type InboxSendFeedback =
  | { ok: true; pending?: false; toast: string }
  | { ok: false; pending: boolean; error: string };

const SAFE_REASON_MAX = 240;
const SENSITIVE = /(token|secret|bearer\s|authorization|password|app[_-]?secret|EAA[A-Za-z0-9]+)/i;

export function safeInboxFailureReason(raw?: string | null): string | null {
  const text = String(raw ?? '').trim();
  if (!text || SENSITIVE.test(text)) return null;
  return text.length > SAFE_REASON_MAX ? `${text.slice(0, SAFE_REASON_MAX)}…` : text;
}

export function inboxSendResultOf(
  payload: unknown
): { status?: string | null; error?: string | null } | null {
  if (!payload || typeof payload !== 'object') return null;
  const row = payload as {
    status?: string | null;
    error?: string | null;
    reason?: string | null;
    message?: { status?: string | null; error?: string | null } | null;
  };
  if (row.message && typeof row.message === 'object') {
    return { status: row.message.status, error: row.message.error ?? row.reason ?? null };
  }
  return { status: row.status, error: row.error ?? null };
}

export function inboxMessageSendFeedback(
  row: { status?: string | null; error?: string | null } | null | undefined,
  kind: 'message' | 'file' | 'template' = 'message'
): InboxSendFeedback {
  const status = String(row?.status ?? '').trim().toLowerCase();
  const reason = safeInboxFailureReason(row?.error);
  if (status === 'sent' || status === 'delivered' || status === 'read') {
    return {
      ok: true,
      toast: kind === 'file' ? 'File sent' : kind === 'template' ? 'Template sent' : 'Message sent',
    };
  }
  if (status === 'queued' || status === 'sending') {
    return {
      ok: false,
      pending: true,
      error: reason || 'Saved. WhatsApp has not confirmed the send yet.',
    };
  }
  if (status === 'not_sent') {
    return { ok: false, pending: false, error: reason || 'Saved, but not sent to WhatsApp' };
  }
  if (status === 'failed') {
    return {
      ok: false,
      pending: false,
      error: reason || (kind === 'file' ? 'Could not send the file' : 'Could not send the message'),
    };
  }
  return {
    ok: false,
    pending: false,
    error: reason || (kind === 'file' ? 'The file was not sent' : 'The message was not sent'),
  };
}
