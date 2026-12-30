import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { playerProfile } from '../../../server/content/profile/index.js';
import { backfillProfile } from '../../../server/profile-store.js';

const dirs = [];

const record = {
  version: 1,
  format: 'ffa',
  winner: 'anubis',
  savedAt: '2026-12-23T10:00:00.000Z',
  initial: {
    players: [
      {
        id: 'anubis',
        control: 'human',
        fighters: [{ id: 'anubis', type: 'hero' }],
      },
      {
        id: 'dorothy',
        control: 'ai',
        fighters: [{ id: 'dorothy', type: 'hero' }],
      },
    ],
  },
  actions: [],
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('профиль: восстановление из реальных партий', () => {
  it('считает партии, победы и героев по записи даже без воспроизведения', () => {
    const dir = mkdtempSync(join(tmpdir(), 'unplugged-profile-'));
    dirs.push(dir);
    const file = join(dir, 'games.jsonl');
    writeFileSync(file, `${JSON.stringify(record)}\n`, 'utf8');

    const profile = backfillProfile(structuredClone(playerProfile), file);

    expect(profile.stats.matchesPlayed).toBe(1);
    expect(profile.stats.wins).toBe(1);
    expect(profile.stats.duelsPlayed).toBe(1);
    expect(profile.heroStats).toEqual({ anubis: { matches: 1, wins: 1 } });
  });
});
