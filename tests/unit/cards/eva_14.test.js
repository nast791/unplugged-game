/**
 * Карта eva_14 «Бригадир песчаного карьера» — гибрид 3/2.
 * МГНОВЕННО: удалите все отрицательные статусы со своего бойца. ПОСЛЕ БИТВЫ: можете поменяться местами
 * с бойцом противника из этой битвы.
 * Проверяем: снятие статусов (в том числе уже удешевившего защиту Ослепления), обмен местами, отказ
 * и заморозку бойца противника.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_14');

/** Линия 8—9—10: Ева на 9, Бета — на 8 (её бьют) или на 10 (бьёт сама). */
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

/** Ход Евы: она бьёт Бету на 8 «Бригадиром». */
const attackState = ({ betaFrozen = false } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_14_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

  if (betaFrozen) fighterOf(state, '1', 'beta').statuses = { frozen: { until: 'turnEnd' } };
  return state;
};

/** Ход Беты: она бьёт Еву картой на 5, Ева отвечает «Бригадиром» в защиту. */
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
        [{ ...card, instanceId: 'eva_14_1' }],
      ),
      slot(
        '1',
        'Бета',
        2,
        [unit('beta', 10, 13)],
        [
          {
            id: 'beta_atk',
            instanceId: 'beta_atk_1',
            type: 'attack',
            value: 5,
            bonus: 1,
            fighter: 'beta',
          },
        ],
      ),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const attack = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_14_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const defend = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });

  return runAction(opened, { type: 'PICK', kind: 'card', id: 'eva_14_1', playerId: '0' });
};

const pickFighter = (state, fighterId) =>
  runAction(state, { type: 'PICK', kind: 'fighter', id: fighterId, playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_14 «Бригадир песчаного карьера»', () => {
  it('описана снятием отрицательных статусов и необязательным обменом местами', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'immediately',
      'afterCombat',
      'picked',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 3,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // «своего бойца» — только Ева, и статусы снимаются без условий
    expect(card.rules[0].when).toBeUndefined();
    expect(card.rules[0].then).toEqual([
      { action: 'CLEAR_STATUSES', fighterIds: ['eva'] },
    ]);
    // обмен — необязательное окно по бойцу противника из этой битвы
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'fighters',
      candidates: '$target',
      count: 1,
      required: false,
    });
    expect(card.rules[2].then).toEqual([
      { action: 'SWAP_FIGHTERS', a: 'eva', b: '$picked' },
    ]);
  });

  it('«мгновенно» снимает с Евы заморозку и Ослепление, положительный статус остаётся', () => {
    const state = defendState();
    const evaFighter = fighterOf(state, '0', 'eva');
    // `blessing` в реестре статусов нет: неизвестный тон не отрицательный, снятие его не касается
    evaFighter.statuses = {
      frozen: { until: 'turnEnd' },
      blinded: { until: 'sourceTurnEnd', by: '1', atTurn: 1 },
      blessing: { until: 'turnEnd' },
    };
    // прямое поле старого вида живёт отдельно от `statuses` и тоже снимается
    evaFighter.frozen = true;

    const after = defend(state);

    // Ослепление уже успело удешевить защиту: 3 − 1 = 2, урон 5 − 2 = 3
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(6);
    expect(fighterOf(after, '0', 'eva').statuses).toEqual({
      blessing: { until: 'turnEnd' },
    });
    expect(fighterOf(after, '0', 'eva').frozen).toBeUndefined();
    // статусы сняты до окна «после битвы»: обмен Еве снова доступен
    expect(after.targeting).toMatchObject({ kind: 'fighters', required: false });
    expect(after.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta']);
  });

  it('обмен местами с бойцом противника из этой битвы', () => {
    const afterBattle = attack(attackState());

    expect(afterBattle.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(afterBattle, '1', 'beta').currentHp).toBe(10);
    expect(afterBattle.targeting).toMatchObject({ kind: 'fighters', required: false });
    expect(afterBattle.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta']);

    const swapped = pickFighter(afterBattle, 'beta');

    // обмен идёт телепортом и переносит сами клетки: Ева встаёт на 8, Бета — на 9
    expect(fighterOf(swapped, '0', 'eva').currentPosition).toBe(8);
    expect(fighterOf(swapped, '1', 'beta').currentPosition).toBe(9);
    expect(swapped.targeting).toBeFalsy();
  });

  it('«Можете»: отказ от обмена оставляет всех на своих клетках', () => {
    const afterBattle = attack(attackState());

    const declined = runAction(afterBattle, { type: 'UI_OK', playerId: '0' });

    expect(fighterOf(declined, '0', 'eva').currentPosition).toBe(9);
    expect(fighterOf(declined, '1', 'beta').currentPosition).toBe(8);
    expect(declined.targeting).toBeFalsy();
    expect(declined.awaitingBattleClose).toBeTruthy();
    expect(discard(player(declined, '0')).map(entry => entry.id)).toEqual(['eva_14']);
  });

  it('замороженного бойца противника не меняет: обмен — телепорт', () => {
    const afterBattle = attack(attackState({ betaFrozen: true }));

    expect(fighterOf(afterBattle, '0', 'eva').currentPosition).toBe(9);
    expect(fighterOf(afterBattle, '1', 'beta').currentPosition).toBe(8);
    // условие «боец противника не заморожен» не сошлось — окна нет
    expect(afterBattle.targeting).toBeFalsy();
    expect(afterBattle.lastCombat.combatDamage).toBe(3);
  });
});
