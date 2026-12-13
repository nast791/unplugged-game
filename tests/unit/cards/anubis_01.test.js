import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Кара стража» (anubis_01) — главный удар Анубиса: карта 4, но ВО ВРЕМЯ БИТВЫ её значение
 * становится ровно 6, если Анубис в этом ходу не двигался (условие `FIGHTERS { movedThisTurn: true }`).
 * Тест проверяет обе стороны правила: стоящий бьёт на 6, шагнувший — на печатные 4. Плюс то, что
 * значение ставится целиком (`to: 6`), а не прибавляется к чему-то.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_01');

/** Линия 1—2—3—4, весь лёд: земля в расчёте боя не участвует. */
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

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Анубис на 2 с «Карой стража» в руке, Бета на 3; `moved` — шагнул ли Анубис в этом ходу. */
const buildState = ({ moved = false, foeHand = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2, movedThisTurn: moved })],
        [{ ...card, instanceId: 'anubis_01_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Карой стража»; `defense` — карта Беты в защиту, без неё защита 0. */
const battle = (state, defense = null) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_01_1',
    playerId: '0',
  });
  return defense == null
    ? runAction(opened, { type: 'UI_OK', playerId: '1' })
    : runAction(opened, { type: 'PICK', kind: 'card', id: defense, playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_01 «Кара стража»', () => {
  it('описана правилами: момент боя, значение ставится в 6, а не прибавляется', () => {
    expect(card).toMatchObject({
      id: 'anubis_01',
      type: 'attack',
      value: 4,
      bonus: 1,
      quantity: 3,
      fighter: 'anubis',
    });
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('duringCombat');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].when).toEqual([
      { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
    ]);
    // `to`, а не `delta`: значение ровно 6, его нельзя сложить с чужими прибавками
    expect(card.rules[0].then).toEqual([
      { action: 'SET_COMBAT', op: 'value', side: 'self', to: 6 },
    ]);
  });

  it('стоящий Анубис бьёт на 6: 13 − 6 = 7 у Беты', () => {
    const after = battle(buildState());

    expect(after.lastCombat.attackValue).toBe(6);
    expect(after.lastCombat.defenseValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(6);
    expect(after.lastCombat.winner).toBe('attacker');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(7);
  });

  it('шагнувший Анубис теряет прибавку: карта снова 4, урон 4', () => {
    const after = battle(buildState({ moved: true }));

    expect(after.lastCombat.attackValue).toBe(4);
    expect(after.lastCombat.combatDamage).toBe(4);
    expect(after.lastCombat.winner).toBe('attacker');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
  });

  it('шестёрка входит в расчёт боя: защита 5 оставляет 1 урон', () => {
    const state = buildState({
      foeHand: [
        {
          id: 'bdef',
          instanceId: 'bdef_1',
          title: 'bdef',
          type: 'defense',
          value: 5,
          bonus: 1,
          fighter: 'beta',
        },
      ],
    });
    const after = battle(state, 'bdef_1');

    // значение 6 участвует в формуле: 6 − 5 = 1
    expect(after.lastCombat.attackValue).toBe(6);
    expect(after.lastCombat.defenseValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(12);
  });
});
