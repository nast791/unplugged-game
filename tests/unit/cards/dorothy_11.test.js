/**
 * «Ураган» (dorothy_11) — козырь колоды: единственная печатная пятёрка, одна копия.
 * ПОСЛЕ БИТВЫ карта сдвигает каждого бойца противника в области Дороти на расстояние до 2 клеток
 * (`SET_MOVEMENT { op: 'open', budget: 2, optional: true }`). Тест проверяет: правило одно и момент из
 * списка; после боя окно открывается на всех врагов в области Дороти (и только на них — свои и враги
 * из чужой области в список не попадают); «до 2 клеток» включает отказ; погибший в бою боец в списке
 * не остаётся; если в области Дороти врагов нет — свойства не происходит вовсе.
 */
import { describe, expect, it } from 'vitest';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { isMoment } from '#shared/constants/moments.js';
import { runFact } from '#shared/facts/run.js';
import { runAction, runUi } from '#shared/publicApi.js';
import {
  movementDestinations,
  movableFighterIds,
  remainingActions,
} from '#shared/helpers/turn.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = dorothyCards.find(entry => entry.id === 'dorothy_11');

/**
 * Ветка 1—2—3—4—5 и отросток 2—6—7: 1—3 и 6—7 лёд (область Дороти), 4—5 лава (чужая земля).
 * Дороти на 1 (тупик — сквозь неё никуда не пройти), Бета на 2 — цель битвы в её области,
 * помощник на 3 — тоже в области, но не в битве, Гамма на 5 — вне области, ураган её не трогает.
 */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3, 6], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'lava' },
    { id: 5, neighbors: [4], terrain: 'lava' },
    { id: 6, neighbors: [2, 7], terrain: 'ice' },
    { id: 7, neighbors: [6], terrain: 'ice' },
  ],
};

/** Стык зон: 1—2 лёд (область Дороти), 3—4 лава — цель стоит уже в чужой области. */
const crossMap = {
  id: 'cross',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'lava' },
    { id: 4, neighbors: [3], terrain: 'lava' },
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

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
  lost: [],
});

/** Враги по умолчанию: Бета (цель), помощник в области и Гамма на лаве. */
const defaultEnemies = () => [
  unit('beta', 2, 13),
  unit('beta_pawn', 3, 5, { type: 'assistant', group: 'beta_pawn' }),
  unit('gamma', 5, 9),
];

