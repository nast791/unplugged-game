/**
 * Карта eva_10 «Внезапный огурец» — гибрид 3/3.
 * ПОСЛЕ БИТВЫ: можно перенести Еву на любую свободную клетку её текущей области; если вражеский боец
 * из этой битвы ослеплён, ему дополнительно 2 урона.
 * Проверяем: окно клеток области, отказ («можете»), доплату за Ослепление и заморозку Евы. Окно
 * переноса держит очередь свойств, поэтому доплата приходит после ответа по переносу.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_10');

/**
 * Линия 8—9—10—11—12: область Евы — пустыня (8, 9 и 12). Вода 10 и лес 11 в неё не входят.
 * Бета стоит на 8 (её бьют), Гамма — в лесу на 11, чтобы не занимать область переноса.
 */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
    { id: 11, terrain: 'forest' },
    { id: 12, terrain: 'desert' },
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
    move: 2,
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

/** Ева держит «Внезапный огурец» и бьёт Бету; `frozen` — на Еве заморозка, `blinded` — на Бете. */
const buildState = ({ frozen = false, blinded = false } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_10_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, 13), unit('gamma', 11, 4, { type: 'assistant' })]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

  if (frozen) fighterOf(state, '0', 'eva').statuses = { frozen: { until: 'turnEnd' } };
  if (blinded) {
    fighterOf(state, '1', 'beta').statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };
  }
  return state;
};

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_10_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const pickCell = (state, cellId) =>
  runAction(state, { type: 'PICK', kind: 'cell', id: cellId, playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_10 «Внезапный огурец»', () => {
  it('описана переносом по области и доплатой за Ослепление', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'picked',
      'afterCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 3,
      bonus: 3,
      quantity: 2,
      fighter: 'eva',
    });
    // «можете» — окно необязательное, клетки только из текущей области Евы
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'cells',
      candidates: '$cells',
      required: false,
    });
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_FIGHTER_CELL',
      fighterId: 'eva',
      cellId: '$picked',
      teleport: true,
    });
    expect(card.rules[2].then[0]).toMatchObject({
      action: 'SET_HEALTH',
      fighterIds: '$foe',
      damage: 2,
    });
  });

  it('после боя предлагает свободные клетки области; выбранная переносит Еву', () => {
    const afterBattle = battle(buildState());

    expect(afterBattle.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(afterBattle, '1', 'beta').currentHp).toBe(10);
    // 8 занята Бетой, 9 — сама Ева, свободна только пустыня 12
    expect(afterBattle.targeting).toMatchObject({
      kind: 'cells',
      required: false,
      playerId: '0',
      moverFighterId: 'eva',
    });
    expect(afterBattle.targeting.candidates.map(entry => entry.cellId)).toEqual(['12']);

    const moved = pickCell(afterBattle, '12');

    expect(fighterOf(moved, '0', 'eva').currentPosition).toBe('12');
    // перенос — телепорт: флаг «двигался» не ставится, Бета остаётся на 8
    expect(fighterOf(moved, '0', 'eva').movedThisTurn).toBeUndefined();
    expect(fighterOf(moved, '1', 'beta').currentPosition).toBe(8);
    expect(moved.targeting).toBeFalsy();
  });

  it('«Можете»: отказ оставляет Еву на месте, бой закрывается', () => {
    const afterBattle = battle(buildState());

    const declined = runAction(afterBattle, { type: 'UI_OK', playerId: '0' });

    expect(fighterOf(declined, '0', 'eva').currentPosition).toBe(9);
    expect(declined.targeting).toBeFalsy();
    // выбор клетки закрыт, итог боя ждёт кнопки «Закрыть»
    expect(declined.awaitingBattleClose).toBeTruthy();
  });

  it('ослеплённый боец из этой битвы получает ещё 2 урона', () => {
    const afterBattle = battle(buildState({ blinded: true }));

    // окно переноса держит очередь свойств: до ответа урон за Ослепление не нанесён
    expect(fighterOf(afterBattle, '1', 'beta').currentHp).toBe(10);
    expect(afterBattle.targeting?.kind).toBe('cells');

    const declined = runAction(afterBattle, { type: 'UI_OK', playerId: '0' });

    // 3 от боя и 2 от свойства — Ева отказалась от переноса, но доплата всё равно идёт
    expect(fighterOf(declined, '1', 'beta').currentHp).toBe(8);
  });

  it('Ева заморожена: перенос не предлагается, хотя клетки области есть', () => {
    const afterBattle = battle(buildState({ frozen: true }));

    expect(afterBattle.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(afterBattle, '0', 'eva').currentPosition).toBe(9);
    // `FIGHTERS { frozen: false }` не сошёлся — окна нет, Ева остаётся на месте
    expect(afterBattle.targeting).toBeFalsy();
  });
});
