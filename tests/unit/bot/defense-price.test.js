import { describe, expect, it } from 'vitest';
import { attackHandsOf, handAtLeastRisk } from '../../../bot/play/counting.js';
import { defenseRiskOf } from '../../../bot/play/prices.js';
import {
  PRICE_GATES,
  defensePriceOf,
  outsideWorth,
} from '../../../bot/play/value.js';
import { card, createState, fighter, player } from '../../fixtures/state.js';

/**
 * **Риск остаться без ответа** (`.docs/bot-strategies.md` §11): цена, которую лист раньше не платил.
 * Защита в руке (`defense` / `hybrid`) закрывает ожидаемый удар; без неё рискует весь удар. Считается
 * для смотрящего и только по его руке — чужая закрыта. Дальность и позиция не входят: это цена стоячей
 * опции, как у `lethalRiskOf`.
 */
const zone = cards => ({ visibility: [], cards });

const defense = (id, value) =>
  card({ id, title: id, type: 'defense', value, bonus: 0, fighter: 'alpha' });

const stateOf = ({ defenses = [], rivalHand = 4 } = {}) =>
  createState({
    players: [
      {
        id: '0',
        name: 'Alpha',
        order: 1,
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone(defenses),
        discard: zone([]),
        fighters: [fighter({ id: 'alpha', name: 'Alpha', type: 'hero', currentHp: 15 })],
      },
      {
        id: '1',
        name: 'Beta',
        order: 2,
        heroId: 'ifrit',
        placementReady: true,
        deck: zone([]),
        hand: zone(
          Array.from({ length: rivalHand }, (_, index) =>
            card({ id: `rival_${index}`, instanceId: `rival_${index}_0` }),
          ),
        ),
        discard: zone([]),
        fighters: [fighter({ id: 'beta', name: 'Beta', type: 'hero', currentHp: 13 })],
      },
    ],
  });

const riskOf = state => defenseRiskOf(state, player(state, '0'));

describe('цена «риск остаться без ответа»', () => {
  it('вероятности «хотя бы i атак в руке» считаются гипергеометрией', () => {
    // 5 карт, рука 2, две нужные: P(≥1) = 1 − C(3,2)/C(5,2) = 0,7; P(≥2) = C(2,2)/C(5,2) = 0,1
    expect(handAtLeastRisk(5, 2, 2, 1)).toBeCloseTo(0.7, 10);
    expect(handAtLeastRisk(5, 2, 2, 2)).toBeCloseTo(0.1, 10);
    expect(handAtLeastRisk(5, 2, 2, 3)).toBe(0);
  });

  it('без защиты в руке рискует весь ожидаемый удар, а с защитой меньше', () => {
    const none = stateOf();
    const weak = stateOf({ defenses: [defense('weak', 1)] });
    const strong = stateOf({ defenses: [defense('strong', 5)] });
    const pair = stateOf({ defenses: [defense('first', 1), defense('second', 1)] });

    expect(riskOf(none)).toBeGreaterThan(0);
    expect(defensePriceOf(none, player(none, '0'))).toBeLessThan(0);
    expect(riskOf(weak)).toBeLessThan(riskOf(none));
    expect(riskOf(strong)).toBeLessThanOrEqual(riskOf(weak));
    // вторая карта — вторая атака: пустая рука соперника снимает риск, а две защиты дешевле одной
    expect(riskOf(pair)).toBeLessThan(riskOf(weak));
    expect(riskOf(stateOf({ rivalHand: 0 }))).toBe(0);
  });

  it('запас — это карты защиты и гибриды, а не вся рука', () => {
    const onlyAttack = stateOf({
      defenses: [card({ id: 'atk', type: 'attack', value: 4, fighter: 'alpha' })],
    });
    const withHybrid = stateOf({
      defenses: [card({ id: 'hyb', type: 'hybrid', value: 3, fighter: 'alpha' })],
    });
    expect(riskOf(onlyAttack)).toBe(riskOf(stateOf()));
    expect(riskOf(withHybrid)).toBeLessThan(riskOf(onlyAttack));
  });

  it('атаки из руки: вторая вероятнее всего реже первой', () => {
    const hands = attackHandsOf(stateOf({ rivalHand: 5 }), '0');
    expect(hands).toHaveLength(1);
    expect(hands[0].chances[0]).toBeGreaterThan(hands[0].chances[1]);
    expect(hands[0].chances[0]).toBeLessThanOrEqual(1);
  });

  it('цена входит в outsideWorth отдельным членом, а skip её гасит', () => {
    const state = stateOf();
    const viewer = player(state, '0');
    const full = outsideWorth(state, '0');
    const without = outsideWorth(state, '0', { skip: ['defenseprice'] });
    expect(full - without).toBeCloseTo(defensePriceOf(state, viewer), 10);
    expect(PRICE_GATES).toContain('defenseprice');
  });
});
