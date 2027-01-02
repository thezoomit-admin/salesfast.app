/**
 * Mobile lead chat: HTTP 200 can still return a stored row with NOT_SENT or FAILED.
 * Success toasts must follow the stored status, matching ERP lead chat.
 */
export type LeadSendFeedback =
  | { ok: true; toast: string }
  | { ok: false; error: string };

export function leadMessageSendFeedback(
  channel: string,
  row: { status?: string | null; error?: string | null } | null | undefined,
  kind: 'message' | 'file' = 'message'
): LeadSendFeedback {
  const status = String(row?.status ?? '').toUpperCase();
  if (status === 'SENT' || status === 'DELIVERED' || status === 'READ') {
    return {
      ok: true,
      toast: kind === 'file' ? 'File sent' : channel === 'SMS' ? 'SMS sent' : 'Message sent',
    };
  }
  if (status === 'NOT_SENT') {
    return { ok: false, error: String(row?.error || '').trim() || 'Saved, but not sent' };
  }
  if (status === 'FAILED') {
    return {
      ok: false,
      error:
        String(row?.error || '').trim() ||
        (kind === 'file' ? 'Could not send the file' : 'Could not send the message'),
    };
  }
  if (status === 'SENDING') {
    return {
      ok: false,
      error: String(row?.error || '').trim() || 'The message is still sending. Check the conversation for the final status.',
    };
  }
  return {
    ok: false,
    error: String(row?.error || '').trim() || (kind === 'file' ? 'The file was not sent' : 'The message was not sent'),
  };
}
