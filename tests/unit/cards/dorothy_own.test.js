import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

// «Ловкость рук» и «Дружный отпор» — свои карты Дороти: раньше это были общие «Обманный маневр» и
// «Залп» из пула (m04728); пул удалён (m04731), колоды собираются только своими картами
const volley = dorothyCards.find(entry => entry.id === 'dorothy_15');
const hand = dorothyCards.find(entry => entry.id === 'dorothy_14');

/** Линия 1—2—3—4—5: 1—3 лёд (область Дороти), 4—5 лава. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'lava' },
    { id: 5, neighbors: [4], terrain: 'lava' },
  ],
};

/** Стык зон: 1—2 лёд (область Дороти), 3—5 лава — соседняя клетка уже чужая область. */
const crossMap = {
  id: 'cross',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'lava' },
    { id: 4, neighbors: [3, 5], terrain: 'lava' },
    { id: 5, neighbors: [4], terrain: 'lava' },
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

const slot = (id, name, order, fighters, hand = [], lost = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
  lost,
});

/** Дороти на 2, её карта боя в руке; враги игрока 1 — отпор бьёт по всей её области. */
const volleyState = () =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Дороти',
        1,
        [unit('dorothy', 2, 12)],
        [{ ...volley, instanceId: 'dorothy_15_1' }],
      ),
      slot('1', 'Бета', 2, [
        unit('beta', 3, 13),
        unit('beta_pawn', 1, 5, { type: 'assistant', group: 'beta_pawn' }),
        unit('gamma', 5, 9),
      ]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('свои карты Дороти вместо общих (m04728)', () => {
  it('«Ловкость рук» и «Дружный отпор» описаны правилами, моменты — из списка', () => {
    for (const card of [hand, volley]) {
      expect(card.hook).toBeUndefined();
      for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    }
    // числа и моменты — те же, что были у общих карт пула, кроме поднятой «Ловкости рук» (2 → 3)
    expect(hand).toMatchObject({ type: 'hybrid', value: 3, bonus: 1, quantity: 2 });
    expect(hand.rules.map(rule => rule.moment)).toEqual(['immediately']);
    expect(volley).toMatchObject({ type: 'attack', value: 3, bonus: 2, quantity: 2 });
    // базовый отпор и усиленный (напарник в той же области) — два правила одного момента
    expect(volley.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'afterCombat']);
  });

  it('«Дружный отпор»: 1 урон всем бойцам противника в области своего бойца', () => {
    const opened = runAction(volleyState(), {
      type: 'PICK',
      kind: 'card',
      id: 'dorothy_15_1',
      playerId: '0',
    });
    // Бета и помощник рядом с Дороти, третий враг — на лаве: цель выбирает игрок
    expect(opened.combat.stage).toBe('target');

    let run = runAction(opened, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    run = runAction(run, { type: 'UI_OK', playerId: '1' });

    expect(run.lastCombat.combatDamage).toBe(3);
    // бой: 13 − 3, потом отпор по области — ещё 1
    expect(fighterOf(run, '1', 'beta').currentHp).toBe(9);
    expect(fighterOf(run, '1', 'beta_pawn').currentHp).toBe(4);
    // враг на лаве в область Дороти не попадает
    expect(fighterOf(run, '1', 'gamma').currentHp).toBe(9);
  });

  it('«Дружный отпор»: напарник в той же области — 2 урона вместо 1', () => {
    const state = volleyState();
    // Тото встал в ту же ледяную область, что и Дороти (клетка 1)
    player(state, '0').fighters.push(
      unit('toto', 1, 6, { type: 'assistant', group: 'toto' }),
    );

    // бьёт Дороти (карта `fighter: 'any'` — движок спрашивает, кто из двоих), цель — Бета
    let run = runAction(state, { type: 'PICK', kind: 'card', id: 'dorothy_15_1', playerId: '0' });
    run = runAction(run, { type: 'PICK', kind: 'fighter', id: 'dorothy', playerId: '0' });
    run = runAction(run, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    run = runAction(run, { type: 'UI_OK', playerId: '1' });

    // бой: 13 − 3, отпор вдвоём — ещё 2
    expect(fighterOf(run, '1', 'beta').currentHp).toBe(8);
    expect(fighterOf(run, '1', 'beta_pawn').currentHp).toBe(3);
    expect(fighterOf(run, '1', 'gamma').currentHp).toBe(9);
  });

  it('«Дружный отпор»: врагов в области нет — свойство пропускается без ошибки', () => {
    const state = volleyState();
    // цель стоит на соседней клетке, но уже в другой стихии: отпору в области некого бить
    state.map = crossMap;
    player(state, '1').fighters = [unit('beta', 3, 13), unit('beta_pawn', 5, 5)];

    let run = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'dorothy_15_1',
      playerId: '0',
    });
    run = runAction(run, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    run = runAction(run, { type: 'UI_OK', playerId: '1' });

    expect(fighterOf(run, '1', 'beta').currentHp).toBe(10);
    expect(fighterOf(run, '1', 'beta_pawn').currentHp).toBe(5);
  });
});
