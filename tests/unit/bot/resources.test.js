import { describe, expect, it } from 'vitest';
import { playDuel } from '../../../bot/play/duel.js';
import { featureNames, featuresOf } from '../../../bot/play/value.js';
import {
  resourceOf,
  resourceProgress,
  resourceReady,
  resourceSpec,
} from '../../../bot/play/resources.js';
import { card, createState, player } from '../../fixtures/state.js';

/**
 * Ресурс героя (`bot/play/resources.js`) читается из пака, а не из списка состояний. Проверяем смысл:
 * у каждого героя с запасом порог берётся из его правил, готовность — из того источника, который эти
 * правила читают (копии предмета или сброс), топливо — из карт, которые ресурсом двигают.
 */
const stateOf = (mineHero, otherHero) => {
  const state = createState({
    turn: { index: 1, playerId: '0', actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });
  player(state, '0').heroId = mineHero;
  player(state, '1').heroId = otherHero;
  return state;
};

const setItems = (state, count, { id, group, stateName = 'active', playerId = '0' }) => {
  player(state, playerId).items = Array.from({ length: count }, (_, index) => ({
    id: `${id}_${index + 1}`,
    group,
    state: stateName,
  }));
};

const shroud = (state, count, stateName, playerId) =>
  setItems(state, count, { id: 'shroud', group: 'shroud', stateName, playerId });

const shardCards = (count, tag) =>
  Array.from({ length: count }, (_, index) =>
    card({ id: `s${index}`, tags: tag ? ['shard'] : [] }),
  );

describe('ресурс героя из пака', () => {
  it('порог и готовое состояние берутся из правил героя', () => {
    // пелена: порог 1, а готовым считается active, а не стартовое inactive
    expect(resourceSpec('anubis')).toMatchObject({
      kind: 'item',
      group: 'shroud',
      state: 'active',
      need: 1,
    });
    // у Снежной королевы правила считают осколки в сбросе, а не копии предмета-табло
    expect(resourceSpec('snow-queen')).toMatchObject({ kind: 'card', tag: 'shard', need: 5 });
  });

  it('у героя без запаса ресурса нет', () => {
    for (const heroId of ['dorothy', 'ifrit', 'medusa', 'unknown-hero']) {
      expect(resourceSpec(heroId), heroId).toBe(null);
    }
  });

  it('незнакомый герой не ломает оценку', () => {
    const state = stateOf('unknown-hero', 'dorothy');
    expect(() => featuresOf(state, '0')).not.toThrow();
    expect(resourceOf(player(state, '0'))).toEqual({ ready: 0, need: 0, fuel: 0, steps: [] });
  });
});

describe('готовность ресурса', () => {
  it('пелена: копия без `active` — пусто, одна активная — механика включена', () => {
    const state = stateOf('anubis', 'dorothy');
    const anubis = player(state, '0');

    shroud(state, 1, 'inactive');
    expect(resourceProgress(resourceOf(anubis))).toBe(0);

    shroud(state, 1, 'active');
    const full = resourceOf(anubis);
    expect(resourceProgress(full)).toBe(1);
    expect(resourceReady(full)).toBe(1);
  });

  it('осколки: источник правды — сброс, а не копии табло', () => {
    const state = stateOf('snow-queen', 'dorothy');
    const queen = player(state, '0');

    // табло собрано целиком: 12 копий предмета, каждая со своим count из пака
    queen.items = Array.from({ length: 12 }, (_, index) => ({
      id: `shard_${index + 1}`,
      group: 'shard',
      count: 12,
      state: 'collected',
    }));
    expect(resourceOf(queen)).toMatchObject({ ready: 0, need: 5 });
    expect(resourceProgress(resourceOf(queen))).toBe(0);

    queen.discard.cards = shardCards(3, true);
    expect(resourceProgress(resourceOf(queen))).toBe(0.6);
    expect(resourceReady(resourceOf(queen))).toBe(0);

    // карты без метки осколка ресурсом не считаются
    queen.discard.cards = [...shardCards(4, true), ...shardCards(2, false)];
    expect(resourceOf(queen).ready).toBe(4);
    expect(resourceReady(resourceOf(queen))).toBe(0);

    // порог умения — пять осколков (правка владельца: было шесть)
    queen.discard.cards = shardCards(5, true);
    expect(resourceReady(resourceOf(queen))).toBe(1);
  });

  it('готовность не превышает единицу', () => {
    expect(resourceProgress({ ready: 12, need: 2 })).toBe(1);
    expect(resourceProgress({ ready: 3, need: 0 })).toBe(0);
    expect(resourceReady({ ready: 3, need: 0 })).toBe(0);
  });
});

describe('топливо в руке', () => {
  it('считаются карты пака, которые ресурс двигают, а не вся рука', () => {
    const state = stateOf('anubis', 'dorothy');
    const anubis = player(state, '0');
    const fuels = [...resourceSpec('anubis').fuel];
    expect(fuels.length).toBeGreaterThan(0);

    anubis.hand.cards = [card({ id: fuels[0] }), card({ id: 'not_anubis_card' })];
    expect(resourceOf(anubis).fuel).toBe(1);
  });

  it('у Снежной королевы топливо — карты с меткой осколка', () => {
    const state = stateOf('snow-queen', 'dorothy');
    const queen = player(state, '0');
    const fuels = [...resourceSpec('snow-queen').fuel];
    expect(fuels.length).toBeGreaterThanOrEqual(3);

    queen.hand.cards = [...fuels.slice(0, 2), 'other_01'].map(id => card({ id }));
    expect(resourceOf(queen).fuel).toBe(2);
  });
});

describe('признаки ресурса в оценке', () => {
  const indexOf = name => featureNames.indexOf(name);

  it('признаки считаются в разнице «наше минус их»', () => {
    // осколки — ресурс не хрупкий (`fragileMechanic`), поэтому признаки считаются по прогрессу
    const state = stateOf('snow-queen', 'snow-queen');
    player(state, '0').discard.cards = shardCards(5, true); // моя механика включена, у неё осколков нет

    const mine = featuresOf(state, '0');
    expect(mine[indexOf('resource')]).toBe(1);
    expect(mine[indexOf('resourceOn')]).toBe(1);

    // обе механики включены — по ресурсу паритет, а не перевес
    player(state, '1').discard.cards = shardCards(5, true);
    expect(featuresOf(state, '0')[indexOf('resource')]).toBe(0);

    // её режим работает, мой нет: с моей стороны признак идёт в минус, с её — в плюс
    player(state, '0').discard.cards = [];
    expect(featuresOf(state, '0')[indexOf('resourceOn')]).toBe(-1);
    expect(featuresOf(state, '1')[indexOf('resourceOn')]).toBe(1);
    expect(featuresOf(state, '0')[indexOf('resource')]).toBe(-1);
  });

  it('у героя без ресурса признаки нулевые с обеих сторон', () => {
    const state = stateOf('dorothy', 'ifrit');
    const features = featuresOf(state, '0');
    expect(features[indexOf('resource')]).toBe(0);
    expect(features[indexOf('resourceOn')]).toBe(0);
    expect(features[indexOf('fuel')]).toBe(0);
  });

  it('в настоящих партиях ресурс героя двигается и порог включается', () => {
    const seen = new Map();

    for (const heroId of ['snow-queen']) {
      const values = new Set();
      for (const seed of [1, 3, 7, 11, 21]) {
        playDuel({
          seed,
          heroA: heroId,
          heroB: 'dorothy',
          policy: 'greedy',
          onStep: ({ state, playerId }) => {
            if (String(playerId) !== heroId) return;
            const resource = resourceOf(player(state, heroId));
            values.add(`${resource.ready}/${resource.need}/${resourceReady(resource)}`);
          },
        });
      }
      seen.set(heroId, values);
    }

    // ресурс не константа: осколки копятся шаг за шагом
    for (const [heroId, values] of seen) {
      expect(values.size, heroId).toBeGreaterThan(1);
    }
    // порог механики в партии действительно достигается
    expect([...seen.get('snow-queen')].some(value => value.endsWith('/1'))).toBe(true);
  }, 30000);
});
