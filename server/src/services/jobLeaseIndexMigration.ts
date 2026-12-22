export interface JobIndexDescription {
  name?: string;
  key: Record<string, unknown>;
  expireAfterSeconds?: number;
  sparse?: boolean;
  [option: string]: unknown;
}

export interface JobIndexCollection {
  indexes(): Promise<JobIndexDescription[]>;
  dropIndex(name: string): Promise<unknown>;
}

export interface JobLeaseIndexMigrationOptions {
  collection: JobIndexCollection;
  databaseName: string;
  mongoUri: string;
  confirmedClusterHost: string;
  dryRun?: boolean;
}

export type JobLeaseIndexMigrationResult = 'dry-run-would-drop' | 'dropped' | 'already-absent';

const LEGACY_INDEX_NAME = 'lockedAt_1';
const METADATA_KEYS = new Set(['v', 'key', 'name', 'ns']);
const EXPECTED_OPTION_KEYS = ['expireAfterSeconds', 'sparse'];

export function matchesConfirmedCluster(mongoUri: string, confirmedClusterHost: string): boolean {
  if (!confirmedClusterHost.trim()) return false;
  try {
    return new URL(mongoUri).hostname.toLowerCase() === confirmedClusterHost.trim().toLowerCase();
  } catch {
    return false;
  }
}

function isExactLegacyIndex(index: JobIndexDescription): boolean {
  const keyNames = Object.keys(index.key);
  const optionNames = Object.keys(index).filter((name) => !METADATA_KEYS.has(name)).sort();
  return index.name === LEGACY_INDEX_NAME
    && keyNames.length === 1
    && keyNames[0] === 'lockedAt'
    && index.key.lockedAt === 1
    && index.expireAfterSeconds === 3600
    && index.sparse === true
    && JSON.stringify(optionNames) === JSON.stringify(EXPECTED_OPTION_KEYS);
}

export async function migrateJobLeaseIndex(options: JobLeaseIndexMigrationOptions): Promise<JobLeaseIndexMigrationResult> {
  if (options.databaseName !== 'pixforge_crm') {
    throw new Error('Migration target database is not approved.');
  }
  if (!matchesConfirmedCluster(options.mongoUri, options.confirmedClusterHost)) {
    throw new Error('Migration cluster confirmation does not match the configured target.');
  }

  const indexes = await options.collection.indexes();
  const candidates = indexes.filter((index) => (
    index.name === LEGACY_INDEX_NAME
    || (index.key.lockedAt === 1 && index.expireAfterSeconds !== undefined)
  ));
  if (candidates.length === 0) return 'already-absent';
  const candidate = candidates[0];
  if (candidates.length !== 1 || !candidate || !isExactLegacyIndex(candidate)) {
    throw new Error('Legacy job index definition is unexpected; refusing to drop it.');
  }
  if (options.dryRun) return 'dry-run-would-drop';

  await options.collection.dropIndex(LEGACY_INDEX_NAME);
  return 'dropped';
}