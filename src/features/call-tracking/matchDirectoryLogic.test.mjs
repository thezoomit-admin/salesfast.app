/**
 * C4 match-directory mapping, uniqueness and refresh.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { keepLeadCalls } from './leadCallFilter.ts';
import {
  applyIncrementalDirectory,
  resolveDirectoryMappings,
  storeFromMappings,
} from './matchDirectoryLogic.ts';
import {
  downloadFullDirectory,
  refreshMatchDirectory,
} from './matchDirectoryRefresh.ts';

describe('directory mapping', () => {
  it('maps a primary phone', () => {
    const { entries } = resolveDirectoryMappings([
      { phoneKey: '1712345678', leadId: 1, leadName: 'Primary', rank: 'primary' },
    ]);
    assert.deepEqual(entries, [
      { phoneKey: '1712345678', leadId: 1, leadName: 'Primary' },
    ]);
  });

  it('maps a WhatsApp-only number', () => {
    const { entries } = resolveDirectoryMappings([
      { phoneKey: '1811000222', leadId: 2, leadName: 'WA', rank: 'whatsapp' },
    ]);
    assert.equal(entries[0].leadId, 2);
    const kept = keepLeadCalls(
      [{ number: '+8801811000222' }],
      entries
    );
    assert.equal(kept.length, 1);
  });

  it('maps an alternate number', () => {
    const { entries } = resolveDirectoryMappings([
      { phoneKey: '1910000003', leadId: 3, leadName: 'Alt', rank: 'alternate' },
    ]);
    assert.equal(entries[0].leadId, 3);
  });

  it('keeps several numbers for one lead and drops a duplicate mapping', () => {
    const stored = storeFromMappings(
      [
        { phoneKey: '1712345678', leadId: 4, leadName: 'Multi', rank: 'primary' },
        { phoneKey: '1811000222', leadId: 4, leadName: 'Multi', rank: 'whatsapp' },
        { phoneKey: '1712345678', leadId: 4, leadName: 'Multi', rank: 'whatsapp' },
      ],
      '2026-12-01T00:00:00.000Z'
    );
    assert.equal(stored.mappings.length, 2);
    assert.equal(stored.entries.length, 2);
  });

  it('resolves a lead older than the former 5,000-row window', () => {
    const mappings = [];
    for (let i = 1; i <= 5001; i += 1) {
      mappings.push({
        phoneKey: String(1700000000 + i),
        leadId: i,
        leadName: `L${i}`,
        rank: 'primary',
      });
    }
    mappings.push({
      phoneKey: '1815550999',
      leadId: 1,
      leadName: 'Oldest',
      rank: 'whatsapp',
    });
    const { entries } = resolveDirectoryMappings(mappings);
    assert.equal(entries.length, 5002);
    assert.ok(entries.some((e) => e.phoneKey === '1815550999' && e.leadId === 1));
  });

  it('marks a shared number ambiguous instead of picking a lead', () => {
    const resolved = resolveDirectoryMappings([
      { phoneKey: '1915550000', leadId: 8, leadName: 'A', rank: 'whatsapp' },
      { phoneKey: '1915550000', leadId: 9, leadName: 'B', rank: 'whatsapp' },
    ]);
    assert.equal(resolved.entries.length, 0);
    assert.deepEqual(resolved.ambiguousKeys, ['1915550000']);
  });
});

describe('privacy gate', () => {
  it('never keeps an unmatched personal call', () => {
    const { entries, ambiguousKeys } = resolveDirectoryMappings([
      { phoneKey: '1712345678', leadId: 1, leadName: 'Lead', rank: 'primary' },
    ]);
    const kept = keepLeadCalls(
      [{ number: '01712345678' }, { number: '01999999999' }],
      entries,
      ambiguousKeys
    );
    assert.equal(kept.length, 1);
    assert.equal(kept[0].row.number, '01712345678');
  });

  it('never keeps an ambiguous call', () => {
    const kept = keepLeadCalls(
      [{ number: '01915550000' }],
      [],
      ['1915550000']
    );
    assert.deepEqual(kept, []);
  });
});

describe('pagination and last known good directory', () => {
  it('walks every page, including a lead past the first page', async () => {
    const pages = {
      '': {
        version: 2,
        mappings: [{ phoneKey: '1710000001', leadId: 1, leadName: 'A', rank: 'primary' }],
        complete: false,
        nextCursor: '1',
        generatedAt: 't1',
      },
      '1': {
        version: 2,
        mappings: [{ phoneKey: '1815550999', leadId: 9001, leadName: 'Old', rank: 'whatsapp' }],
        complete: true,
        nextCursor: null,
        generatedAt: 't1',
      },
    };
    const stored = await downloadFullDirectory(async (params) => pages[params.cursor ?? '']);
    assert.equal(stored.complete, true);
    assert.ok(stored.entries.some((e) => e.leadId === 9001));
  });

  it('ignores a duplicated page', async () => {
    const page = {
      version: 2,
      mappings: [{ phoneKey: '1710000001', leadId: 1, leadName: 'A', rank: 'primary' }],
      complete: false,
      nextCursor: '1',
      generatedAt: 't1',
    };
    let calls = 0;
    const stored = await downloadFullDirectory(async (params) => {
      calls += 1;
      if (!params.cursor) return page;
      if (calls === 2) return page;
      return { ...page, complete: true, nextCursor: null };
    });
    assert.equal(stored.mappings.length, 1);
  });

  it('keeps the last known good directory when a later page fails', async () => {
    const previous = storeFromMappings(
      [{ phoneKey: '1712345678', leadId: 1, leadName: 'Keep', rank: 'primary' }],
      'old'
    );
    const result = await refreshMatchDirectory({
      stored: previous,
      force: true,
      fetchPage: async (params) => {
        if (!params.cursor) {
          return {
            version: 2,
            mappings: [{ phoneKey: '1811000222', leadId: 2, leadName: 'New', rank: 'whatsapp' }],
            complete: false,
            nextCursor: '2',
          };
        }
        throw new Error('network');
      },
    });
    assert.equal(result.entries[0].leadId, 1);
    assert.equal(result.generatedAt, 'old');
  });

  it('applies an incremental refresh and drops a deleted lead', () => {
    const current = [
      { phoneKey: '1710000001', leadId: 1, leadName: 'A', rank: 'primary' },
      { phoneKey: '1710000002', leadId: 2, leadName: 'B', rank: 'primary' },
    ];
    const next = applyIncrementalDirectory(
      current,
      [{ phoneKey: '1811000222', leadId: 1, leadName: 'A', rank: 'whatsapp' }],
      [2],
      [1]
    );
    assert.deepEqual(
      next.map((m) => m.phoneKey).sort(),
      ['1811000222']
    );
  });
});
