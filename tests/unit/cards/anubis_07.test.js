import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Обряд бальзамирования» (anubis_07) — гибрид без привязки к бойцу (`fighter: 'any'`).
 * ПОСЛЕ БИТВЫ можно вернуть 1 карту эффекта из своего сброса в руку: правило открывает окно вариантов
 * с картами сброса, выбор переносит копию (`SET_CARDS move`), а не «первую попавшуюся».
 * Тест проверяет возврат выбранной карты, отсутствие окна без карт эффекта и то, что карта с
 * `noReturn` («Книга мёртвых») не возвращается никогда.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_07');

/** Линия 1—2—3—4: весь лёд. */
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

const slot = (id, name, order, fighters, handCards = [], extra = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(extra.deck ?? []),
  hand: zone(handCards),
  discard: zone(extra.discard ?? []),
  fighters,
});

/** Карта эффекта в сбросе: в руку возвращается именно копия по её ключу. */
const effectCard = (id, instanceId, title, extra = {}) => ({
  id,
  instanceId,
  title,
  type: 'effect',
  value: 0,
  bonus: 2,
  fighter: 'anubis',
  text: '',
  rules: [],
  ...extra,
});

const betaDefense = (id, value = 2) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus: 1,
  fighter: 'beta',
});

/** Анубис на 2 с «Обрядом» в руке, Бета на 3; содержимое сброса задаёт `discardCards`. */
const buildState = ({ discardCards = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 })],
        [{ ...card, instanceId: 'anubis_07_1' }],
        { discard: discardCards },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Обрядом»; Бета защиты не выкладывает — бой доигран до окна «после битвы». */
const attack = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_07_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const ids = (list, key = 'id') => list.map(entry => entry[key]);

describe('карта anubis_07 «Обряд бальзамирования»', () => {
  it('описана правилами: окно вариантов по картам эффекта из сброса', () => {
    expect(card).toMatchObject({
      id: 'anubis_07',
      type: 'hybrid',
      value: 3,
      bonus: 3,
      quantity: 2,
      // единственная карта без привязки: играется и за Амат, и за Анубиса
      fighter: 'any',
    });
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // `returnable` отсекает карты, которые в руку не возвращаются никогда
    expect(card.rules[0].when).toEqual([
      {
        fact: 'CARDS',
        params: { zone: 'discard', type: 'effect', returnable: true, min: 1 },
        var: 'spells',
      },
    ]);
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'options',
      candidates: '$spells',
      count: 1,
      required: false,
    });
    expect(card.rules[1].then).toEqual([
      { action: 'SET_CARDS', op: 'move', from: 'discard', to: 'hand', cardIds: '$picked' },
    ]);
  });

  it('выбранная карта эффекта возвращается из сброса в руку', () => {
    const state = buildState({
      discardCards: [effectCard('anubis_09', 'anubis_09_1', 'Суд молчит'), betaDefense('bdef')],
    });
    const opened = attack(state);

    expect(opened.targeting).toMatchObject({ kind: 'options', count: 1, required: false });
    expect(opened.targeting.candidates.map(entry => entry.optionId)).toEqual(['anubis_09_1']);
    expect(runUi(opened, '0').controls.ok).toMatchObject({
      visible: true,
      enabled: true,
      label: 'Закончить эффект',
    });

    const picked = runAction(opened, {
      type: 'PICK',
      kind: 'option',
      id: 'anubis_09_1',
      playerId: '0',
    });
    const after = runAction(picked, { type: 'UI_OK', playerId: '0' });

    // вернулась та же копия: `id` карты и ключ копии (`instanceId`) — разные вещи
    expect(ids(hand(player(after, '0')), 'instanceId')).toEqual(['anubis_09_1']);
    expect(ids(discard(player(after, '0'))).sort()).toEqual(['anubis_07', 'bdef']);
    expect(after.targeting ?? null).toBeNull();
  });

  it('карт эффекта в сбросе нет — окна возврата нет', () => {
    const state = buildState({ discardCards: [betaDefense('bdef')] });
    const after = attack(state);

    expect(after.targeting ?? null).toBeNull();
    expect(ids(hand(player(after, '0')))).toEqual([]);
    expect(ids(discard(player(after, '0'))).sort()).toEqual(['anubis_07', 'bdef']);
  });

  it('«Книга мёртвых» помечена noReturn — вернуть её нельзя, окна нет', () => {
    const state = buildState({
      discardCards: [
        effectCard('anubis_11', 'anubis_11_1', 'Книга мёртвых', { bonus: 3, noReturn: true }),
      ],
    });
    const after = attack(state);

    expect(after.targeting ?? null).toBeNull();
    expect(ids(hand(player(after, '0')))).toEqual([]);
    expect(ids(discard(player(after, '0'))).sort()).toEqual(['anubis_07', 'anubis_11']);
  });

  it('карт эффекта несколько — вернуть можно любую, остальные остаются в сбросе', () => {
    const state = buildState({
      discardCards: [
        effectCard('anubis_09', 'anubis_09_1', 'Суд молчит'),
        effectCard('anubis_09', 'anubis_09_2', 'Суд молчит'),
      ],
    });
    const opened = attack(state);

    expect(opened.targeting.candidates.map(entry => entry.optionId).sort()).toEqual([
      'anubis_09_1',
      'anubis_09_2',
    ]);

    const picked = runAction(opened, {
      type: 'PICK',
      kind: 'option',
      id: 'anubis_09_2',
      playerId: '0',
    });
    const after = runAction(picked, { type: 'UI_OK', playerId: '0' });

    expect(ids(hand(player(after, '0')), 'instanceId')).toEqual(['anubis_09_2']);
    // в сбросе осталась именно вторая копия, а не «первая карта эффекта»
    expect(ids(discard(player(after, '0')), 'instanceId').sort()).toEqual([
      'anubis_07_1',
      'anubis_09_1',
    ]);
  });
});
