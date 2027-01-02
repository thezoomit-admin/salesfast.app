import { api } from '@/api/client';
import type { ApiResponse } from '@/types/api';

import {
  type ResolvedDirectoryEntry,
  type StoredMatchDirectory,
} from './matchDirectoryLogic';
import { refreshMatchDirectory, type DirectoryPage } from './matchDirectoryRefresh';
import {
  loadStoredMatchDirectory,
  saveStoredMatchDirectory,
} from './matchDirectoryStore';

export type CallSyncDirection =
  | 'INCOMING'
  | 'OUTGOING'
  | 'MISSED'
  | 'REJECTED'
  | 'UNKNOWN';

export type CallSyncUploadItem = {
  deviceCallId: string;
  phone: string;
  direction: CallSyncDirection;
  startedAt: string;
  durationSec: number;
  /** Omitted = the phone line (what older servers expect). */
  channel?: 'PHONE' | 'WHATSAPP';
};

export type CallSyncUploadResult = {
  accepted: number;
  created: number;
  duplicates: number;
  unmatched: number;
  ambiguous?: number;
  matchDirectorySize?: number;
  results: Array<{
    deviceCallId: string;
    status: 'created' | 'duplicate' | 'unmatched' | 'ambiguous' | 'invalid';
    leadId?: number;
    noteId?: number;
  }>;
};

export type MatchDirectory = {
  count: number;
  entries: ResolvedDirectoryEntry[];
  ambiguousKeys?: string[];
  generatedAt?: string;
};

const MATCH_DIRECTORY_MAX_AGE_MS = 2 * 60_000;
const FULL_REFRESH_MAX_AGE_MS = 15 * 60_000;

let directoryCache: { at: number; value: MatchDirectory } | null = null;
let directoryInFlight: Promise<MatchDirectory> | null = null;

function toClientDirectory(stored: StoredMatchDirectory): MatchDirectory {
  return {
    count: stored.entries.length,
    entries: stored.entries,
    ambiguousKeys: stored.ambiguousKeys,
    generatedAt: stored.generatedAt,
  };
}

async function fetchDirectoryPage(params: Record<string, string | number>) {
  const { data } = await api.get<ApiResponse<DirectoryPage>>(
    '/crm/mobile/call-sync/match-directory',
    { params }
  );
  return data.data;
}

async function refreshDirectory(force: boolean): Promise<MatchDirectory> {
  const stored = await loadStoredMatchDirectory();
  const next = await refreshMatchDirectory({
    fetchPage: fetchDirectoryPage,
    stored,
    force,
    fullRefreshMaxAgeMs: FULL_REFRESH_MAX_AGE_MS,
  });
  if (next !== stored) {
    await saveStoredMatchDirectory(next);
  }
  return toClientDirectory(next);
}

/**
 * Paginated CRM phone directory. Partial failures keep the last known good
 * copy so unmatched personal calls are still never uploaded from an empty map
 * after a blip — and a half-downloaded directory is never swapped in.
 */
export async function getCallMatchDirectory(options?: { fresh?: boolean }) {
  if (
    !options?.fresh &&
    directoryCache &&
    Date.now() - directoryCache.at < MATCH_DIRECTORY_MAX_AGE_MS
  ) {
    return directoryCache.value;
  }
  directoryInFlight ??= refreshDirectory(!!options?.fresh)
    .then((value) => {
      directoryCache = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      directoryInFlight = null;
    });
  return directoryInFlight;
}

export async function uploadMatchedCalls(
  calls: CallSyncUploadItem[],
  devicePhone?: string | null
) {
  const { data } = await api.post<ApiResponse<CallSyncUploadResult>>(
    '/crm/mobile/call-sync',
    {
      calls,
      ...(devicePhone?.trim() ? { devicePhone: devicePhone.trim() } : {}),
    }
  );
  return data.data;
}

/** Test hook. */
export function resetCallMatchDirectoryCache() {
  directoryCache = null;
  directoryInFlight = null;
}
