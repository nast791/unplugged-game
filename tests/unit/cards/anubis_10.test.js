import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Плач по Амат» (anubis_10) — карта эффекта: если Амат убита, Анубис восстанавливает 2 здоровья,
 * а Пелена становится активной до начала своего следующего хода (`SET_ITEM` с `until: 'turnStart'`).
 * Карта-план Б: пока зверь жив, возвращать нечего, и карта остаётся только топливом.
 * Тест проверяет оба условия (Амат убита и Анубис на поле), лечение, временную пелену и предел
 * здоровья: выше начального лечение не поднимает.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_10');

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

/** Убитая Амат: в сбросе погибших, без клетки. */
const lostAmat = () =>
  unit('amat', null, 0, { type: 'assistant', group: 'amat', name: 'Амат' });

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
  ...(extra.lost ? { lost: extra.lost } : {}),
});

/** Анубис на 2 с «Плачем по Амат» в руке; Бета на 3. */
const buildState = ({ amatLost = true, anubisHp = 12, shroudState = 'inactive' } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, anubisHp, { attackRange: 2, startHp: 15 })],
        [{ ...card, instanceId: 'anubis_10_1' }],
        {
          items: [{ id: 'shroud', group: 'shroud', name: 'Пелена', count: 1, state: shroudState }],
          lost: amatLost ? [lostAmat()] : [],
        },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'anubis_10_1', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_10 «Плач по Амат»', () => {
  it('описана правилами: убитая Амат даёт здоровье и временную пелену', () => {
    expect(card).toMatchObject({
      id: 'anubis_10',
      type: 'effect',
      value: null,
      bonus: 1,
      quantity: 1,
      fighter: 'anubis',
    });
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('effect');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].when).toEqual([
      { fact: 'LOST', params: { group: 'amat' }, min: 1 },
      { fact: 'FIGHTERS', params: { fighterIds: ['anubis'] }, min: 1, var: 'hero' },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$hero', delta: 2 },
      { action: 'SET_ITEM', group: 'shroud', to: 'active', until: 'turnStart' },
    ]);
  });

  it('Амат убита: +2 здоровья Анубису и пелена до начала своего следующего хода', () => {
    const after = play(buildState({ amatLost: true, anubisHp: 12 }));

    expect(fighterOf(after, '0', 'anubis').currentHp).toBe(14);
    expect(player(after, '0').items[0]).toMatchObject({
      group: 'shroud',
      state: 'active',
      temporary: { until: 'turnStart', restore: 'inactive' },
    });
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['anubis_10']);
    expect(after.turn.actionsLeft).toBe(1);
  });

  it('Амат жива: эффекту нечего делать — карта не предлагается и остаётся топливом', () => {
    const ui = runUi(buildState({ amatLost: false }), '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_10_1']);
    expect(card.bonus).toBe(1);
  });

  it('Анубиса нет на поле: лечить некого, карта не предлагается', () => {
    const state = buildState({ amatLost: true });
    player(state, '0').fighters = [];
    const ui = runUi(state, '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_10_1']);
  });

  it('погиб другой помощник, а Амат жива: карта молчит', () => {
    // правило смотрит именно на Амат (`LOST { group: 'amat' }`), а не на любого помощника
    const state = buildState({ amatLost: false });
    player(state, '0').lost = [
      unit('scout', null, 0, { type: 'assistant', group: 'scout', name: 'Разведчик' }),
    ];

    const ui = runUi(state, '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_10_1']);
  });

  it('здоровье уже полное: выше начального лечение не поднимает, но пелена встаёт', () => {
    const after = play(buildState({ amatLost: true, anubisHp: 15 }));

    expect(fighterOf(after, '0', 'anubis').currentHp).toBe(15);
    expect(player(after, '0').items[0]).toMatchObject({
      state: 'active',
      temporary: { until: 'turnStart', restore: 'inactive' },
    });
    expect(hand(player(after, '0'))).toEqual([]);
  });
});
