import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Суд молчит» (anubis_09) — карта эффекта: берём 1 карту, а если Анубис в этом ходу не двигался,
 * смотрим 2 верхние карты колоды, берём 1 из них, вторую кладём под низ.
 * Тест проверяет добор, окно выбора двух верхних карт у стоящего, отсутствие выбора у шагнувшего
 * и края колоды (одна карта — выбор из одного; две карты — движок отмечает единственного кандидата).
 */

const card = anubisCards.find(entry => entry.id === 'anubis_09');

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

const deckCard = (id, bonus = 1) => ({ id, title: id, type: 'effect', value: 0, bonus });

/** Анубис на 2 с «Суд молчит» в руке; `moved` — шагнул ли он в этом ходу. */
const buildState = ({ moved = false, deck = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2, movedThisTurn: moved })],
        [{ ...card, instanceId: 'anubis_09_1' }],
        { deck },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Разыграть карту эффекта как действие. */
const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'anubis_09_1', playerId: '0' });

const ids = (list, key = 'id') => list.map(entry => entry[key]);

const deckIds = state => ids(player(state, '0').deck.cards);

describe('карта anubis_09 «Суд молчит»', () => {
  it('описана правилами: добор, просмотр двух верхних и два шага выбора', () => {
    expect(card).toMatchObject({
      id: 'anubis_09',
      type: 'effect',
      value: null,
      bonus: 2,
      quantity: 3,
      fighter: 'anubis',
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'effect',
      'effect',
      'picked',
      'picked',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].then).toEqual([{ action: 'SET_CARDS', op: 'draw', count: 1 }]);
    expect(card.rules[1].when).toEqual([
      { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
      { fact: 'CARDS', params: { zone: 'deck', limit: 2, min: 1 }, var: 'top' },
    ]);
    // просмотр двух верхних — обязательный выбор с автоподстановкой единственного кандидата
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'options',
      candidates: '$top',
      count: 1,
      required: true,
      auto: true,
    });
    expect(card.rules[2].then).toEqual([
      { action: 'SET_CARDS', op: 'move', from: 'deck', to: 'hand', cardIds: '$picked' },
    ]);
    expect(card.rules[3].then).toEqual([
      { action: 'SET_CARDS', op: 'bottom', from: 'deck', cardIds: '$rest' },
    ]);
  });

  it('тихий ход: добор, затем выбор одной из двух верхних, вторая — под низ', () => {
    const state = buildState({
      deck: [deckCard('deck_low'), deckCard('deck_mid'), deckCard('deck_top')],
    });
    const opened = play(state);

    // добор уже прошёл: верхняя карта в руке; окно показывает две оставшиеся верхние
    expect(ids(hand(player(opened, '0')))).toEqual(['deck_top']);
    expect(opened.targeting).toMatchObject({ kind: 'options', count: 1, required: true });
    expect(opened.targeting.candidates.map(entry => entry.optionId).sort()).toEqual([
      'deck_low',
      'deck_mid',
    ]);

    const picked = runAction(opened, {
      type: 'PICK',
      kind: 'option',
      id: 'deck_mid',
      playerId: '0',
    });
    const after = runAction(picked, { type: 'UI_OK', playerId: '0' });

    expect(ids(hand(player(after, '0')))).toEqual(['deck_top', 'deck_mid']);
    // вторая из двух верхних (deck_low) ушла под низ колоды
    expect(deckIds(after)).toEqual(['deck_low']);
    expect(ids(discard(player(after, '0')))).toEqual(['anubis_09']);
    expect(after.effect ?? null).toBeNull();
  });

  it('шагнувший Анубис берёт карту без выбора', () => {
    const state = buildState({
      moved: true,
      deck: [deckCard('deck_low'), deckCard('deck_top')],
    });
    const after = play(state);

    expect(after.targeting ?? null).toBeNull();
    expect(ids(hand(player(after, '0')))).toEqual(['deck_top']);
    // вторая карта осталась в колоде: выбор — только за тихий ход
    expect(deckIds(after)).toEqual(['deck_low']);
  });

  it('в колоде две карты: после добра остаётся одна — движок отмечает её сам', () => {
    const state = buildState({ deck: [deckCard('deck_low'), deckCard('deck_top')] });
    const after = play(state);

    expect(after.targeting ?? null).toBeNull();
    // взята верхняя, затем единственный кандидат окна — вторая
    expect(ids(hand(player(after, '0')))).toEqual(['deck_top', 'deck_low']);
    expect(deckIds(after)).toEqual([]);
  });

  it('в колоде одна карта: добор опустошает её, просмотра нет', () => {
    const state = buildState({ deck: [deckCard('deck_only')] });
    const after = play(state);

    expect(ids(hand(player(after, '0')))).toEqual(['deck_only']);
    expect(after.targeting ?? null).toBeNull();
    expect(deckIds(after)).toEqual([]);
  });
});
