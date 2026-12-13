import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Чёрное зеркало» (anubis_04) — защита с меткой весов `scales`.
 * ВО ВРЕМЯ БИТВЫ значение карты становится равным усилению карты, которой напали, +1.
 * Пока пелена активна, работают весы: при чужом усилении не больше нашего — помилование
 * (ПОСЛЕ БИТВЫ берём 2 карты), при строго большем — наказание (ВО ВРЕМЯ БИТВЫ значение ещё +2).
 * Тест проверяет копирование чужого усиления, обе ветки весов и то, что без пелены ветки молчат.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_04');

/** Линия 1—2—3—4: весь лёд. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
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

const shroud = state => ({ id: 'shroud', group: 'shroud', name: 'Пелена', count: 1, state });

const slot = (id, name, order, fighters, handCards = [], extra = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(extra.deck ?? []),
  hand: zone(handCards),
  discard: zone(extra.discard ?? []),
  fighters,
  ...(extra.items ? { items: extra.items } : {}),
});

/** Атака Беты: число 6 и усиление `bonus` — от него зеркало и берёт значение. */
const betaAttack = bonus => ({
  id: 'batk',
  instanceId: 'batk_1',
  title: 'batk',
  type: 'attack',
  value: 6,
  bonus,
  fighter: 'beta',
});

/**
 * Бета (игрок 1) атакует Анубиса (игрок 0), у Анубиса в руке «Чёрное зеркало».
 * Амат не выставлена: у Беты должна быть ровно одна цель, иначе бой встанет на выбор цели.
 */
const buildState = ({ attackBonus = 2, shroudState = 'inactive', deck = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15)],
        [{ ...card, instanceId: 'anubis_04_1' }],
        { items: [shroud(shroudState)], deck },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], [betaAttack(attackBonus)]),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Бета объявляет атаку, Анубис защищается «Чёрным зеркалом». */
const battle = state => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'batk_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'anubis_04_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_04 «Чёрное зеркало»', () => {
  it('описана правилами: копия чужого усиления +1 и две ветки весов', () => {
    expect(card).toMatchObject({
      id: 'anubis_04',
      type: 'defense',
      value: 0,
      bonus: 2,
      quantity: 3,
      fighter: 'anubis',
      tags: ['scales'],
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'duringCombat',
      'afterCombat',
      'duringCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // копия чужого усиления — отдельным шагом, прибавка «+1» — следующим: delta и to несовместимы
    expect(card.rules[0].then).toEqual([
      { action: 'SET_COMBAT', op: 'value', side: 'self', to: '$bonus' },
      { action: 'SET_COMBAT', op: 'value', side: 'self', delta: 1 },
    ]);
    expect(card.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { bonus: 'opponent' }, var: 'bonus' },
    ]);
    expect(card.rules[1].then).toEqual([{ action: 'SET_CARDS', op: 'draw', count: 2 }]);
  });

  it('значение защиты — усиление атаки плюс 1; без усиления остаётся ровно 1', () => {
    const copied = battle(buildState({ attackBonus: 2 }));
    expect(copied.lastCombat.attackValue).toBe(6);
    expect(copied.lastCombat.defenseValue).toBe(3);
    expect(copied.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(copied, '0', 'anubis').currentHp).toBe(12);

    const bare = battle(buildState({ attackBonus: 0 }));
    expect(bare.lastCombat.defenseValue).toBe(1);
    expect(bare.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(bare, '0', 'anubis').currentHp).toBe(10);
  });

  it('наказание: чужое усиление 3 больше нашего 2 — зеркало укрепляется на +2', () => {
    const after = battle(buildState({ attackBonus: 3, shroudState: 'active' }));

    // копия 3, +1 из текста, +2 за грех нападающего: удар 6 погашен целиком
    expect(after.lastCombat.defenseValue).toBe(6);
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    expect(fighterOf(after, '0', 'anubis').currentHp).toBe(15);
  });

  it('помилование: чужое усиление 1 не больше нашего — берём 2 карты', () => {
    const state = buildState({
      attackBonus: 1,
      shroudState: 'active',
      deck: [
        { id: 'deck_low', title: 'Low', bonus: 1 },
        { id: 'deck_top', title: 'Top', bonus: 1 },
      ],
    });
    const after = battle(state);

    // копия 1 плюс 1 из текста: 6 − 2 = 4 урона, зато помилование приносит две карты
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(fighterOf(after, '0', 'anubis').currentHp).toBe(11);
    expect(hand(player(after, '0')).map(entry => entry.id).sort()).toEqual([
      'deck_low',
      'deck_top',
    ]);
  });

  it('пелена не активна — «+2» не прибавляется, весы молчат', () => {
    const after = battle(buildState({ attackBonus: 3, shroudState: 'inactive' }));

    // без наказания: копия 3 + 1 = 4, урона 2
    expect(after.lastCombat.defenseValue).toBe(4);
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(hand(player(after, '0'))).toEqual([]);
  });
});
