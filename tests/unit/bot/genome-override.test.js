import { afterEach, describe, expect, it } from 'vitest';
import {
  HERO_GENES,
  clearBotGenomes,
  genesOf,
  setBotGenome,
  weightsFor,
} from '../../../bot/play/policy.js';
import { BODY_GENES } from '../../../bot/play/genome.js';

/**
 * Оверрайд генома для эволюции: кандидат — полный набор героя/тела, который должен дойти и до весов
 * политики, и до `genesOf` (карты, решения), перебивая профиль, но не оставляя следов после сброса.
 */
const anubis = { ...HERO_GENES.anubis, step: 3, hold: 9, terrain: 2 };
const toto = { ...BODY_GENES.toto, step: 2 };

afterEach(() => clearBotGenomes());

describe('оверрайд генома', () => {
  it('без оверрайда поведение прежнее: те же веса и набор', () => {
    expect(genesOf('anubis')).toBe(HERO_GENES.anubis);
    const weights = weightsFor('greedy', { heroId: 'anubis', hand: 3, canDraw: true });
    expect(weights.step).toBe(HERO_GENES.anubis.step);
    expect(weights.hold).toBe(HERO_GENES.anubis.hold);
  });

  it('набор героя меняет и genesOf, и веса поверх профиля', () => {
    setBotGenome('anubis', anubis);
    expect(genesOf('anubis').step).toBe(3);
    expect(genesOf('anubis').hold).toBe(9);

    const greedy = weightsFor('greedy', { heroId: 'anubis', hand: 3, canDraw: true });
    expect(greedy.step).toBe(3);
    expect(greedy.hold).toBe(9);

    // trade — составная политика с профилем: кандидат должен победить профиль (hold 5, terrain 5 в паке)
    const trade = weightsFor('trade', { heroId: 'anubis', hand: 3, canDraw: true, actionsLeft: 2 });
    expect(trade.hold).toBe(9);
    expect(trade.terrain).toBe(2);

    clearBotGenomes();
    expect(genesOf('anubis')).toBe(HERO_GENES.anubis);
    expect(weightsFor('greedy', { heroId: 'anubis', hand: 3, canDraw: true }).step).toBe(
      HERO_GENES.anubis.step,
    );
  });

  it('набор тела надевается по роли и не меняет героя', () => {
    setBotGenome('body:toto', toto);
    expect(genesOf('dorothy', 'body:toto').step).toBe(2);
    expect(genesOf('dorothy').step).toBe(HERO_GENES.dorothy.step);
    const body = weightsFor('greedy', {
      heroId: 'dorothy',
      role: 'body:toto',
      hand: 3,
      canDraw: true,
    });
    expect(body.step).toBe(2);
  });
});
