import { describe, expect, it } from 'vitest';
import { runAction, runUi } from '#shared/publicApi.js';
import { createState, fighter, PHASES } from '../../fixtures/state.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';

const card = snowQueenCards.find(entry => entry.id === 'snow-queen_01');

const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2], terrain: 'ice' },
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

const slot = (id, name, order, fighters, cards = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(cards),
  discard: zone([]),
  fighters,
  lost: [],
});

const plain = (id, title, type = 'effect', value = 0, bonus = 1) => ({
  id,
  instanceId: id,
  title,
  type,
  value,
  bonus,
});

/**
 * Снежная королева бьёт «Холод уводит во льды» (3), а защита противника больше — она проиграла битву.
 * Ветка поражения снята: оппонент не сбрасывает карту из руки и окно выбора не открывается.
 */
const buildState = () =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, 16)],
        [{ ...card, instanceId: 'mirror_1' }, plain('queen_hand', 'Оцепенение')],
      ),
      slot(
        '1',
        'Ифрит',
        2,
        [unit('ifrit', 2, 14)],
        [
          plain('hold_1', 'Столб огня', 'defense', 5),
          plain('rival_1', 'Жар из-под земли'),
          plain('rival_2', 'Вечный огонь'),
        ],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Атака королевы, защита противника: бой проигран, свойства карты не срабатывают. */
const battle = () => {
  let state = buildState();
  state = runAction(state, { type: 'PICK', kind: 'card', id: 'mirror_1', playerId: '0' });
  state = runAction(state, { type: 'PICK', kind: 'fighter', id: 'ifrit', playerId: '0' });
  return runAction(state, { type: 'PICK', kind: 'card', id: 'hold_1', playerId: '1' });
};

const zoneIds = (state, playerId, zone) =>
  (state.players.find(entry => String(entry.id) === String(playerId))?.[zone]?.cards ?? []).map(
    entry => String(entry.id),
  );

const playerHand = (state, playerId) => zoneIds(state, playerId, 'hand');
const playerDiscard = (state, playerId) => zoneIds(state, playerId, 'discard');

describe('«Холод уводит во льды»: проигранная битва не сбрасывает карту оппонента', () => {
  it('окна выбора нет, рука оппонента цела, бой закрыт', () => {
    const state = battle();

    expect(state.combat?.choice ?? null).toBeNull();
    expect(state.targeting ?? null).toBeNull();
    expect(playerHand(state, '1').sort()).toEqual(['rival_1', 'rival_2']);
    expect(playerDiscard(state, '1')).toEqual(['hold_1']);
    expect(state.combat ?? null).toBeNull();
  });

  it('оппоненту не показывают окно выбора руки', () => {
    const state = battle();
    const ui = runUi(state, '1');

    expect(ui.choices ?? []).toHaveLength(0);
  });

  it('ветка поражения не оставляет сработавшего шага свойства', () => {
    const state = battle();
    const steps = state.lastCombat?.effects ?? [];

    expect(steps.every(entry => entry.status !== 'applied')).toBe(true);
  });
});
