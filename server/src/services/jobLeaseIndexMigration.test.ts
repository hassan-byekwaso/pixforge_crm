import { describe, expect, it, vi } from 'vitest';
import {
  matchesConfirmedCluster,
  migrateJobLeaseIndex,
  type JobIndexCollection,
  type JobIndexDescription,
} from './jobLeaseIndexMigration.js';

const mongoUri = 'mongodb+srv://user:password@cluster.example/pixforge_crm';
const legacyIndex: JobIndexDescription = {
  v: 2,
  key: { lockedAt: 1 },
  name: 'lockedAt_1',
  expireAfterSeconds: 3600,
  sparse: true,
};

class MemoryIndexCollection implements JobIndexCollection {
  dropCalls: string[] = [];

  constructor(public indexList: JobIndexDescription[]) {}

  async indexes(): Promise<JobIndexDescription[]> {
    return this.indexList;
  }

  async dropIndex(name: string): Promise<void> {
    this.dropCalls.push(name);
    this.indexList = this.indexList.filter((index) => index.name !== name);
  }
}

describe('job lease index migration policy', () => {
  it('dry-run validates the target and index without dropping it', async () => {
    const collection = new MemoryIndexCollection([{ ...legacyIndex, key: { ...legacyIndex.key } }]);

    const result = await migrateJobLeaseIndex({
      collection,
      databaseName: 'pixforge_crm',
      mongoUri,
      confirmedClusterHost: 'cluster.example',
      dryRun: true,
    });

    expect(result).toBe('dry-run-would-drop');
    expect(collection.dropCalls).toEqual([]);
  });

  it('refuses an index with unexpected sparse or extra options', async () => {
    for (const index of [
      { ...legacyIndex, sparse: false },
      { ...legacyIndex, partialFilterExpression: { status: 'Running' } },
      { ...legacyIndex, key: { lockedAt: 1, status: 1 } },
      { ...legacyIndex, name: 'another_lockedAt_ttl' },
      { ...legacyIndex, expireAfterSeconds: 3599 },
    ]) {
      const collection = new MemoryIndexCollection([index]);
      await expect(migrateJobLeaseIndex({
        collection,
        databaseName: 'pixforge_crm',
        mongoUri,
        confirmedClusterHost: 'cluster.example',
      })).rejects.toThrow('unexpected');
      expect(collection.dropCalls).toEqual([]);
    }
  });

  it('requires an independently supplied cluster host before reading indexes', async () => {
    const collection = new MemoryIndexCollection([legacyIndex]);
    const indexes = vi.spyOn(collection, 'indexes');

    await expect(migrateJobLeaseIndex({
      collection,
      databaseName: 'pixforge_crm',
      mongoUri,
      confirmedClusterHost: 'other-cluster.example',
    })).rejects.toThrow('cluster confirmation');

    expect(indexes).not.toHaveBeenCalled();
    expect(collection.dropCalls).toEqual([]);
    expect(matchesConfirmedCluster(mongoUri, '')).toBe(false);
  });

  it('drops only the exact legacy index and safely no-ops on repeat', async () => {
    const collection = new MemoryIndexCollection([{ ...legacyIndex, key: { ...legacyIndex.key } }]);
    const options = { collection, databaseName: 'pixforge_crm', mongoUri, confirmedClusterHost: 'cluster.example' };

    expect(await migrateJobLeaseIndex(options)).toBe('dropped');
    expect(await migrateJobLeaseIndex(options)).toBe('already-absent');
    expect(collection.dropCalls).toEqual(['lockedAt_1']);
  });

  it('refuses unexpected database names', async () => {
    const collection = new MemoryIndexCollection([legacyIndex]);
    const indexes = vi.spyOn(collection, 'indexes');

    await expect(migrateJobLeaseIndex({
      collection,
      databaseName: 'acceptance_db',
      mongoUri,
      confirmedClusterHost: 'cluster.example',
    })).rejects.toThrow('database is not approved');

    expect(indexes).not.toHaveBeenCalled();
    expect(collection.dropCalls).toEqual([]);
  });
});