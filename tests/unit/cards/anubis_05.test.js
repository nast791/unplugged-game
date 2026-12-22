import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Врата Дуата» (anubis_05) — гибрид 3 с меткой весов `scales`.
 * ПОСЛЕ БИТВЫ при победе можно перенести бойца оппонента из этой битвы на свободную клетку пустыни
 * (`SET_FIGHTER_CELL` с `teleport`: постановка, а не шаг; окно необязательное).
 * МГНОВЕННО, пока пелена активна: помилование обнуляет значение карты оппонента, наказание отменяет
 * свойства его карты.
 * Тест проверяет перенос на песок (автовыбор и отказ), обнуление чужой карты и отмену её свойств.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_05');

/** Линия 1—2—3—4: 1—2 пустыня, 3—4 лёд. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'desert' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

/** Та же линия, но 4 — тоже пустыня: свободного песка два. */
const twoSandsMap = {
  id: 'two-sands',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'desert' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'desert' },
  ],
};

/** И ледяная линия: песка нет вовсе. */
const iceMap = {
  id: 'ice',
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

const betaDefense = (id, value, extra = {}) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus: 1,
  fighter: 'beta',
  ...extra,
});

/** Анубис на 2 с «Вратами Дуата», Бета на 3 (лёд); землю задаёт `map`. */
const buildState = ({ map = lineMap, shroudState = 'inactive', foeHand = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 })],
        [{ ...card, instanceId: 'anubis_05_1' }],
        { items: [shroud(shroudState)] },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Вратами Дуата»; `defense` — карта Беты в защиту, без неё защита 0. */
const battle = (state, defense = null) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_05_1',
    playerId: '0',
  });
  return defense == null
    ? runAction(opened, { type: 'UI_OK', playerId: '1' })
    : runAction(opened, { type: 'PICK', kind: 'card', id: defense, playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_05 «Врата Дуата»', () => {
  it('описана правилами: перенос после победы — постановка без прохода', () => {
    expect(card).toMatchObject({
      id: 'anubis_05',
      type: 'hybrid',
      value: 3,
      bonus: 2,
      quantity: 2,
      fighter: 'anubis',
      tags: ['scales'],
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'picked',
      'immediately',
      'immediately',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // «можете поместить»: окно необязательное и решает игрок даже при одном свободном песке
    expect(card.rules[0].then).toEqual([
      {
        action: 'SET_TARGETING',
        op: 'open',
        kind: 'cells',
        candidates: '$cells',
        count: 1,
        required: false,
        manual: true,
        moverFighterId: '$foe',
      },
    ]);
    expect(card.rules[1].then).toEqual([
      { action: 'SET_FIGHTER_CELL', fighterId: '$foe', cellId: '$picked', teleport: true },
    ]);
  });

  it('победа и единственный свободный песок: окно открыто, игрок сам решает', () => {
    const after = battle(buildState());

    expect(after.lastCombat.winner).toBe('attacker');
    // свободный песок на линии один (1), но «можете» — решает игрок, а не движок
    expect(after.targeting).toMatchObject({
      kind: 'cells',
      count: 1,
      required: false,
      manual: true,
      moverFighterId: 'beta',
    });
    expect(after.targeting.candidates.map(entry => String(entry.cellId))).toEqual(['1']);
    expect(String(fighterOf(after, '1', 'beta').currentPosition)).toBe('3');

    const declined = runAction(after, { type: 'UI_OK', playerId: '0' });
    expect(declined.targeting ?? null).toBeNull();
    expect(String(fighterOf(declined, '1', 'beta').currentPosition)).toBe('3');
    expect(discard(player(declined, '0')).map(entry => entry.id)).toEqual(['anubis_05']);
    // окно закрыто — подсветки бойца и клеток нет
    expect(runUi(declined, '0').moverFighterId).toBeNull();
    expect(runUi(declined, '0').highlightedCellIds).toEqual([]);

    const moved = runAction(after, { type: 'PICK', kind: 'cell', id: '1', playerId: '0' });
    expect(String(fighterOf(moved, '1', 'beta').currentPosition)).toBe('1');
    // перенос, а не шаг: «двигался в этом ходу» у чужого бойца не появляется
    expect(fighterOf(moved, '1', 'beta').movedThisTurn ?? false).toBe(false);
  });

  it('песка два — окно необязательное, от переноса можно отказаться', () => {
    const after = battle(buildState({ map: twoSandsMap }));

    expect(after.targeting).toMatchObject({ kind: 'cells', count: 1, required: false });
    expect(after.targeting.candidates.map(entry => String(entry.cellId)).sort()).toEqual([
      '1',
      '4',
    ]);
    expect(runUi(after, '0').controls.ok).toMatchObject({
      visible: true,
      enabled: true,
      label: 'Закончить эффект',
    });

    const declined = runAction(after, { type: 'UI_OK', playerId: '0' });
    expect(declined.targeting ?? null).toBeNull();
    expect(String(fighterOf(declined, '1', 'beta').currentPosition)).toBe('3');
  });

  it('помилование: значение карты оппонента становится 0 — защита не спасает', () => {
    const state = buildState({
      map: iceMap,
      shroudState: 'active',
      // усиление защиты 1 не больше нашего 2 — весы милуют и обнуляют чужое значение
      foeHand: [betaDefense('bdef', 6)],
    });
    const after = battle(state, 'bdef_1');

    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.defenseValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(after.lastCombat.winner).toBe('attacker');
  });

  it('наказание: свойства карты оппонента не действуют, числа остаются', () => {
    const state = buildState({
      map: iceMap,
      shroudState: 'active',
      foeHand: [
        betaDefense('bdef', 3, {
          bonus: 3,
          rules: [
            {
              moment: 'duringCombat',
              text: 'Защита +2',
              when: [],
              then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
            },
          ],
        }),
      ],
    });
    const after = battle(state, 'bdef_1');

    // отменяются тексты, а не число: базовая защита 3 осталась, прибавки +2 нет
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    const cancelled = after.lastCombat.effects.filter(step => step.side === 'defender');
    expect(cancelled.map(step => step.status)).toEqual(['cancelled']);
  });
});
