import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { DigestRow, Night } from '../src/digest/types.js';

const GOOD = '2026-10-28';
const EMPTY = '2026-10-29';
const BAD = '2026-10-30';
const MISSING = '2026-10-31';

const line = (o: Record<string, unknown>) => JSON.stringify(o);

const goodNight = [
  line({ at: '2026-10-28T23:00:02+01:00', job: 'zeta/cleanup', status: 'ok', owner: null }),
  line({ at: '2026-10-28T23:00:06+01:00', job: 'lane/sync', status: 'retry', owner: 'rook', error: 'timeout 1' }),
  line({ at: '2026-10-28T23:10:06+01:00', job: 'lane/sync', status: 'retry', owner: 'rook', error: 'timeout 2' }),
  line({ at: '2026-10-28T23:20:06+01:00', job: 'lane/sync', status: 'retry', owner: 'rook', error: 'timeout 3' }),
  line({ at: '2026-10-28T23:30:06+01:00', job: 'lane/sync', status: 'ok', owner: 'rook' }),
  line({ at: '2026-10-28T23:40:00+01:00', job: 'rig/backup', status: 'fail', owner: 'lane-07', error: 'disk full' }),
  '',
].join('\n');

const badNight = [
  line({ at: '2026-10-30T23:00:02+01:00', job: 'rig/rotate-logs', status: 'ok', owner: 'lane-07' }),
  '{ this is not json',
  line({ at: '2026-10-30T23:05:00+01:00', job: 'lane/sync', status: 'ok', owner: 'rook' }),
].join('\n');

let dir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rig-digest-'));
  fs.writeFileSync(path.join(dir, `${GOOD}.jsonl`), goodNight);
  fs.writeFileSync(path.join(dir, `${EMPTY}.jsonl`), '');
  fs.writeFileSync(path.join(dir, `${BAD}.jsonl`), badNight);
  app = createApp({
    adapter: 'shim',
    installed: '2026-10-29T14:06:00+01:00',
    beatEverySeconds: 60,
    runsDir: dir,
  });
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('digest page', () => {
  it('renders a normal night', async () => {
    const res = await app.request(`/digest/${GOOD}`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain(`digest · ${GOOD}`);
    for (const job of ['lane/sync', 'rig/backup', 'zeta/cleanup']) expect(html).toContain(job);
    expect(html).toContain('—');
    expect(html).toContain('class="warn"');
    expect(html).not.toContain('did not parse');
  });

  it('answers 404 for a night with no file', async () => {
    const res = await app.request(`/digest/${MISSING}`);
    expect(res.status).toBe(404);
  });

  it('answers 404 for a night that is not YYYY-MM-DD', async () => {
    const res = await app.request('/digest/not-a-night');
    expect(res.status).toBe(404);
  });

  it('says nothing ran for an empty night', async () => {
    const res = await app.request(`/digest/${EMPTY}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('nothing ran');
  });

  it('keeps the good rows and flags a bad line', async () => {
    const res = await app.request(`/digest/${BAD}`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('rig/rotate-logs');
    expect(html).toContain('lane/sync');
    expect(html).toContain('did not parse');
  });
});

describe('digest json', () => {
  it('returns the night as JSON', async () => {
    const res = await app.request(`/api/digest/${GOOD}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Night;
    expect(body.night).toBe(GOOD);
    expect(body.badLines).toBe(0);
    expect(body.lines).toEqual({ ok: 2, retry: 3, fail: 1 });
    expect(body.rows.map((r) => r.job)).toEqual(['lane/sync', 'rig/backup', 'zeta/cleanup']);

    const sync = body.rows.find((r) => r.job === 'lane/sync');
    expect(sync?.retries).toBe(3);
    expect(sync?.runs).toBe(4);
    expect(sync?.lastError).toBe('timeout 3');
    const backup = body.rows.find((r) => r.job === 'rig/backup');
    expect(backup?.lastStatus).toBe('fail');
    expect(body.rows.find((r) => r.job === 'zeta/cleanup')?.owner).toBeNull();
  });

  it('answers 404 JSON with an error field for a missing night', async () => {
    const res = await app.request(`/api/digest/${MISSING}`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error?: unknown };
    expect(body.error).toBeTruthy();
  });

  it('returns no rows for an empty night', async () => {
    const res = await app.request(`/api/digest/${EMPTY}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Night;
    expect(body.rows).toEqual([]);
    expect(body.badLines).toBe(0);
  });

  it('counts a bad line and keeps the good rows', async () => {
    const res = await app.request(`/api/digest/${BAD}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Night;
    expect(body.badLines).toBe(1);
    expect(body.rows.map((r: DigestRow) => r.job)).toEqual(['lane/sync', 'rig/rotate-logs']);
  });
});

describe('page and JSON agree', () => {
  it('lists the same jobs in the same order', async () => {
    const html = await (await app.request(`/digest/${GOOD}`)).text();
    const body = (await (await app.request(`/api/digest/${GOOD}`)).json()) as Night;
    const jobs = body.rows.map((r) => r.job);
    const positions = jobs.map((j) => html.indexOf(j));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});