/** Дороти держит «Ураган»; `dorothyCell` — где стоит она, `enemies` — бойцы игрока 1. */
const buildState = ({ map = lineMap, dorothyCell = 1, enemies = defaultEnemies() } = {}) =>
  createState({
    phase: PHASES.turn,
    map,
    players: [
      slot('0', 'Дороти', 1, [unit('dorothy', dorothyCell, 12)], [
        { ...card, instanceId: 'dorothy_11_1' },
      ]),
      slot('1', 'Бета', 2, enemies),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Дороти бьёт «Ураганом»; цель одна, поэтому защитник только пасует. */
const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'dorothy_11_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const step = (state, fighterId, cellId) =>
  runAction(state, {
    type: 'PICK',
    kind: 'cell',
    id: cellId,
    fighterId,
    playerId: '0',
  });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта dorothy_11 «Ураган»', () => {
  it('описана правилами, момент — из списка', () => {
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('afterCombat');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // единственная пятёрка колоды и единственная копия
    expect(card).toMatchObject({
      type: 'attack',
      value: 5,
      bonus: 3,
      quantity: 1,
      fighter: 'dorothy',
    });
    expect(card.rules[0].then).toEqual([
      { action: 'SET_MOVEMENT', op: 'open', fighters: '$foes', budget: 2, optional: true },
    ]);
    // двигают только врагов в области Дороти
    expect(card.rules[0].when).toContainEqual({
      fact: 'FIGHTERS',
      params: { side: 'opponent', areaOf: '$dorothy' },
      min: 1,
      var: 'foes',
    });
  });

  it('после боя открывает сдвиг на 2 клетки всем врагам в области Дороти', () => {
    const after = battle(buildState());

    expect(after.lastCombat.winner).toBe('attacker');
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    // в область Дороти попадают Бета и помощник, Гамма на лаве — нет
    expect(
      runFact(
        after,
        'FIGHTERS',
        { side: 'opponent', areaOf: 'dorothy' },
        { playerId: '0' },
      ).value.map(entry => entry.fighterId),
    ).toEqual(['beta', 'beta_pawn']);
    expect(after.movement).toMatchObject({
      playerId: '0',
      budget: 2,
      optional: true,
      fighters: ['beta', 'beta_pawn'],
    });
    expect(movableFighterIds(after, '0')).toEqual(['beta', 'beta_pawn']);
    // рамкой отмечены чужие бойцы из списка: своих и Гаммы там нет
    expect(runUi(after, '0').highlightedFighterIds).toEqual(['beta', 'beta_pawn']);

    // Бета со 2 может уйти в отросток на 6 и 7, а через своего помощника на 3 — на 4 (встать на 3 нельзя:
    // клетка занята, это транзит). Сквозь Дороти на 1 пути нет — для Беты она враг
    expect(movementDestinations(after, '0', 'beta')).toEqual(['4', '6', '7']);
    // помощнику сквозь своего командира на 2 тоже можно: его «свои» — сторона игрока 1
    expect(movementDestinations(after, '0', 'beta_pawn')).toEqual(['4', '6']);

    const moved = step(step(after, 'beta', 6), 'beta', 7);
    expect(fighterOf(moved, '1', 'beta').currentPosition).toBe(7);

    const finished = runAction(moved, { type: 'UI_OK', playerId: '0' });

    expect(finished.movement).toBeNull();
    expect(finished.combat).toBeNull();
    expect(fighterOf(finished, '1', 'beta').currentPosition).toBe(7);
    expect(fighterOf(finished, '1', 'beta_pawn').currentPosition).toBe(3);
    // Гамма вне области Дороти: ураган её не двигал
    expect(fighterOf(finished, '1', 'gamma').currentPosition).toBe(5);
    // карта стоила одно действие и добавочного не даёт
    expect(remainingActions(finished)).toBe(1);
  });

  it('«свои» для принудительно двигаемого бойца — бойцы его владельца, а не Дороти', () => {
    // Дороти на 2 между Бетой (3) и свободной клеткой 1, помощник Беты на 4.
    // Сквозь Дороти Бете пути нет (для неё это враг), а сквозь своего помощника — есть: 3 → 4 → 5
    const state = buildState({
      dorothyCell: 2,
      enemies: [
        unit('beta', 3, 13),
        unit('beta_pawn', 4, 5, { type: 'assistant', group: 'beta_pawn' }),
      ],
    });

    SET_MOVEMENT(state, {
      op: 'open',
      playerId: '0',
      fighters: ['beta', 'beta_pawn'],
      budget: 2,
      optional: true,
    });

    expect(movementDestinations(state, '0', 'beta')).toEqual(['5']);
  });

  it('«до 2 клеток» включает 0: без шагов окно закрывается, бойцы остаются на месте', () => {
    const after = battle(buildState());

    const finished = runAction(after, { type: 'UI_OK', playerId: '0' });

    expect(finished.movement).toBeNull();
    expect(fighterOf(finished, '1', 'beta').currentPosition).toBe(2);
    expect(fighterOf(finished, '1', 'beta_pawn').currentPosition).toBe(3);
    // отказ от необязательного перемещения — это `declined` у шага свойства
    expect(finished.lastCombat.effects.map(entry => entry.status)).toEqual(['declined']);
  });

  it('боец противника погиб в бою — в списке перемещения его уже нет', () => {
    const after = battle(
      buildState({
        enemies: [
          unit('harpies_1', 2, 3, { type: 'assistant', group: 'harpies' }),
          unit('harpies_2', 3, 5, { type: 'assistant', group: 'harpies' }),
          unit('beta', 5, 13),
        ],
      }),
    );

    // помощник в 3 hp не пережил атаку 5 и ушёл в `lost`
    expect(after.lastCombat.targetType).toBe('assistant');
    expect(fighterOf(after, '1', 'harpies_1')).toBeUndefined();
    expect(player(after, '1').lost.map(entry => entry.id)).toEqual(['harpies_1']);
    // сдвигают только оставшегося в области помощника
    expect(after.movement).toMatchObject({
      fighters: ['harpies_2'],
      budget: 2,
      optional: true,
    });
    // клетка погибшего освободилась: 2, 4 и через 2 — 6 в пределах двух шагов; 5 занята героем
    expect(movementDestinations(after, '0', 'harpies_2')).toEqual(['2', '4', '6']);
  });

  it('врагов в области Дороти нет — свойства не происходит вовсе', () => {
    // цель стоит на соседней клетке, но уже в лаве: в области Дороти (лёд) врагов нет
    const after = battle(
      buildState({ map: crossMap, dorothyCell: 2, enemies: [unit('beta', 3, 13)] }),
    );

    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    // в области Дороти (лёд) врагов нет — условие карты не сходится
    expect(
      runFact(
        after,
        'FIGHTERS',
        { side: 'opponent', areaOf: 'dorothy', min: 1 },
        { playerId: '0' },
      ).ok,
    ).toBe(false);
    expect(after.movement).toBeNull();
    expect(after.combat).toBeNull();
    // шаг свойства помечен «не сработало», а не «сработало впустую»
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual(['skipped']);
  });
});
