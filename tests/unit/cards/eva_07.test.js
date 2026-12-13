/**
 * Карта eva_07 «Генеральный директор по ничегонеделанию» — гибрид 3/2.
 * ВО ВРЕМЯ БИТВЫ: если Ева не перемещалась в этот ход, значение карты +2.
 * Проверяем: без шага карта стоит 5, после шага — 3; телепорт шагом не считается и прибавку не снимает.
 */
import { describe, expect, it } from 'vitest';
import { SET_FIGHTER_CELL } from '#shared/actions/fighter.js';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_07');

/** Линия 8—9—10: Бета на 8, Ева — там, куда её поставит тест. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 3,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Ева держит «Генерального директора»; `evaCell` — стартовая клетка (шаг/телепорт делает тест). */
const buildState = ({ evaCell = 9 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', evaCell, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_07_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_07_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_07 «Генеральный директор по ничегонеделанию»', () => {
  it('описана правилом «во время битвы» с флагом шага', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['duringCombat']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 3,
      bonus: 2,
      quantity: 3,
      fighter: 'eva',
    });
    // «не перемещалась» — именно флаг шага, а не дальность или клетка
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { fighterIds: ['eva'], movedThisTurn: false },
      min: 1,
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_COMBAT',
      op: 'value',
      side: 'self',
      delta: 2,
    });
  });

  it('Ева не шагала: значение 3 + 2 = 5', () => {
    const after = battle(buildState());

    expect(fighterOf(after, '0', 'eva').movedThisTurn).toBeUndefined();
    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
  });

  it('Ева шагала в этот ход: карта остаётся 3', () => {
    const state = buildState();
    fighterOf(state, '0', 'eva').movedThisTurn = true;

    const after = battle(state);

    expect(after.lastCombat.attackValue).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
  });

  it('телепорт шагом не считается: перенос на 9 не снимает прибавку', () => {
    const state = buildState({ evaCell: 10 });

    // постановка без прохода: флаг «двигался» не ставится (правило владельца)
    SET_FIGHTER_CELL(state, { fighterId: 'eva', cellId: 9, teleport: true });
    expect(fighterOf(state, '0', 'eva').currentPosition).toBe(9);
    expect(fighterOf(state, '0', 'eva').movedThisTurn).toBeUndefined();

    const after = battle(state);

    expect(after.lastCombat.attackValue).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
  });

  it('обычный шаг ставит флаг: та же перестановка, но без телепорта, прибавки не даёт', () => {
    const state = buildState({ evaCell: 10 });

    SET_FIGHTER_CELL(state, { fighterId: 'eva', cellId: 9 });
    expect(fighterOf(state, '0', 'eva').movedThisTurn).toBe(true);

    const after = battle(state);

    expect(after.lastCombat.attackValue).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
  });
});
