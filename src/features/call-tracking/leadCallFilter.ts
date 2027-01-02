import { phoneMatchKey } from '@/features/call-tracking/phoneMatch';

/**
 * Privacy gate for the device call log. Android hands back every call on the
 * phone; only rows whose number belongs to a CRM lead may pass this point.
 * Everything else — personal calls, hidden numbers — is dropped here, so it
 * never reaches the screen, the query cache, or an upload.
 */
export function keepLeadCalls<
  Row extends { number: string },
  Lead extends { phoneKey: string; leadId?: number },
>(
  rows: readonly Row[],
  leads: readonly Lead[],
  ambiguousKeys: readonly string[] = []
) {
  const blocked = new Set(ambiguousKeys);
  const leadByKey = new Map<string, Lead>();
  const collided = new Set<string>();
  for (const lead of leads) {
    const prev = leadByKey.get(lead.phoneKey);
    if (!prev) {
      leadByKey.set(lead.phoneKey, lead);
      continue;
    }
    if (prev.leadId != null && lead.leadId != null && prev.leadId !== lead.leadId) {
      collided.add(lead.phoneKey);
    }
  }
  const matched: { row: Row; lead: Lead }[] = [];
  for (const row of rows) {
    const key = phoneMatchKey(row.number);
    if (!key || blocked.has(key) || collided.has(key)) continue;
    const lead = leadByKey.get(key);
    if (lead) matched.push({ row, lead });
  }
  return matched;
}
