/**
 * «Холодный расчёт» (snow-queen_08): атака 4 за ворону; после битвы ворона получает 1 урон,
 * а если погибает от этого эффекта — приносит 1 действие. Тест проверяет гибель и возврат
 * действия, несмертельный урон, работу свойства в проигранной битве и то, что смерть от другой
 * карты действия не даёт.
 */
import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { runAction } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { ap, card, createState, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card08 = snowQueenCards.find(entry => entry.id === 'snow-queen_08');
const card03 = snowQueenCards.find(entry => entry.id === 'snow-queen_03');

/** Линия 1—2—3—4: ворона на 1, противник на 2. */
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

const crow = (cell, hp) =>
  unit('crow_1', cell, hp, {
    name: 'Кристальная ворона',
    type: 'assistant',
    group: 'crow',
    move: 3,
  });

const slot = (id, name, order, fighters, { hand = [], deck = [], discard = [] } = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone(discard),
  fighters,
});

const guard = {
  id: 'guard',
  instanceId: 'guard_1',
  title: 'Крепкий щит',
  type: 'defense',
  value: 8,
  bonus: 1,
  fighter: 'any',
};

/**
 * Ворона бьёт «Холодным расчётом» (4); её здоровье задаётся — от него зависит,
 * погибнет ли она от эффекта.
 */
const buildState = ({ hp = 1, foeGuard = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        // сама королева в бою не участвует, но её герой держит партию живой
        [unit('snow-queen', 4, 16, { attackRange: 3 }), crow(1, hp)],
        {
          hand: [{ ...card08, instanceId: 'sq08_1' }],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20)], {
        hand: foeGuard ? [guard] : [],
        deck: [card({ id: 'foe_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'sq08_1', playerId: '0' });
  return guardInHand(state)
    ? runAction(opened, { type: 'PICK', kind: 'card', id: 'guard_1', playerId: '1' })
    : runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const guardInHand = state => hand(player(state, '1')).some(entry => entry.id === 'guard');

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const lostIds = state => (player(state, '0').lost ?? []).map(entry => entry.id);

describe('карта snow-queen_08 «Холодный расчёт»', () => {
  it('ворона с 1 здоровья гибнет от эффекта и возвращает действие', () => {
    const after = battle(buildState({ hp: 1 }));

    expect(after.lastCombat).toMatchObject({ attackValue: 4, combatDamage: 4, winner: 'attacker' });
    expect(fighterOf(after, '0', 'crow_1')).toBeUndefined();
    expect(lostIds(after)).toEqual(['crow_1']);
    // действие ещё не закрыто (окно итога битвы), но лишнее действие уже начислено: 2 + 1
    expect(ap(after)).toBe(3);

    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '0' });

    // бой стоил одного действия, а карта вернула его: остаток снова 2
    expect(ap(closed)).toBe(2);
  });

  it('урон не смертелен: ворона жива, действия не будет', () => {
    const after = battle(buildState({ hp: 2 }));

    expect(fighterOf(after, '0', 'crow_1').currentHp).toBe(1);
    expect(lostIds(after)).toEqual([]);
    expect(ap(after)).toBe(2);

    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '0' });

    expect(ap(closed)).toBe(1);
  });

  it('свойство работает и в проигранной битве: урон вороне идёт без условия победы', () => {
    const after = battle(buildState({ hp: 1, foeGuard: true }));

    expect(after.lastCombat).toMatchObject({
      defenseValue: 8,
      combatDamage: 0,
      winner: 'defender',
    });
    expect(lostIds(after)).toEqual(['crow_1']);

    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '0' });

    expect(ap(closed)).toBe(2);
  });

  it('смерть от другой карты действие не приносит: правило смотрит на источник урона', () => {
    const state = buildState({ hp: 1 });

    SET_HEALTH(state, {
      fighterIds: ['crow_1'],
      delta: -1,
      playerId: '0',
      source: card03.id,
      playedCard: card03,
    });

    expect(lostIds(state)).toEqual(['crow_1']);
    expect(ap(state)).toBe(2);
  });
});
