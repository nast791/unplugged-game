/**
 * «Дружный отпор» (dorothy_13) — своя копия «Залпа» (m04728): атака 3/2, ответ на свору.
 * ПОСЛЕ БИТВЫ: 1 урон всем бойцам противника в области своего бойца; если ещё один дружественный
 * боец стоит в той же области, урон 2 вместо 1. Два правила одного момента: усиленное (своих в области
 * минимум двое) и базовое (свой в области один).
 * Тест проверяет: оба правила и их числа; с Тото в области бьют на 2, без напарника — на 1; область
 * считается от того, кто разыграл карту (карта `fighter: 'any'` — Тото бьёт так же, как Дороти);
 * врагов в области нет — оба свойства пропускаются.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runFact } from '#shared/facts/run.js';
import { runAction } from '#shared/publicApi.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = dorothyCards.find(entry => entry.id === 'dorothy_13');

/**
 * Линия 1—2—3—4—5—6—7: 1—5 лёд (область своих), 6—7 лава (чужая земля).
 * Клетки подобраны так, чтобы напарник стоял в одной области с бьющим, но не доставал врагов.
 */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4, 6], terrain: 'ice' },
    { id: 6, neighbors: [5, 7], terrain: 'lava' },
    { id: 7, neighbors: [6], terrain: 'lava' },
  ],
};

/** Стык зон: 1—2 лёд (область своих), 3—4 лава — враги в области уже не попадают. */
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

const toto = () => unit('toto', 1, 6, { type: 'assistant', group: 'toto' });

/**
 * Дороти держит «Дружный отпор». `totoCell: null` — напарника нет вовсе; `enemies` — бойцы игрока 1.
 */
const buildState = ({
  map = lineMap,
  dorothyCell = 2,
  totoCell = 1,
  enemies = () => [
    unit('beta', 3, 13),
    unit('beta_pawn', 5, 5, { type: 'assistant', group: 'beta_pawn' }),
    unit('gamma', 7, 9),
  ],
} = {}) => {
  const own = [unit('dorothy', dorothyCell, 12)];
  if (totoCell != null) own.push({ ...toto(), currentPosition: totoCell });

  return createState({
    phase: PHASES.turn,
    map,
    players: [
      slot('0', 'Дороти', 1, own, [{ ...card, instanceId: 'dorothy_13_1' }]),
      slot('1', 'Бета', 2, enemies()),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });
};

/** Дороти бьёт «Дружным отпором» (единственный кандидат), защитник пасует. */
const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'dorothy_13_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

/** То же, но карту разыгрывает Тото: карта `fighter: 'any'`, атакующего выбирает игрок. */
const battleAsToto = state => {
  let run = runAction(state, { type: 'PICK', kind: 'card', id: 'dorothy_13_1', playerId: '0' });
  run = runAction(run, { type: 'PICK', kind: 'fighter', id: 'toto', playerId: '0' });
  return runAction(run, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта dorothy_13 «Дружный отпор»', () => {
  it('описана правилами, моменты — из списка', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'afterCombat']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card).toMatchObject({ type: 'attack', value: 3, bonus: 2, quantity: 2, fighter: 'any' });
    // усиленный отпор: своих в области минимум двое — 2 урона
    expect(card.rules[0].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 },
    ]);
    expect(card.rules[0].when).toContainEqual({
      fact: 'FIGHTERS',
      params: { side: 'self', areaOf: '$ours', min: 2 },
    });
    // базовый отпор: свой в области один — 1 урон
    expect(card.rules[1].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$foes', delta: -1 },
    ]);
    expect(card.rules[1].when).toContainEqual({
      fact: 'FIGHTERS',
      params: { side: 'self', areaOf: '$ours' },
      max: 1,
    });
  });

  it('напарник в той же области — по 2 урона всем врагам области', () => {
    const after = battle(buildState());

    expect(after.lastCombat.combatDamage).toBe(3);
    // бой 13 − 3, затем отпор вдвоём: ещё 2 Бете и помощнику
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    expect(fighterOf(after, '1', 'beta_pawn').currentHp).toBe(3);
    // Гамма на лаве в область Дороти не попадает
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(9);
    // свой боец и Тото в одной области — условие «двое» сошлось
    expect(
      runFact(after, 'FIGHTERS', { side: 'self', areaOf: 'dorothy' }, { playerId: '0' }).value.map(
        entry => entry.fighterId,
      ),
    ).toEqual(['dorothy', 'toto']);
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual(['applied', 'skipped']);
    expect(after.lastCombat.effects[0].damage).toBe(4);
  });

  it('напарника нет — отпор базовый, по 1 урона', () => {
    const after = battle(buildState({ totoCell: null }));

    expect(after.lastCombat.combatDamage).toBe(3);
    // бой 13 − 3, затем отпор в одиночку: ещё 1 Бете и помощнику
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(fighterOf(after, '1', 'beta_pawn').currentHp).toBe(4);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(9);
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual(['skipped', 'applied']);
  });

  it('карту разыграл Тото — область и напарник считаются от него', () => {
    const after = battleAsToto(
      buildState({
        dorothyCell: 4,
        totoCell: 3,
        enemies: () => [
          unit('beta', 2, 13),
          unit('beta_pawn', 5, 5, { type: 'assistant', group: 'beta_pawn' }),
          unit('gamma', 7, 9),
        ],
      }),
    );

    expect(after.lastCombat.attackerFighterId).toBe('toto');
    expect(after.lastCombat.combatDamage).toBe(3);
    // Тото в 3, Дороти в 4 — оба на льду: отпор вдвое сильнее, бьёт врагов области Тото
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    expect(fighterOf(after, '1', 'beta_pawn').currentHp).toBe(3);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(9);
    expect(fighterOf(after, '0', 'dorothy').currentHp).toBe(12);
  });

  it('врагов в области своего бойца нет — оба свойства пропускаются', () => {
    // цель — на соседней клетке, но уже в лаве: бить в области некого
    const after = battle(
      buildState({
        map: crossMap,
        enemies: () => [unit('beta', 3, 13), unit('beta_pawn', 4, 5)],
      }),
    );

    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
    expect(fighterOf(after, '1', 'beta_pawn').currentHp).toBe(5);
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual(['skipped', 'skipped']);
  });
});
