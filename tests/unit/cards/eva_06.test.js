/**
 * Карта eva_06 «Пузом кверху» — защита 2/2.
 * ПОСЛЕ БИТВЫ: закончите ход оппонента.
 * Проверяем: остаток действий активного игрока обнуляется, бой ждёт «Закрыть», после неё ход уходит
 * Еве; правило безусловное — срабатывает и тогда, когда защита выиграла бой.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_06');

/** Линия 8—9—10: Ева на 9, Бета на 10 бьёт вплотную. */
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

/** Ход Беты (у неё ещё два действия): она бьёт Еву картой на `attackValue`. */
const buildState = ({ attackValue = 5, betaCell = 10 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_06_1' }],
      ),
      slot(
        '1',
        'Бета',
        2,
        [unit('beta', betaCell, 13)],
        [
          {
            id: 'beta_atk',
            instanceId: 'beta_atk_1',
            type: 'attack',
            value: attackValue,
            bonus: 1,
            fighter: 'beta',
          },
        ],
      ),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });

  return runAction(opened, { type: 'PICK', kind: 'card', id: 'eva_06_1', playerId: '0' });
};

const closeBattle = state => runAction(state, { type: 'UI_CLOSE_BATTLE', playerId: '1' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_06 «Пузом кверху»', () => {
  it('описана безусловным правилом «после битвы»: остаток действий в ноль', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'defense',
      value: 2,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // «закончите ход оппонента» — без условий: карта защиты играется в его атаку
    expect(card.rules[0].when).toBeUndefined();
    expect(card.rules[0].then).toEqual([{ action: 'SET_ACTIONS', to: 0 }]);
  });

  it('защита 2 против атаки 5: Ева теряет 3, у Беты остаток действий 0', () => {
    const after = battle(buildState());

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(6);
    expect(after.turn.actionsLeft).toBe(0);
    // бой ещё ждёт кнопки «Закрыть»: действие не закончено, ход не передан
    expect(after.awaitingBattleClose).toMatchObject({
      attackerPlayerId: '1',
      defenderPlayerId: '0',
    });
    expect(after.turn.playerId).toBe('1');
  });

  it('«Закрыть» после боя передаёт ход Еве с полным запасом действий', () => {
    const after = closeBattle(battle(buildState()));

    expect(after.awaitingBattleClose).toBeUndefined();
    expect(after.turn.playerId).toBe('0');
    expect(after.turn.actionsLeft).toBe(2);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_06']);
    expect(discard(player(after, '1')).map(entry => entry.id)).toEqual(['beta_atk']);
  });

  it('защита не пробита (2 против 2): ход оппонента всё равно заканчивается', () => {
    const after = battle(buildState({ attackValue: 2 }));

    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(9);
    // правило безусловное: даже выигранная защита не оставляет Бете действий
    expect(after.turn.actionsLeft).toBe(0);
  });
});
