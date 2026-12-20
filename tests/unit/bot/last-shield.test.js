import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { card, createState, fighter } from '../../fixtures/state.js';

/**
 * Последний щит в атаку. Гибрид — единственная защита в руке, у соперника 3+ карт: удар им оставляет
 * героя без ответа. Цена `defensePriceOf` это оценивает, но не запрещает; правило перечисления снимает
 * вариант, кроме добивания героя. Стережёт `bot/play/decide.js: lastShieldBlocked`.
 */
const lineMap = {
  id: 'last-shield-line',
  nodes: [1, 2, 3].map(id => ({
    id,
    neighbors: [id - 1, id + 1].filter(cell => cell >= 1 && cell <= 3),
    x: id,
    y: 0,
  })),
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) =>
  fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
    ...extra,
  });

const hybrid = card({
  id: 'eva_07',
  instanceId: 'eva_07_1',
  title: 'Генеральный директор по ничегонеделанию',
  type: 'hybrid',
  value: 3,
  bonus: 2,
  fighter: 'eva',
  rules: [],
});
const shield = card({
  id: 'eva_05',
  instanceId: 'eva_05_1',
  title: 'Подушка безопасности',
  type: 'defense',
  value: 3,
  bonus: 3,
  fighter: 'eva',
  rules: [],
});
const attack = card({
  id: 'eva_01',
  instanceId: 'eva_01_1',
  title: 'Я вижу дно!',
  type: 'attack',
  value: 4,
  bonus: 4,
  fighter: 'eva',
  rules: [],
});

const stateOf = ({ hand = [hybrid], rivalHand = 3, rivalHeroHp = 15 } = {}) => {
  const state = createState({ map: lineMap });
  state.turn = { ...state.turn, playerId: '0', index: 8, actionsLeft: 2, actionsTotal: 2 };
  state._enteredHooks = { turn: true };
  state.players[0] = {
    ...state.players[0],
    id: '0',
    heroId: 'eva',
    order: 1,
    placementReady: true,
    fighters: [unit('eva', 1, 15)],
    hand: zone(hand),
    deck: zone([]),
    discard: zone([]),
  };
  state.players[1] = {
    ...state.players[1],
    id: '1',
    heroId: 'snow-queen',
    order: 2,
    placementReady: true,
    fighters: [unit('snow-queen', 2, rivalHeroHp, { attackRange: 3 })],
    hand: zone(
      Array.from({ length: rivalHand }, (_, index) =>
        card({ id: `rival_${index}`, instanceId: `rival_${index}_0` }),
      ),
    ),
    deck: zone([]),
    discard: zone([]),
  };
  return state;
};

const attackWeight = (state, id = 'eva_07_1') =>
  actionsFor(state, '0', { policy: 'trade' }).find(
    entry =>
      entry.action?.type === 'PICK' &&
      entry.action.kind === 'card' &&
      String(entry.action.id) === id,
  )?.weight ?? 0;

describe('последний щит в атаку', () => {
  it('гибрид-последняя защита не идёт в атаку при 3+ картах соперника', () => {
    const state = stateOf();
    expect(actionsFor(state, '0', { policy: 'trade' })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: { type: 'PICK', kind: 'card', id: 'eva_07_1' },
        }),
      ]),
    );
    expect(attackWeight(state)).toBe(0);
  });

  it('с второй защитой в руке удар остаётся', () => {
    expect(attackWeight(stateOf({ hand: [hybrid, shield] }))).toBeGreaterThan(0);
  });

  it('с короткой чужой рукой удар остаётся', () => {
    expect(attackWeight(stateOf({ rivalHand: 2 }))).toBeGreaterThan(0);
  });

  it('добивание героя не запрещается', () => {
    expect(attackWeight(stateOf({ rivalHeroHp: 3 }))).toBeGreaterThan(0);
  });

  it('обычная атака без защиты в руке не блокируется', () => {
    expect(attackWeight(stateOf({ hand: [attack] }), 'eva_01_1')).toBeGreaterThan(0);
  });
});
