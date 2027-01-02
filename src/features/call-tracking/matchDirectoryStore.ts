import { File, Paths } from 'expo-file-system';

import type { StoredMatchDirectory } from './matchDirectoryLogic';

const FILE_NAME = 'call-match-directory-v2.json';

function directoryFile() {
  return new File(Paths.document, FILE_NAME);
}

/** Last known good CRM match directory. Never stores device contacts or call rows. */
export async function loadStoredMatchDirectory(): Promise<StoredMatchDirectory | null> {
  try {
    const file = directoryFile();
    if (!file.exists) return null;
    const parsed = JSON.parse(await file.text()) as StoredMatchDirectory;
    if (parsed?.version !== 2 || !Array.isArray(parsed.entries) || !parsed.complete) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveStoredMatchDirectory(value: StoredMatchDirectory): Promise<void> {
  const file = directoryFile();
  if (!file.exists) file.create();
  file.write(JSON.stringify(value));
}

export async function clearStoredMatchDirectory(): Promise<void> {
  const file = directoryFile();
  if (file.exists) file.delete();
}
