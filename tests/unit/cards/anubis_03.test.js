import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Печать Маат» (anubis_03) — атака 4 с меткой весов `scales`.
 * МГНОВЕННО: рука оппонента от 4 карт — он сбрасывает 1 случайную (суд над излишком).
 * ПОСЛЕ БИТВЫ две ветки весов, пока пелена (`ITEMS { group: 'shroud', state: 'active' }`) активна:
 * Помилование (усиление чужой карты не больше нашего) — берём 1 карту;
 * Наказание (строго больше нашего) — оппонент сбрасывает ещё 1 случайную.
 * Тест проверяет порог руки, обе ветки весов и то, что без пелены весы молчат.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_03');

/** Линия 1—2—3—4: весь лёд — земля в суде не участвует. */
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

/** Пелена: одна копия предмета с нужным состоянием. */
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

const betaDefense = (id, bonus = 1, value = 3) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus,
  fighter: 'beta',
});

/** Анубис на 2 с «Печатью Маат», Бета на 3 с рукой `foeHand`; пелена — `shroudState`. */
const buildState = ({ foeHand = [], shroudState = 'inactive', deck = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 })],
        [{ ...card, instanceId: 'anubis_03_1' }],
        { items: [shroud(shroudState)], deck },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Печатью Маат»; `defense` — карта Беты в защиту, без неё защита 0. */
const battle = (state, defense = null) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_03_1',
    playerId: '0',
  });
  return defense == null
    ? runAction(opened, { type: 'UI_OK', playerId: '1' })
    : runAction(opened, { type: 'PICK', kind: 'card', id: defense, playerId: '1' });
};

const ids = (list, key = 'id') => list.map(entry => entry[key]);

describe('карта anubis_03 «Печать Маат»', () => {
  it('описана правилами: суд над рукой и две ветки весов', () => {
    expect(card).toMatchObject({
      id: 'anubis_03',
      type: 'attack',
      value: 4,
      bonus: 2,
      quantity: 2,
      fighter: 'anubis',
      tags: ['scales'],
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'immediately',
      'afterCombat',
      'afterCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // МГНОВЕННО: «в руке оппонента 4 карты или больше»
    expect(card.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
      { fact: 'HAND', params: { of: '$enemy', min: 4 } },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_CARDS', of: '$enemy', op: 'discard', random: true, count: 1 },
    ]);
    // обе ветки весов: не больше нашего — помилование, строго больше — наказание
    expect(card.rules[1].when[2]).toEqual({
      fact: 'COMBAT',
      params: { bonus: 'opponent', max: '$mine' },
    });
    expect(card.rules[2].when[2]).toEqual({
      fact: 'COMBAT',
      params: { bonus: 'opponent', over: '$mine' },
    });
  });

  it('порог руки: 4 карты — сброс одной случайной, 3 карты — суда нет', () => {
    const four = battle(
      buildState({
        foeHand: [betaDefense('bd1'), betaDefense('bd2'), betaDefense('bd3'), betaDefense('bd4')],
      }),
    );
    expect(ids(hand(player(four, '1')))).toHaveLength(3);
    expect(ids(discard(player(four, '1')))).toHaveLength(1);

    const three = battle(
      buildState({ foeHand: [betaDefense('bd1'), betaDefense('bd2'), betaDefense('bd3')] }),
    );
    expect(ids(hand(player(three, '1')))).toHaveLength(3);
    expect(ids(discard(player(three, '1')))).toEqual([]);
  });

  it('помилование: чужое усиление не больше нашего — берём 1 карту', () => {
    // защита Беты bonus 1 не больше нашего 2 — весы милуют
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 1)],
      deck: [{ id: 'deck_top', title: 'Top', bonus: 1 }],
    });
    const after = battle(state, 'bdef_1');

    expect(ids(hand(player(after, '0')))).toEqual(['deck_top']);
    // 4 картой против 3 защиты — 1 урон
    expect(after.lastCombat.combatDamage).toBe(1);
    const steps = after.lastCombat.effects.filter(
      step => step.side === 'attacker' && step.moment === 'afterCombat',
    );
    expect(steps.map(step => step.text)).toEqual([
      'Помилование: возьмите 1 карту.',
      'Наказание: оппонент сбрасывает ещё 1 случайную карту.',
    ]);
    expect(steps.map(step => step.status)).toEqual(['applied', 'skipped']);
  });

  it('наказание: чужое усиление строго больше — враг сбрасывает ещё одну карту', () => {
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 3), betaDefense('spare', 1)],
      deck: [{ id: 'deck_top', title: 'Top', bonus: 1 }],
    });
    const after = battle(state, 'bdef_1');

    // сыгранная защита ушла в сброс боя, вторая карта — сброс суда
    expect(ids(hand(player(after, '1')))).toEqual([]);
    expect(ids(discard(player(after, '1'))).sort()).toEqual(['bdef', 'spare']);
    // помилование не сработало: карта из колоды не взята
    expect(ids(hand(player(after, '0')))).toEqual([]);
    const steps = after.lastCombat.effects.filter(
      step => step.side === 'attacker' && step.moment === 'afterCombat',
    );
    expect(steps.map(step => step.status)).toEqual(['skipped', 'applied']);
  });

  it('пелена не активна — весов нет: ни карты, ни сброса', () => {
    const state = buildState({
      shroudState: 'inactive',
      foeHand: [betaDefense('bdef', 3), betaDefense('spare', 1)],
      deck: [{ id: 'deck_top', title: 'Top', bonus: 1 }],
    });
    const after = battle(state, 'bdef_1');

    expect(ids(hand(player(after, '0')))).toEqual([]);
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
    const steps = after.lastCombat.effects.filter(
      step => step.side === 'attacker' && step.moment === 'afterCombat',
    );
    expect(steps.map(step => step.status)).toEqual(['skipped', 'skipped']);
  });
});
