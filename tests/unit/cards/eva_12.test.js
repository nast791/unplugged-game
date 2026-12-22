/**
 * Карта eva_12 «Инвентаризация поверхностей» — эффект (bonus 3).
 * Возьмите 2 карты; выберите бойца противника на расстоянии до 3 клеток от Евы и поместите его на любую
 * свободную клетку, смежную с Евой.
 * Проверяем: добор, двухшаговый выбор «боец → клетка», заморозку, радиус 3 и отсутствие места рядом.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_12');

/** Линия 8—9—10—…—13: Ева на 9, соседние клетки 8 и 10. Вся линия — пустыня. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'desert' },
    { id: 11, terrain: 'desert' },
    { id: 12, terrain: 'desert' },
    { id: 13, terrain: 'desert' },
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

/** Колода Евы на добор: три карты, из них эффект берёт две верхние. */
const evaDeck = () => [
  { id: 'eva_draw_1', instanceId: 'eva_draw_1', type: 'attack', value: 4, bonus: 1 },
  { id: 'eva_draw_2', instanceId: 'eva_draw_2', type: 'defense', value: 3, bonus: 1 },
  { id: 'eva_draw_3', instanceId: 'eva_draw_3', type: 'attack', value: 6, bonus: 2 },
];

/** Ева держит «Инвентаризацию поверхностей»; `foes` — бойцы противника на линии. */
const buildState = ({
  foes = [{ id: 'beta', cell: 11 }],
} = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_12_1' }],
        evaDeck(),
      ),
      slot(
        '1',
        'Бета',
        2,
        foes.map(foe => unit(foe.id, foe.cell, foe.hp ?? (foe.id === 'beta' ? 13 : 4), foe.extra)),
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });

const pickFighter = (state, fighterId) =>
  runAction(state, { type: 'PICK', kind: 'fighter', id: fighterId, playerId: '0' });

const pickCell = (state, cellId) =>
  runAction(state, { type: 'PICK', kind: 'cell', id: cellId, playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_12 «Инвентаризация поверхностей»', () => {
  it('описана двумя шагами: добор двух карт и перенос бойца рядом с Евой', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'effect',
      'effect',
      'picked',
      'picked',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 3,
      quantity: 1,
      fighter: 'eva',
    });
    expect(card.rules[0].then[0]).toEqual({ action: 'SET_CARDS', op: 'draw', count: 2 });
    // цель — враг до 3 клеток, которого можно перенести, и свободная клетка рядом с Евой
    expect(card.rules[1].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { side: 'opponent', withinOf: 'eva', within: 3, canTeleport: true },
      var: 'foes',
      min: 1,
    });
    expect(card.rules[1].when[1]).toMatchObject({
      fact: 'CELLS',
      params: { adjacentTo: 'eva' },
      min: 1,
    });
    // второй шаг спрашивает вид окна: сначала боец, потом клетка
    expect(card.rules[2].when[0]).toMatchObject({ fact: 'PICKED', params: { kind: 'fighters' } });
    expect(card.rules[2].then[0]).toMatchObject({ action: 'SET_REMEMBER', key: 'foe' });
    expect(card.rules[3].then[0]).toMatchObject({
      action: 'SET_FIGHTER_CELL',
      fighterId: '$remembered.foe.0',
      cellId: '$cell',
      teleport: true,
    });
  });

  it('берёт две карты и переносит выбранного бойца на свободную клетку рядом', () => {
    const played = play(buildState());

    // добор идёт с верха колоды (верх — конец массива): eva_draw_3, затем eva_draw_2
    expect(hand(player(played, '0')).map(entry => entry.id)).toEqual([
      'eva_draw_3',
      'eva_draw_2',
    ]);
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['eva_12']);
    expect(played.targeting).toMatchObject({
      kind: 'fighters',
      required: true,
      playerId: '0',
    });
    expect(played.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta']);

    const pickedFighter = pickFighter(played, 'beta');
    // рядом с 9 свободны 8 и 10; окно клеток знает, кого переносит
    expect(pickedFighter.targeting).toMatchObject({
      kind: 'cells',
      required: true,
      moverFighterId: 'beta',
    });
    expect(pickedFighter.targeting.candidates.map(entry => entry.cellId)).toEqual(['8', '10']);

    const moved = pickCell(pickedFighter, '10');

    expect(fighterOf(moved, '1', 'beta').currentPosition).toBe('10');
    // телепорт не ставит флаг «двигался»; Ева остаётся на 9
    expect(fighterOf(moved, '1', 'beta').movedThisTurn).toBeUndefined();
    expect(fighterOf(moved, '0', 'eva').currentPosition).toBe(9);
    expect(moved.targeting).toBeFalsy();
    expect(moved.effect).toBeNull();
    // эффект закончен, единица действия списана
    expect(moved.turn.actionsLeft).toBe(1);
  });

  it('замороженного бойца не тянет, но карты всё равно добираются', () => {
    const state = buildState({ foes: [{ id: 'beta', cell: 11 }] });
    fighterOf(state, '1', 'beta').statuses = { frozen: { until: 'turnEnd' } };

    const played = play(state);

    // добор — отдельное свойство, оно сработало
    expect(hand(player(played, '0'))).toHaveLength(2);
    // `canTeleport: true` не сошёлся: окно выбора не открылось
    expect(played.targeting).toBeFalsy();
    expect(played.effect).toBeNull();
    expect(fighterOf(played, '1', 'beta').currentPosition).toBe(11);
    expect(played.turn.actionsLeft).toBe(1);
  });

  it('радиус 3 клетки, а не 4: на 3 цели есть, на 4 — нет', () => {
    const near = play(buildState({ foes: [{ id: 'beta', cell: 12 }] }));
    expect(near.targeting?.kind).toBe('fighters');

    // 9 → 10 → 11 → 12 → 13 — четыре шага, цель вне радиуса
    const far = play(buildState({ foes: [{ id: 'beta', cell: 13 }] }));
    expect(far.targeting).toBeFalsy();
    // добор при этом не зависит от наличия цели
    expect(hand(player(far, '0'))).toHaveLength(2);
  });

  it('рядом с Евой нет свободной клетки: перенос не предлагается', () => {
    // 8 и 10 заняты врагами, тянуть можно только Бету с 11
    const state = buildState({
      foes: [
        { id: 'beta', cell: 11 },
        { id: 'gamma', cell: 8 },
        { id: 'delta', cell: 10 },
      ],
    });

    const played = play(state);

    expect(played.targeting).toBeFalsy();
    expect(hand(player(played, '0'))).toHaveLength(2);
    expect(fighterOf(played, '1', 'beta').currentPosition).toBe(11);
  });
});
