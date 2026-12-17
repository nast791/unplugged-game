/**
 * Карта eva_09 «Пирожочек с начинкой» — гибрид 4/2.
 * ПОСЛЕ БИТВЫ: если вы победили или цель под Ослеплением, посмотрите 3 верхние карты своей колоды —
 * две возьмите в руку, одну положите под низ колоды.
 * Проверяем: выбор двух из трёх, короткую колоду, победу, проигрыш с Ослеплением и без него.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, deck, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_09');

/** Линия 8—9—10: Ева на 9, Бета на 8 — бьёт вплотную. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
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

const slot = (id, name, order, fighters, handCards = [], deckCards = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deckCards),
  hand: zone(handCards),
  discard: zone([]),
  fighters,
});

const betaDefense = () => ({
  id: 'beta_def',
  instanceId: 'beta_def_1',
  title: 'Защита Беты',
  type: 'defense',
  value: 6,
  bonus: 1,
  fighter: 'beta',
});

const topCard = (suffix, value) => ({
  id: `top_${suffix}`,
  instanceId: `top_${suffix}_1`,
  title: `Верх ${suffix}`,
  type: 'attack',
  value,
  bonus: 1,
  fighter: 'eva',
});

/**
 * Ева держит «Пирожочек» и бьёт Бету. В колоде Евы — `tops` (верх — конец массива); у Беты при
 * `betaDefense` есть защита 6, иначе она пропускает удар.
 */
const buildState = ({ tops = 3, betaDefense: withDefense = false, blinded = false } = {}) => {
  const deckCards = ['a', 'b', 'c', 'd', 'e']
    .slice(0, tops)
    .map((suffix, index) => topCard(suffix, 5 - index));
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_09_1' }],
        deckCards,
      ),
      slot(
        '1',
        'Бета',
        2,
        [unit('beta', 8, 13)],
        withDefense ? [betaDefense()] : [],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });
  if (blinded) {
    player(state, '1').fighters[0].statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };
  }
  return state;
};

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_09_1', playerId: '0' });

const passDefense = state => runAction(state, { type: 'UI_OK', playerId: '1' });

const defendWith = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'beta_def_1', playerId: '1' });

const chooseOption = (state, optionId) =>
  runAction(state, { type: 'PICK', kind: 'option', id: optionId, playerId: '0' });

const confirm = state => runAction(state, { type: 'UI_OK', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_09 «Пирожочек с начинкой»', () => {
  it('описана выбором двух из трёх верхних карт и возвратом третьей под низ', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'afterCombat',
      'picked',
      'picked',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 4,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // «победили или цель под Ослеплением» — условие окна (второе правило: первое — короткая колода)
    expect(card.rules[1].any).toEqual([
      [{ fact: 'COMBAT', params: { winner: 'self' } }],
      [
        { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
        { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
      ],
    ]);
    expect(card.rules[1].when).toEqual([
      { fact: 'CARDS', params: { zone: 'deck', limit: 3, min: 2 }, var: 'top' },
    ]);
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'options',
      candidates: '$top',
      count: 2,
      required: true,
    });
    expect(card.rules[0].when).toEqual([
      { fact: 'CARDS', params: { zone: 'deck', limit: 3, min: 1, max: 1 }, var: 'top' },
    ]);
    expect(card.text).not.toContain('сбрасывает');
  });

  it('Ева победила с тремя картами наверху: выбирает две, третья идёт под низ', () => {
    const state = buildState({ tops: 3 });
    const afterBattle = passDefense(play(state));

    expect(afterBattle.lastCombat.winner).toBe('attacker');
    expect(fighterOf(afterBattle, '1', 'beta').currentHp).toBe(9);
    expect(afterBattle.targeting).toMatchObject({
      kind: 'options',
      required: true,
      count: 2,
      playerId: '0',
    });
    expect(afterBattle.targeting.candidates.map(entry => entry.optionId)).toEqual([
      'top_a_1',
      'top_b_1',
      'top_c_1',
    ]);
    // обязательное окно на две карты: одного клика и подтверждения недостаточно
    expect(() => confirm(afterBattle)).toThrow(/обязательное свойство карты/);
    expect(() => confirm(chooseOption(afterBattle, 'top_a_1'))).toThrow(
      /обязательное свойство карты/,
    );

    const picked = confirm(chooseOption(chooseOption(afterBattle, 'top_b_1'), 'top_c_1'));

    expect(hand(player(picked, '0')).map(entry => entry.id)).toEqual(['top_b', 'top_c']);
    expect(deck(player(picked, '0')).map(entry => entry.id)).toEqual(['top_a']);
    expect(discard(player(picked, '0')).map(entry => entry.id)).toEqual(['eva_09']);
    expect(picked.targeting).toBeFalsy();
    expect(picked.lastCombat.attackValue).toBe(4);
    expect(picked.lastCombat.combatDamage).toBe(4);
  });

  it('две карты в колоде: берутся обе, окно закрывается после двух кликов', () => {
    const afterBattle = passDefense(play(buildState({ tops: 2 })));

    expect(afterBattle.targeting.candidates.map(entry => entry.optionId)).toEqual([
      'top_a_1',
      'top_b_1',
    ]);
    const picked = confirm(chooseOption(chooseOption(afterBattle, 'top_a_1'), 'top_b_1'));

    expect(hand(player(picked, '0')).map(entry => entry.id)).toEqual(['top_a', 'top_b']);
    expect(deck(player(picked, '0'))).toEqual([]);
    expect(discard(player(picked, '0')).map(entry => entry.id)).toEqual(['eva_09']);
  });

  it('одна карта в колоде: берётся она, окна выбора нет', () => {
    const after = passDefense(play(buildState({ tops: 1 })));

    expect(after.targeting).toBeFalsy();
    expect(hand(player(after, '0')).map(entry => entry.id)).toEqual(['top_a']);
    expect(deck(player(after, '0'))).toEqual([]);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_09']);
  });

  it('Ева проиграла, цель не ослеплена: свойства нет', () => {
    const after = defendWith(play(buildState({ betaDefense: true })));

    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.targeting).toBeFalsy();
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(13);
    // карта уже разыграна и лежит в слоте боя; добора нет
    expect(hand(player(after, '0'))).toEqual([]);
    expect(deck(player(after, '0'))).toHaveLength(3);
  });

  it('Ева проиграла, но цель ослеплена: окно всё равно открывается', () => {
    const after = defendWith(play(buildState({ betaDefense: true, blinded: true })));

    // Ослепление съедает 1 у защиты: 6 − 1 = 5, атака 4 — защита победила
    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.defenseValue).toBe(5);
    expect(after.targeting).toMatchObject({ kind: 'options', required: true, count: 2 });
    expect(after.targeting.candidates).toHaveLength(3);
  });
});
