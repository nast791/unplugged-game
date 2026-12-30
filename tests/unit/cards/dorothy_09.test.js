import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import { remainingActions } from '#shared/helpers/turn.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = dorothyCards.find(entry => entry.id === 'dorothy_09');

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

const cardOf = (id, extra = {}) => ({
  id,
  instanceId: `${id}_1`,
  type: 'effect',
  value: 0,
  bonus: 1,
  ...extra,
});

const slot = (id, name, order, fighters, hand = [], deck = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Дороти держит «Зелёные очки»; `deck` — что осталось в колоде. */
const buildState = ({ deck = [cardOf('deck_0'), cardOf('deck_1'), cardOf('deck_2')] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: {
      id: 'line',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'ice' },
        { id: 2, neighbors: [1], terrain: 'ice' },
      ],
    },
    players: [
      slot(
        '0',
        'Дороти',
        1,
        [unit('dorothy', 1, 12)],
        [{ ...card, instanceId: 'dorothy_09_1' }, cardOf('hand_1', { type: 'attack', value: 2 })],
        deck,
      ),
      slot('1', 'Бета', 2, [unit('beta', 2, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Дороти на 1, её возможный сосед на 2, Бета на 3: проверяем Тото и союзника по команде. */
const friendlyState = ({ toto = false, teammate = false } = {}) =>
  createState({
    phase: PHASES.turn,
    ...(teammate ? { settings: { format: 'teams_2v2' } } : {}),
    map: {
      id: 'line3',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'ice' },
        { id: 2, neighbors: [1, 3], terrain: 'ice' },
        { id: 3, neighbors: [2], terrain: 'ice' },
      ],
    },
    players: [
      {
        ...slot(
          '0',
          'Дороти',
          1,
          [
            unit('dorothy', 1, 12),
            ...(toto
              ? [unit('toto', 2, 6, { type: 'assistant', group: 'toto', attackRange: 1 })]
              : []),
          ],
          [{ ...card, instanceId: 'dorothy_09_1' }],
          [cardOf('deck_0'), cardOf('deck_1'), cardOf('deck_2')],
        ),
        ...(teammate ? { team: 'A' } : {}),
      },
      {
        ...slot('1', 'Бета', 2, [unit('beta', 3, 13)]),
        ...(teammate ? { team: 'B' } : {}),
      },
      ...(teammate
        ? [{ ...slot('2', 'Союзник', 3, [unit('ally', 2, 14)]), team: 'A' }]
        : []),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Разыграть эффектную карту: одно действие, карта открыто уходит в сброс. */
const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'dorothy_09_1', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта dorothy_09 «Зелёные очки»', () => {
  it('описана правилами, моменты — из списка', () => {
    expect(card.text).toBe(
      'Возьмите 2 карты. Если на соседней клетке с вашим героем стоит другой дружественный боец, можете нанести 1 урона бойцу противника в области своего героя.',
    );
    // добор, окно урона при соседнем дружественном бойце и одна ветка урона
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect', 'effect', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card).toMatchObject({ type: 'effect', value: null, bonus: 3, fighter: 'any' });
    expect(card.rules[1].then[0]).toMatchObject({ action: 'SET_TARGETING', required: false });
    expect(card.rules[2].then).toEqual([{ action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 }]);
  });

  it('без соседа урон не предлагается: карта только добирает 2 карты', () => {
    const after = play(buildState());

    expect(remainingActions(after)).toBe(1);
    expect(player(after, '0').discard.cards.map(entry => entry.id)).toEqual(['dorothy_09']);
    // верх колоды — конец массива: сначала deck_2, за ней deck_1
    expect(player(after, '0').hand.cards.map(entry => entry.id)).toEqual([
      'hand_1',
      'deck_2',
      'deck_1',
    ]);
    expect(player(after, '0').deck.cards.map(entry => entry.id)).toEqual(['deck_0']);
    expect(after.targeting ?? null).toBeNull();
    expect(after.effect ?? null).toBeNull();
  });

  it('Тото рядом открывает окно урона; выбранный боец получает 1 урон', () => {
    const after = play(friendlyState({ toto: true }));

    expect(after.targeting).toMatchObject({ kind: 'fighters', count: 1, required: false });
    // свои бойцы и союзники в команде целью не становятся
    expect(after.targeting.candidates.map(entry => String(entry.fighterId))).toEqual(['beta']);

    const hit = runAction(after, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    expect(fighterOf(hit, '1', 'beta').currentHp).toBe(12);
    expect(hit.effect ?? null).toBeNull();
    expect(hit.targeting ?? null).toBeNull();
  });

  it('союзник по команде рядом с Дороти тоже открывает урон — 1, а не 2', () => {
    const after = play(friendlyState({ teammate: true }));

    expect(after.targeting ?? null).not.toBeNull();
    expect(after.targeting.candidates.map(entry => String(entry.fighterId))).toEqual(['beta']);
    const hit = runAction(after, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });

    expect(fighterOf(hit, '1', 'beta').currentHp).toBe(12);
    expect(hit.effect ?? null).toBeNull();
  });

  it('от окна урона можно отказаться: карта уже дала добор', () => {
    const after = play(friendlyState({ toto: true }));

    // необязательное окно закрывает общая кнопка («Закончить эффект»), а не «назад»
    const skipped = runAction(after, { type: 'UI_OK', playerId: '0' });

    expect(fighterOf(skipped, '1', 'beta').currentHp).toBe(13);
    expect(skipped.effect ?? null).toBeNull();
    expect(skipped.targeting ?? null).toBeNull();
  });

  it('пустая колода: обе карты не нашлись, Дороти получает истощение 4', () => {
    const after = play(buildState({ deck: [] }));

    expect(player(after, '0').hand.cards.map(entry => entry.id)).toEqual(['hand_1']);
    expect(fighterOf(after, '0', 'dorothy').currentHp).toBe(8);
    expect(after.targeting ?? null).toBeNull();
  });
});
