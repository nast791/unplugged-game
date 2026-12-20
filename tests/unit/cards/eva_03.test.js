/**
 * Карта eva_03 «Шерсть в твоём стакане» — атака 4/1.
 * ПОСЛЕ БИТВЫ: Ослепление бойца противника из этой битвы; если это было первое действие Евы в этом ходу,
 * следующая атака Евы в этом ходу получает +2 к значению.
 * Проверяем: первое и второе действие, смерть бойца противника и расход бонуса следующей атакой.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_03');

/** Линия 8—9—10—11—12: 8 и 9 — пустыня, дальше вода, лес и снова пустыня. */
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

const secondAttack = () => ({
  id: 'eva_second',
  instanceId: 'eva_second_1',
  title: 'Вторая атака',
  type: 'attack',
  value: 4,
  bonus: 1,
  fighter: 'eva',
});

const slot = (id, name, order, fighters, handCards = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(handCards),
  discard: zone([]),
  fighters,
});

/**
 * Ева держит «Шерсть» и (по умолчанию) вторую атаку, бьёт Бету вплотную.
 * `actionsLeft` — остаток хода: 2 — первое действие, 1 — второе.
 */
const effectCard = () => ({
  ...evaCards.find(entry => entry.id === 'eva_13'),
  instanceId: 'eva_13_1',
});

const buildState = ({
  betaHp = 30,
  actionsLeft = 2,
  actionsTotal = 2,
  withSecond = true,
  withEffect = false,
} = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [
          { ...card, instanceId: 'eva_03_1' },
          ...(withSecond ? [secondAttack()] : []),
          ...(withEffect ? [effectCard()] : []),
        ],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, betaHp)], []),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft, actionsTotal },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_03_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const closeBattle = state =>
  runAction(state, { type: 'UI_CLOSE_BATTLE', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

/** Шаги очереди боя, которые принадлежат этой карте в моменте «после битвы». */
const afterCombatSteps = state =>
  (state.lastCombat?.effects ?? []).filter(
    entry => entry.cardId === 'eva_03_1' && entry.moment === 'afterCombat',
  );

describe('карта eva_03 «Шерсть в твоём стакане»', () => {
  it('описана Ослеплением и бонусом следующей атаки', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'afterCombat']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'attack',
      value: 4,
      bonus: 1,
      quantity: 3,
      fighter: 'eva',
    });
    // Ослепление на цель боя, а не на кого-то ещё
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'COMBAT',
      params: { select: 'opponent' },
      var: 'foe',
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_STATUS',
      fighterIds: '$foe',
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });
    // бонус — только в первое действие и ждёт следующую атаку
    expect(card.rules[1].when).toEqual([{ fact: 'AP', params: { action: 1 } }]);
    expect(card.rules[1].then).toEqual([
      { action: 'SET_TURN_BONUS', key: 'attack', delta: 2 },
    ]);
    expect(card.text).not.toContain('сбрасывает');
  });

  it('первым действием: Ослепление цели и +2 к следующей атаке', () => {
    const after = battle(buildState({ actionsLeft: 2 }));

    expect(after.lastCombat.attackValue).toBe(4);
    // сама «Шерсть» бонус только выдаёт: к её битве он не применялся
    expect(after.lastCombat.turnAttackBonus).toBe(0);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(26);
    expect(fighterOf(after, '1', 'beta').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    expect(after.turn.bonus.attack).toBe(2);
    expect(hand(player(after, '1'))).toHaveLength(0);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'applied']);
  });

  it('вторым действием хода: Ослепление есть, бонуса нет', () => {
    const after = battle(buildState({ actionsLeft: 1 }));

    expect(fighterOf(after, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(after.turn.bonus.attack).toBe(0);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'skipped']);
  });

  it('боец противника погиб в битве: слепить некого, но бонус за первое действие остаётся', () => {
    const after = battle(buildState({ betaHp: 4, withSecond: false }));

    // урон 4 убил Бету: она ушла в lost, а Ослепление накладывать не на кого
    expect(player(after, '1').fighters).toHaveLength(0);
    expect(player(after, '1').lost.map(entry => entry.id)).toContain('beta');
    expect(after.turn.bonus.attack).toBe(2);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['skipped', 'applied']);
    expect(after.hook).toBe('gameEnd');
  });

  it('бонус ждёт следующую атаку и после эффекта в том же ходу', () => {
    const first = closeBattle(
      battle(buildState({ actionsLeft: 3, actionsTotal: 3, withEffect: true })),
    );
    expect(first.turn.bonus.attack).toBe(2);

    const afterEffect = runAction(first, {
      type: 'PICK',
      kind: 'card',
      id: 'eva_13_1',
      playerId: '0',
    });
    expect(afterEffect.turn.bonus.attack).toBe(2);
    expect(fighterOf(afterEffect, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');

    const opened = runAction(afterEffect, {
      type: 'PICK',
      kind: 'card',
      id: 'eva_second_1',
      playerId: '0',
    });
    const second = runAction(opened, { type: 'UI_OK', playerId: '1' });

    expect(second.lastCombat.attackValue).toBe(6);
    expect(second.turn.bonus.attack).toBe(0);
  });

  it('следующая атака в том же ходу получает +2 и тратит бонус один раз', () => {
    const first = closeBattle(battle(buildState({ actionsLeft: 2 })));
    expect(first.turn.bonus.attack).toBe(2);

    const opened = runAction(first, {
      type: 'PICK',
      kind: 'card',
      id: 'eva_second_1',
      playerId: '0',
    });
    const second = runAction(opened, { type: 'UI_OK', playerId: '1' });

    expect(second.lastCombat.attackValue).toBe(6);
    expect(second.lastCombat.turnAttackBonus).toBe(2);
    expect(second.lastCombat.combatDamage).toBe(6);
    expect(second.turn.bonus.attack).toBe(0);
    expect(fighterOf(second, '1', 'beta').currentHp).toBe(20);
  });
});
