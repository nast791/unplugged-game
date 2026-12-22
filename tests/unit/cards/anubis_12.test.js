import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Путь на закат» (anubis_12) — карта эффекта: поставить Анубиса на свободную клетку пустыни
 * и восстановить ему 1 здоровье. Постановка без прохода (`teleport`), поэтому покой хода не ломается;
 * замороженному перенос закрыт, без свободного песка свойства нет.
 * Тест проверяет окно по свободным клеткам песка, автовыбор единственной клетки, лечение, отсутствие
 * флага шага и недоступность карты без песка и под заморозкой.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_12');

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

/** 1, 2 и 4 — пустыня: свободного песка на карте два. */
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

/** Анубис на `heroCell` (по умолчанию 2) с «Путём на закат» в руке, Бета на `foeCell`. */
const buildState = ({
  map = lineMap,
  heroCell = 2,
  foeCell = 4,
  heroHp = 10,
  frozen = false,
} = {}) =>
  createState({
    phase: PHASES.turn,
    map,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', heroCell, heroHp, { attackRange: 2, startHp: 15, frozen })],
        [{ ...card, instanceId: 'anubis_12_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', foeCell, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'anubis_12_1', playerId: '0' });

const pickCell = (state, cellId) =>
  runAction(state, { type: 'PICK', kind: 'cell', id: cellId, playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_12 «Путь на закат»', () => {
  it('описана правилами: окно по свободному песку, постановка без прохода и лечение', () => {
    expect(card).toMatchObject({
      id: 'anubis_12',
      type: 'effect',
      value: null,
      bonus: 1,
      quantity: 2,
      fighter: 'anubis',
    });
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // замороженный не телепортируется: без проверки окно открывалось, а клик падал
    expect(card.rules[0].when).toEqual([
      { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], frozen: false }, min: 1 },
      { fact: 'CELLS', params: { terrain: 'desert', free: true, min: 1 }, var: 'cells' },
    ]);
    expect(card.rules[1].then).toEqual([
      { action: 'SET_FIGHTER_CELL', fighterId: 'anubis', cellId: '$picked', teleport: true },
      { action: 'SET_HEALTH', fighterIds: ['anubis'], delta: 1 },
    ]);
  });

  it('окно показывает свободные клетки пустыни, до клика Анубис стоит на месте', () => {
    // Анубис на песке 2, Бета — на льду 3: свободны пески 1 и 4
    const state = buildState({ map: twoSandsMap, heroCell: 2, foeCell: 3 });
    const after = play(state);

    expect(after.targeting).toMatchObject({ playerId: '0', kind: 'cells', required: true });
    expect(after.targeting.candidates.map(entry => String(entry.cellId)).sort()).toEqual([
      '1',
      '4',
    ]);
    expect(runUi(after, '0').highlightedCellIds.sort()).toEqual(['1', '4']);
    // окно клеток сообщает, кого переносят: доска подсвечивает и фишку Анубиса
    expect(runUi(after, '0').moverFighterId).toBe('anubis');
    expect(String(fighterOf(after, '0', 'anubis').currentPosition)).toBe('2');
  });

  it('перенос на выбранный песок не считается шагом и лечит на 1', () => {
    const state = buildState({ map: twoSandsMap, heroCell: 2, foeCell: 3, heroHp: 10 });
    const opened = play(state);
    const moved = pickCell(opened, '4');
    const anubis = fighterOf(moved, '0', 'anubis');

    expect(String(anubis.currentPosition)).toBe('4');
    // перенос — не шаг: покой хода цел, «Кара стража» и «Суд молчит» ещё работают
    expect(anubis.movedThisTurn).toBeFalsy();
    expect(moved.movement ?? null).toBeNull();
    expect(moved.targeting ?? null).toBeNull();
    // восстановление идёт за переносом: 10 + 1
    expect(anubis.currentHp).toBe(11);
    expect(discard(player(moved, '0')).map(entry => entry.id)).toEqual(['anubis_12']);
  });

  it('единственный свободный песок движок отмечает сам', () => {
    // Анубис на песке 1: свободен только песок 2 — окна нет, перенос сразу
    const after = play(buildState({ map: lineMap, heroCell: 1, foeCell: 4 }));

    expect(after.targeting ?? null).toBeNull();
    expect(String(fighterOf(after, '0', 'anubis').currentPosition)).toBe('2');
  });

  it('без свободного песка и под заморозкой карта не предлагается', () => {
    const noSand = runUi(buildState({ map: iceMap, heroCell: 2, foeCell: 3 }), '0');
    expect(noSand.playableCardIds).toEqual([]);
    expect(noSand.disabledCardIds).toEqual(['anubis_12_1']);

    const frozen = runUi(buildState({ map: lineMap, heroCell: 2, foeCell: 4, frozen: true }), '0');
    expect(frozen.playableCardIds).toEqual([]);
    expect(frozen.disabledCardIds).toEqual(['anubis_12_1']);
  });
});
