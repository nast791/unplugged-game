import { describe, expect, it } from 'vitest';
import { HERO_GENES } from '../../../bot/play/policy.js';
import { runGenomeGames } from '../../../bot/learn/parallel.js';
import { playDuel } from '../../../bot/play/duel.js';

/**
 * Провод эволюции: воркер ставит оверрайд генома кандидата на партию и возвращает только исход.
 * Играется `random` (быстрый) — проверяется провод, а не сила поиска.
 */
describe('воркер эволюции', () => {
  it('играет партии с оверрайдом генома и возвращает исход', async () => {
    const specs = [1, 2].map(seed => ({
      seed,
      heroA: 'anubis',
      heroB: 'dorothy',
      policy: 'random',
      policyB: 'random',
      maxSteps: 2000,
      genomes: { anubis: HERO_GENES.anubis },
    }));
    const results = await runGenomeGames(specs, { workers: 2 });
    expect(results).toHaveLength(2);
    for (const result of results) {
      expect(result.seed).toBeGreaterThanOrEqual(1);
      expect(['finished', 'stuck', 'invalid', 'crash', 'deadlock', 'noop', 'timeout']).toContain(
        result.status,
      );
      expect(result).toHaveProperty('winner');
    }
  }, 120000);

  it('лимит времени партии возвращает timeout, а не держит кандидата', () => {
    const report = playDuel({
      seed: 1,
      heroA: 'anubis',
      heroB: 'dorothy',
      policy: 'search',
      maxSteps: 4000,
      timeLimitMs: 1,
    });
    expect(report.status).toBe('timeout');
  }, 30000);
});
