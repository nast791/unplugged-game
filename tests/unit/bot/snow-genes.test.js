import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import { actionsFor, banishValue, combatDiscardShield, shardRushBonus } from '../../../bot/play/decide.js';
import { weightsFor } from '../../../bot/play/policy.js';
import { createState, fighter, PHASES } from '../../fixtures/state.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';

/**
 * Осколки Снежной королевы — её ресурс, и он живёт в **сбросе**: карта с меткой `shard`, сыгранная или
 * отброшенная, становится осколком. Два гена закрывают то, чего бот не видел:
 *
 * - `accelerateShard` — «набери пять»: пока порог не взят, играть карту с меткой выгоднее (`shardRushBonus`);
 * - `barrierTrade` — «+1 осколок против +1 щита»: «Хрустальный барьер» покупает щит сбросом карты, и
 *   прирост числа боя теперь входит в цену (`combatDiscardShield`).
 */

const zone = cards => ({ visibility: [], cards });

const barrier = snowQueenCards.find(entry => entry.id === 'snow-queen_04');
const shard = snowQueenCards.find(entry => entry.id === 'snow-queen_06');
const attack = ifritCards.find(entry => entry.id === 'ifrit_01');

const shards = count =>
  Array.from({ length: count }, (_, index) => ({ id: `shard_${index}`, tags: ['shard'] }));

/** Снежная королева с набранными осколками в сбросе и рукой из переданных карт. */
const snowState = ({ ready = 0, hand = [] } = {}) =>
  createState({
    players: [
      {
        id: '0',
        name: 'Снежная королева',
        order: 1,
        heroId: 'snow-queen',
        placementReady: true,
        deck: zone([]),
        hand: zone(hand),
        discard: zone(shards(ready)),
        fighters: [fighter({ id: 'snow-queen', type: 'hero', currentHp: 15 })],
      },
      {
        id: '1',
        name: 'Бета',
        order: 2,
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter({ id: 'beta', currentHp: 13 })],
      },
    ],
  });

describe('разгон осколков (`accelerateShard`)', () => {
  const weights = weightsFor('trade', { heroId: 'snow-queen' });

  it('пока порог не взят, карта с меткой стоит дороже на силу гена', () => {
    const state = snowState();
    expect(weights.accelerateShard).toBe(1.5);
    expect(shardRushBonus(state, '0', { tags: ['shard'] }, weights)).toBe(1.5);
    // карта без метки ресурс не двигает
    expect(shardRushBonus(state, '0', { tags: [] }, weights)).toBe(0);
  });

  it('порог взят — ускорять нечего; нулевой ген — надбавки нет', () => {
    // порог умения — пять осколков: на пяти надбавки нет
    expect(shardRushBonus(snowState({ ready: 5 }), '0', { tags: ['shard'] }, weights)).toBe(0);
    expect(
      shardRushBonus(snowState(), '0', { tags: ['shard'] }, { ...weights, accelerateShard: 0 }),
    ).toBe(0);
  });

  it('у героя без ресурса-метки надбавки нет', () => {
    const state = snowState();
    state.players[0].heroId = 'ifrit';
    expect(shardRushBonus(state, '0', { tags: ['shard'] }, weights)).toBe(0);
  });
});

/** Окно «сброс карты в бою»: барьер открыл выбор осколка, значение защиты пока 2. */
const choiceState = (defenseCard = 'snow-queen_04') =>
  createState({
    combat: {
      attackerPlayerId: '1',
      defenderPlayerId: '0',
      defenseCard: { id: defenseCard },
      defenseValue: 2,
      choice: { playerId: '0', effect: 'discard', candidates: [], picked: [] },
    },
  });

describe('щит за сброс карты (`barrierTrade`)', () => {
  it('прирост значения боя входит в цену, ноль гена — ноль', () => {
    const state = choiceState();
    // барьер доводит защиту с 2 до 4: щит +2, при гене 1,5 это 3 веса
    expect(combatDiscardShield(state, '0', { barrierTrade: 1.5 })).toBe(3);
    expect(combatDiscardShield(state, '0', { barrierTrade: 0 })).toBe(0);
  });

  it('окно другого механизма не оплачивается: щит ищется в правилах карты, а не по id', () => {
    // у атаки Ифрита такого окна нет
    const state = choiceState('ifrit_01');
    expect(combatDiscardShield(state, '0', { barrierTrade: 1.5 })).toBe(0);
    // и чужое окно не считается своим
    expect(combatDiscardShield(choiceState(), '1', { barrierTrade: 1.5 })).toBe(0);
  });
});

