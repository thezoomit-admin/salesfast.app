import {
  applyIncrementalDirectory,
  directoryFromResolved,
  mergeDirectoryPage,
  storeFromMappings,
  type DirectoryMapping,
  type ResolvedDirectoryEntry,
  type StoredMatchDirectory,
} from '@/features/call-tracking/matchDirectoryLogic';

export const MATCH_DIRECTORY_PAGE_LIMIT = 500;
export const MATCH_DIRECTORY_MAX_PAGES = 400;

export type DirectoryPage = {
  count?: number;
  entries?: ResolvedDirectoryEntry[];
  mappings?: DirectoryMapping[];
  removedLeadIds?: number[];
  version?: number;
  complete?: boolean;
  nextCursor?: string | null;
  generatedAt?: string;
  mode?: 'full' | 'incremental';
};

export type FetchDirectoryPage = (
  params: Record<string, string | number>
) => Promise<DirectoryPage>;

/** Older servers ignore paging params and return the full (legacy) dump. */
export function isLegacyDump(page: DirectoryPage) {
  return page.version !== 2 && !page.mappings && page.nextCursor == null;
}

export async function downloadFullDirectory(
  fetchPage: FetchDirectoryPage
): Promise<StoredMatchDirectory> {
  const first = await fetchPage({ paged: 1, limit: MATCH_DIRECTORY_PAGE_LIMIT });
  if (isLegacyDump(first)) {
    return directoryFromResolved(
      first.entries ?? [],
      first.generatedAt ?? new Date().toISOString()
    );
  }

  let mappings: DirectoryMapping[] = [];
  const seen = new Set<number>();
  let cursor = first.nextCursor ?? null;
  let generatedAt = first.generatedAt ?? new Date().toISOString();
  mappings = mergeDirectoryPage(mappings, first.mappings ?? [], seen);
  let complete = !!first.complete || !cursor;
  let pages = 1;

  while (!complete && cursor && pages < MATCH_DIRECTORY_MAX_PAGES) {
    const page = await fetchPage({
      paged: 1,
      limit: MATCH_DIRECTORY_PAGE_LIMIT,
      cursor,
    });
    generatedAt = page.generatedAt ?? generatedAt;
    mappings = mergeDirectoryPage(mappings, page.mappings ?? [], seen);
    complete = !!page.complete || !page.nextCursor;
    cursor = page.nextCursor ?? null;
    pages += 1;
  }

  if (!complete) {
    throw new Error('Match directory pagination did not finish');
  }
  return storeFromMappings(mappings, generatedAt);
}

export async function downloadIncrementalDirectory(
  fetchPage: FetchDirectoryPage,
  previous: StoredMatchDirectory
): Promise<StoredMatchDirectory> {
  let mappings = previous.mappings;
  let cursor: string | null = null;
  let generatedAt = new Date().toISOString();
  let complete = false;
  let pages = 0;

  do {
    const page = await fetchPage({
      paged: 1,
      limit: MATCH_DIRECTORY_PAGE_LIMIT,
      updatedSince: previous.generatedAt,
      ...(cursor ? { cursor } : {}),
    });
    if (isLegacyDump(page)) {
      return directoryFromResolved(page.entries ?? [], page.generatedAt ?? generatedAt);
    }
    generatedAt = page.generatedAt ?? generatedAt;
    const incoming = page.mappings ?? [];
    const touched = [...new Set(incoming.map((m) => m.leadId))];
    mappings = applyIncrementalDirectory(
      mappings,
      incoming,
      page.removedLeadIds ?? [],
      touched
    );
    complete = !!page.complete || !page.nextCursor;
    cursor = page.nextCursor ?? null;
    pages += 1;
  } while (!complete && cursor && pages < MATCH_DIRECTORY_MAX_PAGES);

  if (!complete) {
    throw new Error('Match directory incremental refresh did not finish');
  }
  return storeFromMappings(mappings, generatedAt);
}

/**
 * Refresh the directory. A failed or partial download returns the last known
 * good copy when one exists, and never returns a half-built mapping.
 */
export async function refreshMatchDirectory(options: {
  fetchPage: FetchDirectoryPage;
  stored: StoredMatchDirectory | null;
  force?: boolean;
  fullRefreshMaxAgeMs?: number;
}): Promise<StoredMatchDirectory> {
  const stored = options.stored;
  const age = stored ? Date.now() - stored.savedAt : Number.POSITIVE_INFINITY;
  const maxAge = options.fullRefreshMaxAgeMs ?? 15 * 60_000;
  const needsFull = !!options.force || !stored || age >= maxAge;
  try {
    return needsFull
      ? await downloadFullDirectory(options.fetchPage)
      : await downloadIncrementalDirectory(options.fetchPage, stored);
  } catch (error) {
    if (stored?.complete) return stored;
    throw error;
  }
}
