import { describe, expect, it } from 'vitest';
import { threatOf } from '../../../bot/play/capabilities.js';
import { weightsFor } from '../../../bot/play/policy.js';
import { createState } from '../../fixtures/state.js';

const zone = cards => ({ visibility: [], cards });

const fighter = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  hp,
  currentPosition: cell,
  statuses: {},
  ...extra,
});

const map = {
  id: 'matchup',
  nodes: [1, 2, 3].map(id => ({ id, neighbors: [id - 1, id + 1].filter(n => n >= 1 && n <= 3), terrain: 'field' })),
};

const stateOf = ({ theirRange = 1, frozen = false } = {}) =>
  createState({
    map,
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('anubis', 'hero', 1, 15, { statuses: frozen ? { frozen: { until: 'ownerTurnEnd' } } : {} })],
      },
      {
        id: '1',
        order: 2,
        heroId: 'snow-queen',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('snow', 'hero', 3, 15, { attackRange: theirRange })],
      },
    ],
  });

describe('матчап-множители (M9)', () => {
  it('дальник у врага распознаётся, ровня — нет', () => {
    expect(threatOf(stateOf({ theirRange: 3 }), '0')).toMatchObject({ ranged: true, frozen: false });
    expect(threatOf(stateOf({ theirRange: 1 }), '0')?.ranged).toBe(false);
  });

  it('заморозка своего видна', () => {
    expect(threatOf(stateOf({ frozen: true }), '0')).toMatchObject({ frozen: true });
  });

  it('доза угрозы лежит в 0..1 и считается по остатку', () => {
    const threat = threatOf(stateOf({ theirRange: 3 }), '0');
    expect(Number(threat.handPressure)).toBeGreaterThanOrEqual(0);
    expect(Number(threat.handPressure)).toBeLessThanOrEqual(1);
  });

  it('против дальника сближение пешком дешевеет, перенос и обмен дорожают', () => {
    const base = { heroId: 'snow-queen', hand: 3, canDraw: true };
    const calm = weightsFor('trade', base);
    const kite = weightsFor('trade', { ...base, matchup: { ranged: true } });

    expect(kite.stepCloser).toBeLessThan(calm.stepCloser);
    expect(kite.teleport).toBeGreaterThan(calm.teleport);
    expect(kite.swap).toBeGreaterThan(calm.swap);
  });

  it('заморозка делает обмен дешевле — у пака, который её не обходит', () => {
    // Ева: `SWAP_FIGHTERS { a: 'eva', b: '$picked' }` без `ignoreForbids` — обмен под заморозкой запрещён
    const base = { heroId: 'eva', hand: 3, canDraw: true };
    const calm = weightsFor('trade', base);
    const frozen = weightsFor('trade', { ...base, matchup: { frozen: true } });

    expect(frozen.swap).toBeLessThan(calm.swap);
  });

  it('обмен, на который запреты не действуют, скидки не получает', () => {
    // Дороти: умение «Серебряные башмачки» объявлено с `ignoreForbids: true` и работает под заморозкой,
    // поэтому матчап-множитель к обмену не применяется (`capabilitiesOf('dorothy').swapIgnoresForbids`)
    const base = { heroId: 'dorothy', hand: 3, canDraw: true };
    const calm = weightsFor('trade', base);
    const frozen = weightsFor('trade', { ...base, matchup: { frozen: true, swapFree: true } });

    expect(frozen.swap).toBe(calm.swap);
    // перенос по-прежнему дешевеет: его заморозка закрывает
    expect(frozen.teleport).toBeLessThan(calm.teleport);
  });
});
