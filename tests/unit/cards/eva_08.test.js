/**
 * Карта eva_08 «Жидкий кот» — гибрид 3/3.
 * МГНОВЕННО: отмените все свойства карты оппонента (условия нет, отмена безусловная).
 * Проверяем: отменённая атака бьёт своим значением, отменённая защита остаётся базовой; карта
 * противника без свойств отмене не мешает.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_08');

/** Линия 8—9—10: Ева на 9, Бета — на 10 (бьёт) или на 8 (её бьют). */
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

/** Атака Беты со свойством: без отмены она подняла бы число до 10. */
const betaAttackWithRule = () => ({
  id: 'beta_atk',
  instanceId: 'beta_atk_1',
  type: 'attack',
  value: 4,
  bonus: 1,
  fighter: 'beta',
  rules: [
    {
      moment: 'duringCombat',
      text: 'Значение карты становится 10.',
      then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 10 }],
    },
  ],
});

/** Защита Беты со свойством: без отмены она подняла бы защиту до 8. */
const betaDefenseWithRule = () => ({
  id: 'beta_def',
  instanceId: 'beta_def_1',
  type: 'defense',
  value: 1,
  bonus: 1,
  fighter: 'beta',
  rules: [
    {
      moment: 'duringCombat',
      text: 'Значение карты становится 8.',
      then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 8 }],
    },
  ],
});

/** Бета бьёт Еву, Ева отвечает «Жидким котом» в защиту. */
const defendState = () =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_08_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 10, 13)], [betaAttackWithRule()]),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Ева атакует «Жидким котом»; Бета защищается картой со свойством (или пасует, если карт нет). */
const attackState = ({ withDefense = true } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_08_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, 13)], withDefense ? [betaDefenseWithRule()] : []),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const defend = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });

  return runAction(opened, { type: 'PICK', kind: 'card', id: 'eva_08_1', playerId: '0' });
};

const attack = (state, { withDefense = true } = {}) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_08_1',
    playerId: '0',
  });

  if (!withDefense) return runAction(opened, { type: 'UI_OK', playerId: '1' });

  return runAction(opened, { type: 'PICK', kind: 'card', id: 'beta_def_1', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

/** Статусы шагов чужой карты в очереди боя: отменённые помечены `cancelled`. */
const foeSteps = (state, cardId) =>
  (state.lastCombat?.effects ?? [])
    .filter(entry => entry.cardId === cardId)
    .map(entry => [entry.moment, entry.status]);

describe('карта eva_08 «Жидкий кот»', () => {
  it('описана безусловной отменой свойств карты оппонента', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['immediately']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 3,
      bonus: 3,
      quantity: 2,
      fighter: 'eva',
    });
    // условия нет: отмена безусловная
    expect(card.rules[0].when).toBeUndefined();
    expect(card.rules[0].then).toEqual([
      { action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' },
    ]);
  });

  it('атака оппонента отменена: карта бьёт своим значением 4, урон только 1', () => {
    const after = defend(defendState());

    // без отмены «во время битвы» подняло бы атаку до 10
    expect(after.lastCombat.attackValue).toBe(4);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(8);
    expect(foeSteps(after, 'beta_atk_1')).toEqual([['duringCombat', 'cancelled']]);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_08']);
  });

  it('отмена эффектов считается в личных счётчиках отменившего', () => {
    const after = defend(defendState());

    expect(player(after, '0').stats.effectsCancelled).toBe(1);
    expect(player(after, '0').stats.cardsCancelled).toBe(1);
    expect(player(after, '1').stats.effectsCancelled ?? 0).toBe(0);
  });

  it('отменено и свойство защиты оппонента: 3 против 1, Бета теряет 2', () => {
    const after = attack(attackState());

    // без отмены защита поднялась бы до 8 и урона не было бы вовсе
    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.defenseValue).toBe(1);
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
    expect(foeSteps(after, 'beta_def_1')).toEqual([['duringCombat', 'cancelled']]);
  });

  it('у карты оппонента свойств нет: отмена ничего не ломает, бой идёт по числам', () => {
    const after = attack(attackState({ withDefense: false }), { withDefense: false });

    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.defenseValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
  });
});
