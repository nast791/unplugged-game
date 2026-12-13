/**
 * Карта eva_13 «Сюрприз в тапках» — эффект (bonus 2).
 * Выберите бойца противника в области Евы: он получает Ослепление до конца следующего хода Евы, а его
 * владелец сбрасывает 1 случайную карту из руки.
 * Проверяем: выбор цели, Ослепление и сброс, общую руку владельца, пустую руку и отсутствие целей.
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

/** Две карты в руке владельца цели: одна из них уйдёт в случайный сброс. */
const foeHand = () => [
  { id: 'foe_a', instanceId: 'foe_a_1', type: 'attack', value: 4, bonus: 1, fighter: 'beta' },
  { id: 'foe_b', instanceId: 'foe_b_1', type: 'defense', value: 2, bonus: 1, fighter: 'beta' },
];

/** Ева держит «Сюрприз в тапках»; `foes` — бойцы противника и их клетки. */
const buildState = ({ foes = [{ id: 'beta', cell: 8 }], cards = 2 } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_13_1' }],
      ),
      slot(
        '1',
        'Бета',
        2,
        foes.map(foe => unit(foe.id, foe.cell, 13)),
        cards === 2 ? foeHand() : [],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

  return state;
};

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_13_1', playerId: '0' });

const pickFighter = (state, fighterId) =>
  runAction(state, { type: 'PICK', kind: 'fighter', id: fighterId, playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_13 «Сюрприз в тапках»', () => {
  it('описана окном по бойцам в области Евы: Ослепление и сброс карты его владельцу', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // кандидаты — только враги в области Евы
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { side: 'opponent', areaOf: 'eva' },
      var: 'foes',
      min: 1,
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'fighters',
      candidates: '$foes',
      count: 1,
      required: true,
    });
    expect(card.rules[1].then).toEqual([
      {
        action: 'SET_STATUS',
        fighterIds: '$picked',
        status: 'blinded',
        value: true,
        until: 'sourceTurnEnd',
        text: 'Ослепление до конца следующего хода Евы.',
      },
      {
        action: 'SET_CARDS',
        of: '$picked',
        op: 'discard',
        from: 'hand',
        random: true,
        count: 1,
      },
    ]);
  });

  it('слепит выбранного бойца в области и сбрасывает случайную карту его владельцу', () => {
    const played = play(buildState());

    // Гамма стоит в воде и в область не входит — выбирать можно только Бету
    expect(played.targeting).toMatchObject({ kind: 'fighters', required: true });
    expect(played.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta']);

    const blinded = pickFighter(played, 'beta');

    expect(fighterOf(blinded, '1', 'beta').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    expect(hand(player(blinded, '1'))).toHaveLength(1);
    expect(discard(player(blinded, '1'))).toHaveLength(1);
    expect(['foe_a', 'foe_b']).toContain(discard(player(blinded, '1'))[0].id);
    expect(discard(player(blinded, '0')).map(entry => entry.id)).toEqual(['eva_13']);
    expect(blinded.targeting).toBeFalsy();
    expect(blinded.effect).toBeNull();
    expect(blinded.turn.actionsLeft).toBe(1);
  });

  it('двое в области: игрок сам выбирает, кого слепить', () => {
    const state = buildState({
      foes: [
        { id: 'beta', cell: 8 },
        { id: 'delta', cell: 12 },
      ],
    });

    const played = play(state);
    expect(played.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta', 'delta']);

    const blinded = pickFighter(played, 'delta');

    expect(fighterOf(blinded, '1', 'delta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(fighterOf(blinded, '1', 'beta').statuses).toBeUndefined();
    // сброс — из общей руки владельца, она у обоих бойцов одна
    expect(hand(player(blinded, '1'))).toHaveLength(1);
  });

  it('рука владельца пуста: Ослепление ложится, сбрасывать нечего', () => {
    const played = play(buildState({ cards: 0 }));
    const blinded = pickFighter(played, 'beta');

    expect(fighterOf(blinded, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(hand(player(blinded, '1'))).toHaveLength(0);
    expect(discard(player(blinded, '1'))).toHaveLength(0);
    expect(blinded.turn.actionsLeft).toBe(1);
  });

  it('в области Евы никого нет: карта не предлагается как эффект', () => {
    // оба врага вне пустыни: Бета на воде, Гамма в лесу
    const state = buildState({
      foes: [
        { id: 'beta', cell: 10 },
        { id: 'gamma', cell: 11 },
      ],
    });

    const ui = runUi(state, '0');
    expect(ui.playableCardIds ?? []).not.toContain('eva_13_1');
    expect(ui.disabledCardIds ?? []).toContain('eva_13_1');
    // и карта остаётся в руке: расходовать её не на что
    expect(hand(player(state, '0'))).toHaveLength(1);
  });
});
