/**
 * Карта eva_13 «Сюрприз в тапках» — эффект (bonus 2).
 * Наложите Ослепление на всех бойцов в области Евы, кроме самой Евы, до конца следующего хода Евы.
 * Проверяем: всех в области — врагов и союзников, — саму Еву не затрагивает, бойцов вне области не
 * трогает, без другой фигуры в области карта не предлагается.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_13');

/** Линия 8—9—10—11—12: область Евы — пустыня (8, 9 и 12); вода 10 и лес 11 — чужие земли. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
    { id: 11, terrain: 'forest' },
    { id: 12, terrain: 'desert' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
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
  deck: zone([]),
  hand: zone(handCards),
  discard: zone([]),
  fighters,
  ...extra,
});

/**
 * Ева в области пустыни; Бета — враг, Гамма — союзник в той же команде, Дельта — враг вне области.
 * `withOthers: false` оставляет в области только Еву.
 */
const buildState = ({ withOthers = true, withAlly = true } = {}) => {
  const enemy = unit('beta', 8, 13, { name: 'Бета' });
  const outside = unit('delta', 10, 13, { name: 'Дельта' });
  const ally = unit('gamma', 12, 13, { name: 'Гамма' });

  return createState({
    phase: PHASES.turn,
    map: lineMap,
    settings: { format: 'teams_2v2' },
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_13_1' }],
        { team: 'red' },
      ),
      slot(
        '1',
        'Бета',
        2,
        withOthers ? [enemy, outside] : [outside],
        [],
        { team: 'blue' },
      ),
      ...(withAlly
        ? [slot('2', 'Гамма', 3, [ally], [], { team: 'red' })]
        : []),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });
};

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_13_1', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_13 «Сюрприз в тапках»', () => {
  it('описана одним эффектом по всем бойцам в области Евы, кроме неё', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // кандидаты — все бойцы области, кроме самой Евы; окна выбора нет
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { side: 'any', areaOf: 'eva', excludeFighterIds: ['eva'] },
      var: 'foes',
      min: 1,
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_STATUS',
      fighterIds: '$foes',
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });
    expect(card.text).not.toContain('сбрасывает');
  });

  it('слепит всех в области, включая союзника, но не Еву и не бойца вне области', () => {
    const played = play(buildState());

    expect(played.targeting).toBeFalsy();
    expect(played.effect).toBeNull();
    expect(played.turn.actionsLeft).toBe(1);
    expect(fighterOf(played, '0', 'eva').statuses).toBeUndefined();
    expect(fighterOf(played, '1', 'beta').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    expect(fighterOf(played, '2', 'gamma').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(fighterOf(played, '1', 'delta').statuses).toBeUndefined();
    expect(hand(player(played, '0'))).toHaveLength(0);
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['eva_13']);
  });

  it('враг в области слепнет, боец вне области — нет; окна выбора нет', () => {
    const played = play(buildState({ withAlly: false }));

    expect(fighterOf(played, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(fighterOf(played, '1', 'delta').statuses).toBeUndefined();
    // карта одна, окна нет: второй клик не требуется
    expect(played.targeting).toBeFalsy();
  });

  it('в области только Ева: карта не предлагается как эффект', () => {
    const state = buildState({ withOthers: false, withAlly: false });
    const ui = runUi(state, '0');

    expect(ui.playableCardIds ?? []).not.toContain('eva_13_1');
    expect(ui.disabledCardIds ?? []).toContain('eva_13_1');
    expect(hand(player(state, '0'))).toHaveLength(1);
  });
});