/**
 * Окно барьера целиком: в руке два осколка — дорогой (бонус 3) и дешёвый (бонус 0), правил у них нет,
 * поэтому ценность «своей механики» одинаковая и различает карты только бонус. Бот обязан беречь дорогую
 * карту и отдавать дешёвую — туда и встроена скидка на щит (`barrierTrade`).
 */
describe('окно «Хрустального барьера»: какую карту отдать', () => {
  const lineMap = {
    id: 'line',
    nodes: [
      { id: 1, neighbors: [2], terrain: 'ice' },
      { id: 2, neighbors: [1, 3], terrain: 'ice' },
      { id: 3, neighbors: [2, 4], terrain: 'ice' },
      { id: 4, neighbors: [3], terrain: 'ice' },
    ],
  };

  const unit = (id, cell, hp) => ({
    ...fighter({ id, name: id, type: 'hero', currentPosition: cell, currentHp: hp }),
    startHp: hp,
  });

  const slot = (id, order, heroes, fighters, cards) => ({
    id,
    name: id,
    order,
    heroId: heroes,
    placementReady: true,
    deck: zone([]),
    hand: zone(cards),
    discard: zone([]),
    fighters,
    lost: [],
  });

  /** Осколок без правил: у обеих карт одинаковая «своя механика», разница только в бонусе. */
  const shardCopy = (instanceId, bonus) => ({
    id: 'shard_fake',
    instanceId,
    title: 'Осколок',
    type: 'attack',
    value: 2,
    bonus,
    tags: ['shard'],
    rules: [],
  });

  const windowState = () => {
    let state = createState({
      phase: PHASES.turn,
      map: lineMap,
      players: [
        slot('0', 1, 'snow-queen', [unit('snow-queen', 1, 16)], [
          { ...barrier, instanceId: 'barrier_1' },
          shardCopy('strong_1', 3),
          shardCopy('weak_1', 0),
        ]),
        slot('1', 2, 'ifrit', [unit('ifrit', 2, 14)], [{ ...attack, instanceId: 'attack_1' }]),
      ],
      turn: { index: 1, playerId: '1', actedRound: ['1'], actionsLeft: 2 },
      _enteredHooks: { gameStart: true, turn: true },
    });
    state = runAction(state, { type: 'PICK', kind: 'card', id: 'attack_1', playerId: '1' });
    state = runAction(state, { type: 'PICK', kind: 'fighter', id: 'snow-queen', playerId: '1' });
    return runAction(state, { type: 'PICK', kind: 'card', id: 'barrier_1', playerId: '0' });
  };

  it('дешёвая карта весит больше дорогой: дорогую придержим', () => {
    const state = windowState();
    expect(state.combat?.choice?.effect).toBe('discard');

    const options = actionsFor(state, '0', { policy: 'trade', skipAllowed: true });
    const weightOf = instanceId =>
      options.find(option => String(option.action.id) === instanceId)?.weight;

    expect(weightOf('weak_1')).toBeGreaterThan(weightOf('strong_1'));
  });
});

describe('подготовка «Зеркала» переносом врага на лёд', () => {
  const setupMap = {
    id: 'setup-ice',
    nodes: [
      { id: 1, neighbors: [2], terrain: 'ice' },
      { id: 2, neighbors: [1, 3], terrain: 'field' },
      { id: 3, neighbors: [2, 4], terrain: 'field' },
      { id: 4, neighbors: [3], terrain: 'field' },
    ],
  };

  const stateWithMirror = mirror => {
    const state = createState({
      map: setupMap,
      players: [
        {
          id: '0',
          order: 1,
          heroId: 'snow-queen',
          placementReady: true,
          deck: zone([]),
          hand: zone(mirror ? [{ id: 'snow-queen_09' }] : []),
          discard: zone([]),
          fighters: [fighter({ id: 'snow-queen', type: 'hero', currentHp: 16, currentPosition: 3 })],
        },
        {
          id: '1',
          order: 2,
          heroId: 'anubis',
          placementReady: true,
          deck: zone([]),
          hand: zone([]),
          discard: zone([]),
          fighters: [fighter({ id: 'anubis', type: 'hero', currentHp: 13, currentPosition: 2 })],
        },
      ],
    });
    return { state, foe: state.players[1].fighters[0] };
  };

  it('с «Зеркалом» в руке выселение на лёд стоит дороже, чем без него', () => {
    const withMirror = stateWithMirror(true);
    const withoutMirror = stateWithMirror(false);

    expect(banishValue(withMirror.state, '0', withMirror.foe, 1)).toBeGreaterThan(
      banishValue(withoutMirror.state, '0', withoutMirror.foe, 1),
    );
  });
});
