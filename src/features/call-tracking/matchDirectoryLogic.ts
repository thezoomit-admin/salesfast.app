import { phoneMatchKey } from '@/features/call-tracking/phoneMatch';

export type PhoneRank = 'primary' | 'whatsapp' | 'alternate';

export type DirectoryMapping = {
  phoneKey: string;
  leadId: number;
  leadName: string;
  rank?: PhoneRank;
};

export type ResolvedDirectoryEntry = {
  phoneKey: string;
  leadId: number;
  leadName: string;
};

export type StoredMatchDirectory = {
  version: 2;
  savedAt: number;
  generatedAt: string;
  complete: boolean;
  mappings: DirectoryMapping[];
  entries: ResolvedDirectoryEntry[];
  ambiguousKeys: string[];
};

const RANK_ORDER: PhoneRank[] = ['primary', 'whatsapp', 'alternate'];

const rankOf = (row: DirectoryMapping): PhoneRank => row.rank ?? 'primary';

/** One mapping per lead+key; keep the strongest rank. */
export function dedupeMappings(rows: readonly DirectoryMapping[]): DirectoryMapping[] {
  const byLeadKey = new Map<string, DirectoryMapping>();
  for (const row of rows) {
    const phoneKey = phoneMatchKey(row.phoneKey) ?? row.phoneKey;
    if (!phoneKey || !row.leadId) continue;
    const id = `${row.leadId}:${phoneKey}`;
    const prev = byLeadKey.get(id);
    if (!prev) {
      byLeadKey.set(id, { ...row, phoneKey });
      continue;
    }
    if (RANK_ORDER.indexOf(rankOf(row)) < RANK_ORDER.indexOf(rankOf(prev))) {
      byLeadKey.set(id, { ...row, phoneKey });
    }
  }
  return [...byLeadKey.values()];
}

export function resolveDirectoryMappings(rows: readonly DirectoryMapping[]): {
  entries: ResolvedDirectoryEntry[];
  ambiguousKeys: string[];
} {
  const mappings = dedupeMappings(rows);
  const byKey = new Map<string, DirectoryMapping[]>();
  for (const row of mappings) {
    const list = byKey.get(row.phoneKey) ?? [];
    list.push(row);
    byKey.set(row.phoneKey, list);
  }

  const entries: ResolvedDirectoryEntry[] = [];
  const ambiguousKeys: string[] = [];
  for (const [phoneKey, hits] of byKey) {
    const bestByLead = new Map<number, DirectoryMapping>();
    for (const hit of hits) {
      const prev = bestByLead.get(hit.leadId);
      if (!prev || RANK_ORDER.indexOf(rankOf(hit)) < RANK_ORDER.indexOf(rankOf(prev))) {
        bestByLead.set(hit.leadId, hit);
      }
    }
    const leads = [...bestByLead.values()];
    if (leads.length === 1) {
      entries.push({
        phoneKey,
        leadId: leads[0].leadId,
        leadName: leads[0].leadName,
      });
      continue;
    }
    let decided: DirectoryMapping | null = null;
    let ambiguous = false;
    for (const rank of RANK_ORDER) {
      const atRank = leads.filter((l) => rankOf(l) === rank);
      if (atRank.length === 1) {
        decided = atRank[0];
        break;
      }
      if (atRank.length > 1) {
        ambiguous = true;
        break;
      }
    }
    if (decided && !ambiguous) {
      entries.push({
        phoneKey,
        leadId: decided.leadId,
        leadName: decided.leadName,
      });
    } else {
      ambiguousKeys.push(phoneKey);
    }
  }
  return { entries, ambiguousKeys };
}

export function applyIncrementalDirectory(
  current: readonly DirectoryMapping[],
  incoming: readonly DirectoryMapping[],
  removedLeadIds: readonly number[] = [],
  touchedLeadIds: readonly number[] = []
): DirectoryMapping[] {
  const drop = new Set([...removedLeadIds, ...touchedLeadIds, ...incoming.map((m) => m.leadId)]);
  const kept = current.filter((m) => !drop.has(m.leadId));
  return dedupeMappings([...kept, ...incoming]);
}

/** Merge a page, ignoring a cursor/page the client has already applied. */
export function mergeDirectoryPage(
  staged: readonly DirectoryMapping[],
  page: readonly DirectoryMapping[],
  seenLeadIds: Set<number>
): DirectoryMapping[] {
  const fresh = page.filter((row) => {
    if (seenLeadIds.has(row.leadId) && staged.some((s) => s.leadId === row.leadId && s.phoneKey === row.phoneKey)) {
      return false;
    }
    return true;
  });
  for (const row of page) seenLeadIds.add(row.leadId);
  return dedupeMappings([...staged, ...fresh]);
}

export function directoryFromResolved(
  entries: readonly ResolvedDirectoryEntry[],
  generatedAt: string
): StoredMatchDirectory {
  const mappings = entries.map((e) => ({ ...e, rank: 'primary' as const }));
  return {
    version: 2,
    savedAt: Date.now(),
    generatedAt,
    complete: true,
    mappings,
    entries: [...entries],
    ambiguousKeys: [],
  };
}

export function storeFromMappings(
  mappings: readonly DirectoryMapping[],
  generatedAt: string
): StoredMatchDirectory {
  const resolved = resolveDirectoryMappings(mappings);
  return {
    version: 2,
    savedAt: Date.now(),
    generatedAt,
    complete: true,
    mappings: dedupeMappings(mappings),
    entries: resolved.entries,
    ambiguousKeys: resolved.ambiguousKeys,
  };
}
