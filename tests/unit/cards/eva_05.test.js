/**
 * Карта eva_05 «Подушка безопасности» — защита 3/3.
 * МГНОВЕННО: если Еву атакует боец с дальней дистанции, значение карты оппонента становится 0.
 * Проверяем: удар с двух шагов обнуляется, удар вплотную — нет; дальник, подошедший вплотную, свойство
 * не пробивает, потому что «дистанция» здесь — клетка, а не attackRange атакующего.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_05');

/** Линия 8—9—10—11—12: 8 и 9 — пустыня (область Евы), дальше вода, лес и снова пустыня. */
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

const betaAttack = value => ({
  id: 'beta_atk',
  instanceId: 'beta_atk_1',
  type: 'attack',
  value,
  bonus: 1,
  fighter: 'beta',
});

/**
 * Ход Беты: она бьёт Еву картой на 5, Ева защищается «Подушкой безопасности».
 * `betaCell` и `betaRange` задают дистанцию удара: 8 — вплотную, 11 — два шага.
 */
const buildState = ({ betaCell = 11, betaRange = 2, attackValue = 5 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_05_1' }],
      ),
      slot(
        '1',
        'Бета',
        2,
        [unit('beta', betaCell, 13, { attackRange: betaRange })],
        [betaAttack(attackValue)],
      ),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });

  return runAction(opened, { type: 'PICK', kind: 'card', id: 'eva_05_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_05 «Подушка безопасности»', () => {
  it('описана правилом «мгновенно»: дальняя атака обнуляется', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['immediately']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'defense',
      value: 3,
      bonus: 3,
      quantity: 3,
      fighter: 'eva',
    });
    // дальность — это расстояние между клетками, а не attackRange атакующего
    expect(card.rules[0].when[1]).toMatchObject({
      fact: 'FIGHTERS',
      params: { fighterIds: '$foe', withinOf: 'eva', within: 1 },
      max: 0,
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_COMBAT',
      op: 'value',
      side: 'opponent',
      to: 0,
    });
  });

  it('удар с двух шагов: карта оппонента становится 0, Ева не получает урона', () => {
    const after = battle(buildState());

    expect(after.lastCombat.attackValue).toBe(0);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(9);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_05']);
  });

  it('удар вплотную: свойства нет, Ева получает 5 − 3 = 2 урона', () => {
    const after = battle(buildState({ betaCell: 8, betaRange: 1 }));

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(after.lastCombat.winner).toBe('attacker');
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(7);
  });

  it('дальник, подошедший вплотную, свойство не пробивает: решает клетка, а не дальность', () => {
    const after = battle(buildState({ betaCell: 8, betaRange: 3 }));

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(7);
  });
});
