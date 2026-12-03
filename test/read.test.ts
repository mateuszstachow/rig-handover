import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readNight } from '../src/digest/read.js';

describe('readNight', () => {
  it('reads 2026-10-28 into one row per job', () => {
    const n = readNight('runs', '2026-10-28');
    expect(n).not.toBeNull();
    if (n === null) return;
    expect(n.night).toBe('2026-10-28');
    expect(n.rows).toHaveLength(5);
    expect(n.badLines).toBe(1);
    expect(n.lines).toEqual({ ok: 10, retry: 4, fail: 1 });
    expect(n.rows.map((r) => r.job)).toEqual([
      'digest/render',
      'fixtures/refresh',
      'lane/sync',
      'notes/backup',
      'rig/rotate-logs',
    ]);

    const refresh = n.rows.find((r) => r.job === 'fixtures/refresh');
    expect(refresh).toMatchObject({
      retries: 3,
      lastError: 'upstream 503',
      lastStatus: 'ok',
      firstAt: '2026-10-29T01:30:00+01:00',
      lastAt: '2026-10-29T01:37:00+01:00',
    });
    expect(n.rows.find((r) => r.job === 'notes/backup')?.lastStatus).toBe('fail');
    expect(n.rows.find((r) => r.job === 'digest/render')?.owner).toBeNull();
  });

  it('returns null for a night with no file', () => {
    expect(readNight('runs', '2026-01-01')).toBeNull();
  });

  it('returns null for a night that is not YYYY-MM-DD', () => {
    expect(readNight('runs', '../runs/2026-10-28')).toBeNull();
    expect(readNight('runs', 'yesterday')).toBeNull();
  });

  it('reads an empty file as no rows', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rig-read-'));
    try {
      writeFileSync(join(dir, '2026-11-01.jsonl'), '');
      expect(readNight(dir, '2026-11-01')).toEqual({
        night: '2026-11-01',
        rows: [],
        badLines: 0,
        lines: { ok: 0, retry: 0, fail: 0 },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
