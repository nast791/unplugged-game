import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Книга мёртвых» (anubis_11) — карта эффекта, урон в лицо герою оппонента равен числу карт эффектов
 * в своём сбросе (сыгранная карта уже лежит в сбросе, поэтому минимум 1). Сжигать можно только стоя:
 * шаг гасит приговор, как у «Кары стража». `noReturn` — карта навсегда остаётся в сбросе:
 * «Обряд бальзамирования» её не вернёт.
 * Тест проверяет счёт по сбросу (карты эффектов, не любые), запрет сожжения на ходу и `noReturn`.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_11');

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

/** Карта эффекта в сбросе — такие и считает правило. */
const effectCard = (id, instanceId) => ({
  id,
  instanceId,
  title: id,
  type: 'effect',
  value: 0,
  bonus: 2,
  fighter: 'anubis',
  text: '',
  rules: [],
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

/** Анубис на 2 с «Книгой мёртвых» в руке; `discardCards` — уже лежащий сброс. */
const buildState = ({ moved = false, discardCards = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2, movedThisTurn: moved })],
        [{ ...card, instanceId: 'anubis_11_1' }],
        { discard: discardCards },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'anubis_11_1', playerId: '0' });

const ids = (list, key = 'id') => list.map(entry => entry[key]);

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_11 «Книга мёртвых»', () => {
  it('описана правилами: окно по героям врагов и урон числом карт эффектов', () => {
    expect(card).toMatchObject({
      id: 'anubis_11',
      type: 'effect',
      value: null,
      bonus: 3,
      quantity: 1,
      fighter: 'anubis',
      noReturn: true,
    });
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect', 'picked', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // весы — сравнение усилений в битве; у эффекта оппонент картой не отвечает
    expect(card.tags ?? []).toEqual([]);
    expect(card.rules[0].when).toEqual([
      { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
      { fact: 'FIGHTERS', params: { side: 'opponent', type: 'hero' }, min: 1, var: 'heroes' },
    ]);
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'fighters',
      candidates: '$heroes',
      count: 1,
      required: true,
      auto: true,
    });
    expect(card.rules[1].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$picked', damage: '$n' },
    ]);
  });

  it('урон равен числу карт эффектов в сбросе: сама карта тоже считается', () => {
    // в сбросе был один эффект, сыгранная карта — второй: 13 − 2 = 11
    const one = play(
      buildState({ discardCards: [effectCard('anubis_09', 'anubis_09_1')] }),
    );
    expect(fighterOf(one, '1', 'beta').currentHp).toBe(11);
    // единственный герой врагов — движок отмечает его сам, окна нет
    expect(one.targeting ?? null).toBeNull();
    expect(ids(discard(player(one, '0')))).toEqual(['anubis_09', 'anubis_11']);

    // два эффекта в сбросе плюс сыгранная карта: 13 − 3 = 10
    const two = play(
      buildState({
        discardCards: [
          effectCard('anubis_09', 'anubis_09_1'),
          effectCard('anubis_10', 'anubis_10_1'),
        ],
      }),
    );
    expect(fighterOf(two, '1', 'beta').currentHp).toBe(10);
  });

  it('сброс без карт эффекта: считается только сама «Книга» — 1 урон', () => {
    const after = play(buildState({ discardCards: [betaDefense('bdef')] }));

    expect(fighterOf(after, '1', 'beta').currentHp).toBe(12);
  });

  it('двигавшийся Анубис улики не сжигает', () => {
    const after = play(
      buildState({ moved: true, discardCards: [effectCard('anubis_09', 'anubis_09_1')] }),
    );

    expect(fighterOf(after, '1', 'beta').currentHp).toBe(13);
    expect(after.targeting ?? null).toBeNull();
    // карта всё равно ушла в сброс — просто ничего не сожгла
    expect(ids(discard(player(after, '0')))).toEqual(['anubis_09', 'anubis_11']);
  });

  it('noReturn: «Обряд бальзамирования» сожжённую карту не вернёт', () => {
    const state = buildState({ discardCards: [] });
    player(state, '0').hand = {
      visibility: [],
      cards: [
        {
          id: 'anubis_07',
          instanceId: 'anubis_07_1',
          title: 'Обряд бальзамирования',
          type: 'hybrid',
          value: 3,
          bonus: 3,
          fighter: 'any',
          rules: anubisCards.find(entry => entry.id === 'anubis_07').rules,
        },
      ],
    };
    player(state, '0').discard = {
      visibility: [],
      cards: [{ ...card, instanceId: 'anubis_11_1' }],
    };

    const opened = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'anubis_07_1',
      playerId: '0',
    });
    const after = runAction(opened, { type: 'UI_OK', playerId: '1' });

    // возвращать нечего: единственная карта эффекта помечена `noReturn`, окна нет
    expect(after.targeting ?? null).toBeNull();
    expect(ids(discard(player(after, '0'))).sort()).toEqual(['anubis_07', 'anubis_11']);
  });
});
