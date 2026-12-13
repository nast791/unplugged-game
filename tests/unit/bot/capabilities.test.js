import { describe, expect, it } from 'vitest';
import {
  capabilitiesOf,
  HANDLED_ACTIONS,
  IGNORED_ACTIONS,
  THREAT_ACTIONS,
  THREAT_KINDS,
  threatOf,
} from '../../../bot/play/capabilities.js';
import { heroIds } from '../../../bot/play/pool.js';
import { heroes } from '../../../server/content/index.js';
import { createState } from '../../fixtures/state.js';

const rulesOf = pack => [
  ...(pack?.cards ?? []).flatMap(card => card?.rules ?? []),
  ...(pack?.skill?.rules ?? []),
  ...(pack?.items ?? []).flatMap(item => item?.rules ?? []),
];

/** Досье читается из пака: данные не хранятся, поэтому тест проверяет **разбор**, а не числа. */
describe('досье пака', () => {
  it('есть у каждого героя пула, с числами и картами', () => {
    for (const id of heroIds) {
      const caps = capabilitiesOf(id);
      expect(caps.hero.hp).toBeGreaterThan(0);
      expect(caps.hero.range).toBeGreaterThan(0);
      expect(caps.cards).toBeGreaterThan(0);
    }
  });

  it('кэшируется на героя', () => {
    expect(capabilitiesOf('medusa')).toBe(capabilitiesOf('medusa'));
  });

  it('Снежная: лимит руки из умения и рой из ворон', () => {
    const caps = capabilitiesOf('snow-queen');
    expect(caps.threats.handPressure.copies).toBeGreaterThan(0);
    expect(caps.threats.handPressure.sources.some(entry => entry.source === 'skill')).toBe(true);
    expect(caps.swarm).toBe(true);
  });

  it('Анубис: рука врага читается картой, рой нет', () => {
    const caps = capabilitiesOf('anubis');
    expect(caps.threats.handPressure.sources.some(entry => entry.source === 'card')).toBe(true);
    expect(caps.swarm).toBe(false);
  });

  it('Дороти: рой нет, давления на руку нет', () => {
    const caps = capabilitiesOf('dorothy');
    expect(caps.swarm).toBe(false);
    expect(caps.threats.handPressure?.copies ?? 0).toBe(0);
  });

  it('рой — по 1–2 hp помощников: Медуза, Ифрит, Снежная', () => {
    for (const id of ['medusa', 'ifrit', 'snow-queen']) expect(capabilitiesOf(id).swarm).toBe(true);
    for (const id of ['dorothy', 'anubis', 'eva']) expect(capabilitiesOf(id).swarm).toBe(false);
  });

  it('требования своего пака: Дороти просит руку ≥ 4, Снежная — нет', () => {
    expect(capabilitiesOf('dorothy').demands.hand).toBeGreaterThanOrEqual(4);
    expect(capabilitiesOf('snow-queen').demands.hand).toBeLessThanOrEqual(1);
  });

  /**
   * Площадь — **карта**, которая бьёт по списку, связанному многоцелевым фактом (`areaOf`, `withinOf`,
   * `terrain`, `min ≥ 2`). Одиночная цель через переменную-список (`FIGHTERS { fighterIds: '$foe' }` →
   * `SET_HEALTH '$foes'`) площадью не считается: на этом Дороти получала 4 вместо 1 и её цена роя была
   * нулевой при любом весе (§88).
   */
  it('площадь считается по картам и только по-настоящему многоцелевым', () => {
    expect(capabilitiesOf('dorothy').demands.area).toBe(1);
    for (const id of ['anubis', 'medusa']) expect(capabilitiesOf(id).demands.area).toBe(0);
  });

  /**
   * Обмен с `ignoreForbids` (умение Дороти) работает и под заморозкой, поэтому матчап-множитель к нему не
   * применяется (§89). Флаг — свойство **пака**, а не героя: у остальных обмен обычный.
   */
  it('обмен без запретов виден досье: умение Дороти, у остальных нет', () => {
    expect(capabilitiesOf('dorothy').swapIgnoresForbids).toBe(true);
    for (const id of ['eva', 'anubis', 'ifrit', 'medusa', 'snow-queen']) {
      expect(capabilitiesOf(id).swapIgnoresForbids).toBe(false);
    }
  });
});

const zone = cards => ({ visibility: [], cards });

const stateOf = () =>
  createState({
    map: {
      id: 'capabilities',
      nodes: [1, 2, 3].map(id => ({
        id,
        neighbors: [id - 1, id + 1].filter(n => n >= 1 && n <= 3),
        terrain: 'field',
      })),
    },
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'dorothy',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          {
            id: 'dorothy',
            name: 'dorothy',
            type: 'hero',
            move: 3,
            attackRange: 1,
            currentHp: 13,
            hp: 13,
            currentPosition: 1,
            statuses: {},
          },
        ],
      },
      {
        id: '1',
        order: 2,
        heroId: 'snow-queen',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          {
            id: 'snow',
            name: 'snow',
            type: 'hero',
            move: 2,
            attackRange: 3,
            currentHp: 15,
            hp: 15,
            currentPosition: 3,
            statuses: {},
          },
        ],
      },
    ],
  });

/** Угроза — досье × доза: каждый вид из словаря должен доехать до потребителя числом. */
describe('угроза соперника', () => {
  it('каждый вид досье отдаётся threatOf числом 0..1', () => {
    const threat = threatOf(stateOf(), '0');
    for (const kind of THREAT_KINDS) {
      const value = threat?.[kind] ?? 0;
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

/** Новое действие в паке должно попасть в словарь, иначе досье его молча пропустит. */
describe('словарь досье', () => {
  it('каждое действие паков либо названо, либо явно проигнорировано', () => {
    const known = new Set([
      ...Object.keys(THREAT_ACTIONS),
      ...HANDLED_ACTIONS,
      ...IGNORED_ACTIONS,
    ]);
    const found = new Set();
    for (const pack of Object.values(heroes)) {
      for (const rule of rulesOf(pack)) {
        for (const action of rule?.then ?? []) {
          if (action?.action) found.add(String(action.action));
        }
        for (const branch of rule?.any ?? []) {
          for (const action of branch?.then ?? []) {
            if (action?.action) found.add(String(action.action));
          }
        }
      }
    }
    const unknown = [...found].filter(name => !known.has(name));
    expect(unknown).toEqual([]);
  });
});
