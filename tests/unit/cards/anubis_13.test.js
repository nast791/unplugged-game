import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Амат ждёт» (anubis_13) — атака Амат 4 с меткой весов `scales`.
 * ПОСЛЕ БИТВЫ при победе оппонент сбрасывает 1 случайную карту (победа зверя стоит врагу карты).
 * Пока пелена активна: помилование (чужое усиление не больше нашего) лечит на 2 Анубиса или Амат —
 * выбор делает игрок; наказание (строго больше) бьёт героя оппонента на 3.
 * Тест проверяет сброс за победу, отсутствие сброса при поражении, лечение по выбору и удар наказания.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_13');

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

const betaDefense = (id, bonus = 1, value = 2) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus,
  fighter: 'beta',
});

/** Амат на 2 бьёт Бету на 3; Анубис стоит на 4, чтобы окно помилования было из кого выбирать. */
const buildState = ({ shroudState = 'inactive', foeHand = [], amatHp = 5 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [
          unit('anubis', 4, 15, { attackRange: 2 }),
          unit('amat', 2, amatHp, { type: 'assistant', group: 'amat', startHp: 8 }),
        ],
        [{ ...card, instanceId: 'anubis_13_1' }],
        { items: [shroud(shroudState)] },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Амат бьёт «Амат ждёт»; `defense` — карта Беты в защиту, без неё защита 0. */
const battle = (state, defense = null) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_13_1',
    playerId: '0',
  });
  return defense == null
    ? runAction(opened, { type: 'UI_OK', playerId: '1' })
    : runAction(opened, { type: 'PICK', kind: 'card', id: defense, playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const ids = (list, key = 'id') => list.map(entry => entry[key]);

describe('карта anubis_13 «Амат ждёт»', () => {
  it('описана правилами: сброс за победу, лечение и удар весов', () => {
    expect(card).toMatchObject({
      id: 'anubis_13',
      type: 'attack',
      value: 4,
      bonus: 3,
      quantity: 2,
      // карта Амат, но id — героя: у помощников своих префиксов нет
      fighter: 'amat',
      tags: ['scales'],
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'afterCombat',
      'picked',
      'afterCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { winner: 'self' } },
      { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_CARDS', of: '$enemy', op: 'discard', random: true, count: 1 },
    ]);
    // «помилование» лечит любого из двоих: окно обязательное
    expect(card.rules[1].when[3]).toEqual({
      fact: 'FIGHTERS',
      params: { fighterIds: ['anubis', 'amat'] },
      min: 1,
      var: 'targets',
    });
    expect(card.rules[2].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$picked', delta: 2 },
    ]);
    expect(card.rules[3].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$hero', delta: -3 },
    ]);
  });

  it('победа Амат: оппонент сбрасывает 1 случайную карту', () => {
    const after = battle(buildState({ foeHand: [betaDefense('spare1'), betaDefense('spare2')] }));

    expect(after.lastCombat.winner).toBe('attacker');
    expect(after.lastCombat.combatDamage).toBe(4);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(ids(hand(player(after, '1')))).toHaveLength(1);
    expect(ids(discard(player(after, '1')))).toHaveLength(1);
  });

  it('Амат проиграла бой: сброса за победу нет', () => {
    const after = battle(
      buildState({ foeHand: [betaDefense('bdef', 1, 6), betaDefense('spare')] }),
      'bdef_1',
    );

    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.combatDamage).toBe(0);
    // в руке осталась только ненужная карта: суд не сработал, пелена не активна
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
  });

  it('помилование: чужое усиление 2 не больше нашего 3 — лечим выбранного на 2', () => {
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 2), betaDefense('spare')],
    });
    const waiting = battle(state, 'bdef_1');

    expect(waiting.targeting).toMatchObject({ kind: 'fighters', count: 1, required: true });
    expect(waiting.targeting.candidates.map(entry => entry.fighterId).sort()).toEqual([
      'amat',
      'anubis',
    ]);

    const healed = runAction(waiting, {
      type: 'PICK',
      kind: 'fighter',
      id: 'amat',
      playerId: '0',
    });
    expect(fighterOf(healed, '0', 'amat').currentHp).toBe(7);
    // Анубис в это время цел: лечение — выбор игрока, а не «все свои»
    expect(fighterOf(healed, '0', 'anubis').currentHp).toBe(15);
  });

  it('наказание: чужое усиление 4 больше нашего 3 — герою оппонента 3 урона', () => {
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 4), betaDefense('spare')],
    });
    const after = battle(state, 'bdef_1');

    // 4 − 2 = 2 урона картой и 3 судом: 13 − 5 = 8
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
  });
});
