import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Амат ждёт» (anubis_13) — атака Амат 4 с меткой весов `scales`.
 * ПОСЛЕ БИТВЫ при победе Амат лечится на бонус карты оппонента (победа зверя забирает вес чужой карты).
 * Пока пелена активна: помилование (чужое усиление не больше нашего) уводит Амат на свободный песок;
 * наказание (строго больше) бьёт героя оппонента на 3.
 * Тест проверяет лечение за победу, отсутствие лечения при поражении, отход на песок и удар наказания.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_13');

/** Линия 1—2—3—4—5: песок на 1 и 5, лёд между ними. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4], terrain: 'desert' },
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
const buildState = ({ shroudState = 'inactive', foeHand = [], amatHp = 5, anubisCell = 4 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [
          unit('anubis', anubisCell, 15, { attackRange: 2 }),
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
  it('описана правилами: лечение за победу, отход на песок и удар весов', () => {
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
      { fact: 'COMBAT', params: { bonus: 'opponent', min: 1 }, var: 'bonus' },
      { fact: 'FIGHTERS', params: { fighterIds: ['amat'] }, min: 1 },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: ['amat'], delta: '$bonus' },
    ]);
    // «помилование» уводит Амат на свободный песок: окно клеток необязательное
    expect(card.rules[1].when).toEqual([
      { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
      { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
      { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
      { fact: 'FIGHTERS', params: { fighterIds: ['amat'], frozen: false }, min: 1 },
      { fact: 'CELLS', params: { terrain: 'desert', free: true, min: 1 }, var: 'cells' },
    ]);
    expect(card.rules[1].then).toEqual([
      {
        action: 'SET_TARGETING',
        op: 'open',
        kind: 'cells',
        candidates: '$cells',
        count: 1,
        required: false,
        manual: true,
        moverFighterId: 'amat',
      },
    ]);
    expect(card.rules[2].when).toEqual([{ fact: 'PICKED', var: 'picked' }]);
    expect(card.rules[2].then).toEqual([
      { action: 'SET_FIGHTER_CELL', fighterId: 'amat', cellId: '$picked', teleport: true },
    ]);
    expect(card.rules[3].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$hero', delta: -3 },
    ]);
  });

  it('победа Амат: лечится на бонус карты оппонента', () => {
    const after = battle(
      buildState({ amatHp: 5, foeHand: [betaDefense('bdef', 2), betaDefense('spare')] }),
      'bdef_1',
    );

    expect(after.lastCombat.winner).toBe('attacker');
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
    expect(fighterOf(after, '0', 'amat').currentHp).toBe(7);
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
  });

  it('Амат проиграла бой: лечения за поражение нет', () => {
    const after = battle(
      buildState({ amatHp: 5, foeHand: [betaDefense('bdef', 1, 6), betaDefense('spare')] }),
      'bdef_1',
    );

    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(fighterOf(after, '0', 'amat').currentHp).toBe(5);
    // в руке осталась только ненужная карта: суд не сработал, пелена не активна
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
  });

  it('помилование: чужое усиление 2 не больше нашего 3 — Амат уходит на свободный песок', () => {
    const state = buildState({
      shroudState: 'active',
      amatHp: 5,
      foeHand: [betaDefense('bdef', 2), betaDefense('spare')],
    });
    const waiting = battle(state, 'bdef_1');

    // базовое лечение за победу уже сработало до окна выбора клетки
    expect(fighterOf(waiting, '0', 'amat').currentHp).toBe(7);
    expect(waiting.targeting).toMatchObject({ kind: 'cells', count: 1, required: false });
    // кого ставят, движок сообщает доске: подсвечивается и фишка Амат
    expect(runUi(waiting, '0').moverFighterId).toBe('amat');
    expect(waiting.targeting.candidates.map(entry => String(entry.cellId)).sort()).toEqual([
      '1',
      '5',
    ]);
    expect(String(fighterOf(waiting, '0', 'amat').currentPosition)).toBe('2');

    const moved = runAction(waiting, {
      type: 'PICK',
      kind: 'cell',
      id: '5',
      playerId: '0',
    });
    expect(String(fighterOf(moved, '0', 'amat').currentPosition)).toBe('5');
    expect(fighterOf(moved, '0', 'amat').currentHp).toBe(7);
    // Анубис в это время цел: лечится только Амат, Анубис не участвует
    expect(fighterOf(moved, '0', 'anubis').currentHp).toBe(15);
  });

  it('помилование: свободный песок один — окно всё равно открыто, игрок решает сам', () => {
    // Анубис встал на песок 5: единственная свободная клетка пустыни — 1
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 2), betaDefense('spare')],
      anubisCell: 5,
    });
    const waiting = battle(state, 'bdef_1');

    expect(waiting.targeting).toMatchObject({
      kind: 'cells',
      count: 1,
      required: false,
      manual: true,
      moverFighterId: 'amat',
    });
    expect(waiting.targeting.candidates.map(entry => String(entry.cellId))).toEqual(['1']);
    expect(String(fighterOf(waiting, '0', 'amat').currentPosition)).toBe('2');

    const moved = runAction(waiting, {
      type: 'PICK',
      kind: 'cell',
      id: '1',
      playerId: '0',
    });
    expect(String(fighterOf(moved, '0', 'amat').currentPosition)).toBe('1');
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
